import { shallow } from 'zustand/vanilla/shallow';
import { rpc } from '../../bridge/client';
import type {
  BootStateDto,
  ImportLegacyResultDto,
  PayloadUpdateBatchDto,
  ServerPayloadInfoDto,
} from '../../bridge/types';
import { finishPending, queuePayloads, receivePayloadProgress } from '../downloadTasks';
import type { LauncherGet, LauncherRuntime, LauncherSet, LauncherState } from './types';

export function hasAutomaticPayloadUpdate(state: Pick<LauncherState, 'payloadProgress'>) {
  return Object.values(state.payloadProgress).some((ev) => ev.automatic && !ev.done);
}

export type PayloadMigrationSlice = Pick<
  LauncherState,
  | 'migration'
  | 'payloads'
  | 'payloadProgress'
  | 'payloadUpdating'
  | 'missingPayloadPrompt'
  | 'loadPayloads'
  | 'setPayloadAutoUpdate'
  | 'updatePayloads'
  | 'cancelPayloads'
  | 'importPayloadsFromDir'
  | 'dismissMigration'
  | 'dismissPayloadOnboarding'
  | 'clearMissingPayloadPrompt'
  | 'importMigration'
>;

export function createPayloadMigrationSlice(
  set: LauncherSet,
  get: LauncherGet,
  rt: LauncherRuntime,
): PayloadMigrationSlice {
  return {
    migration: null,
    payloads: [],
    payloadProgress: {},
    payloadUpdating: false,
    missingPayloadPrompt: null,

    loadPayloads: (invalidatedIcon) => {
      const previous = get().payloads;
      const pending = rt.payloadRead?.previous === previous ? rt.payloadRead : undefined;
      if (pending && !invalidatedIcon) return pending.request;
      // A completed automatic update needs a newer read than one already in flight.
      const invalidated = pending?.invalidated ?? new Set<string>();
      if (invalidatedIcon) invalidated.add(invalidatedIcon);
      const request = rpc<ServerPayloadInfoDto[]>('payloads.list').then((payloads) => {
        if (rt.payloadRead?.request !== request || previous !== get().payloads || get().payloadUpdating) return;
        // Opening the tab refreshes the list. Keep an in-flight integrity check
        // tied to its unchanged profile, but invalidate it after an actual update.
        set({ payloads: payloads.map((p) => {
          const old = previous.find((entry) => entry.iconName === p.iconName);
          return old && !invalidated.has(p.iconName) && shallow(old, p) ? old : p;
        }) });
      }).catch((error) => {
        if (rt.payloadRead?.request !== request || previous !== get().payloads) return;
        get().pushToast('warn', error instanceof Error ? error.message : String(error));
      }).finally(() => {
        if (rt.payloadRead?.request === request) rt.payloadRead = undefined;
      });
      rt.payloadRead = { previous, invalidated, request };
      return request;
    },

    setPayloadAutoUpdate: async (iconName, enabled) => {
      const payloads = await rpc<ServerPayloadInfoDto[]>('payloads.setAutoUpdate', {
        iconName,
        enabled,
      });
      set({ payloads });
    },

    updatePayloads: async (iconNames, force = false) => {
      if (get().payloadUpdating || hasAutomaticPayloadUpdate(get())) throw new Error('切服资源正在更新中。');
      const targets = iconNames.length ? iconNames :
        get().payloads.filter((p) => p.supportsOnlineUpdate).map((p) => p.iconName);
      const previous = get().payloadProgress;
      const progress = { ...previous };
      for (const icon of targets) delete progress[icon];
      const queued = queuePayloads(targets);
      set({ payloadUpdating: true, payloadProgress: progress });
      try {
        const batch = await rpc<PayloadUpdateBatchDto>('payloads.update', { iconNames, force });
        // The host can already be starting its next automatic check before the reply arrives.
        const final = { ...get().payloadProgress };
        for (const result of batch.results) {
          receivePayloadProgress(result);
          if (!final[result.iconName]?.automatic) final[result.iconName] = result;
        }
        for (const task of queued) finishPending(task, 'cancelled', '未执行此渠道');
        set({ payloads: batch.profiles, payloadProgress: final });
        return batch;
      } catch (error) {
        // Keep confirmed outcomes, including failures the user can retry.
        for (const task of queued) finishPending(task, 'failed', error instanceof Error ? error.message : String(error));
        const confirmed = { ...previous };
        for (const event of Object.values(get().payloadProgress)) {
          if (event.done || event.automatic) confirmed[event.iconName] = event;
        }
        set({ payloadProgress: confirmed });
        throw error;
      } finally {
        set({ payloadUpdating: false });
        if (rt.deferredPayloadRefresh) {
          rt.deferredPayloadRefresh = false;
          void get().loadPayloads();
        }
      }
    },

    cancelPayloads: async () => {
      try {
        await rpc('payloads.cancel');
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
      }
    },

    importPayloadsFromDir: async (sourceDir) => {
      if (get().payloadUpdating || hasAutomaticPayloadUpdate(get())) throw new Error('切服资源正在更新中。');
      const res = await rpc<{ importedCount: number; profiles: ServerPayloadInfoDto[]; warnings?: string[] }>(
        'payloads.importFromDir',
        { sourceDir },
      );
      if (!res.importedCount) {
        get().pushToast('warn', res.warnings?.[0] || '未找到可导入的切服资源，请检查目录。');
        return 0;
      }
      set({ payloads: res.profiles, payloadProgress: {} });
      const message = `已导入 ${res.importedCount} 个渠道切服资源。`;
      if (res.warnings?.length) get().pushToast('warn', message + res.warnings[0]);
      else get().pushToast('success', message);
      return res.importedCount;
    },

    dismissMigration: async () => {
      await rpc('migration.dismiss');
      set((s) => {
        const shouldOpenPayloadOnboarding =
          s.modal === 'migrationPrompt' &&
          !s.settings?.payloadOnboardingDismissed &&
          s.payloads.some((p) => p.supportsOnlineUpdate) &&
          s.payloads.every((p) => !p.directoryExists);
        return {
          modal:
            s.modal === 'migrationPrompt'
              ? shouldOpenPayloadOnboarding
                ? 'payloadOnboarding'
                : null
              : s.modal,
          migration: s.migration ? { ...s.migration, shouldPromptImport: false } : null,
        };
      });
    },

    dismissPayloadOnboarding: async () => {
      await get().updateSettings({ payloadOnboardingDismissed: true });
      set((s) => ({
        modal: s.modal === 'payloadOnboarding' ? null : s.modal,
      }));
    },

    clearMissingPayloadPrompt: () =>
      set((s) => ({
        missingPayloadPrompt: null,
        modal: s.modal === 'missingPayload' ? null : s.modal,
      })),

    importMigration: async (options) => {
      const res = await rpc<ImportLegacyResultDto>('migration.import', { ...options });
      const boot = await rpc<BootStateDto>('app.getBootState');
      rt.applyBoot(boot, true);
      return res;
    },
  };
}
