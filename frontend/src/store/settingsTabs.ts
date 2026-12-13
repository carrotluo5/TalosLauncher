import { rpc } from '../bridge/client';
import type { LegacyDetectionDto, ServerPayloadInfoDto } from '../bridge/types';
import { useLauncherStore as store } from './useLauncherStore';

// An empty string is an explicit choice. Only untouched inputs follow detection.
export function migrationLoadPath(custom: string | undefined, migration: LegacyDetectionDto | null) {
  return custom ?? migration?.detectedLoadPath ?? '';
}

// A tab may be closed and reopened before its previous exit animation finishes.
// Invalidate its read as soon as the store leaves the tab, even before unmount.
export function readSettingsTab(tab: 'migration' | 'logs', onLogs: (text: string) => void) {
  const { migration, pushToast, modal, globalSettingsTab } = store.getState();
  if (modal !== 'globalSettings' || globalSettingsTab !== tab) return;
  let active = true;
  const unsubscribe = store.subscribe((state) => {
    if (state.modal !== 'globalSettings' || state.globalSettingsTab !== tab ||
        (tab === 'migration' && state.migration !== migration)) cancel();
  });
  function cancel() {
    active = false;
    unsubscribe();
  }

  const read = tab === 'logs'
    ? rpc<string>('logs.get', { maxLines: 500 }).then((text) => { if (active) onLogs(text); })
    : rpc<LegacyDetectionDto>('migration.detect').then((detected) => {
        if (active && detected) store.setState({ migration: detected });
      });
  void read.catch((err) => {
    if (active) pushToast('error', err instanceof Error ? err.message : String(err));
  }).finally(cancel);
  return cancel;
}

// Each visit needs at most one read. A completed import or update can supply
// the list itself while the tab is waiting for the operation to finish.
export function createPayloadTabRefresh() {
  let visit: { initial: ServerPayloadInfoDto[]; refreshed: boolean } | undefined;
  return (open: boolean, busy: boolean) => {
    if (!open) {
      visit = undefined;
      return;
    }
    const { payloads, loadPayloads } = store.getState();
    visit ??= { initial: payloads, refreshed: false };
    if (busy || visit.refreshed) return;
    visit.refreshed = true;
    if (visit.initial === payloads) void loadPayloads();
  };
}
