import { onBridgeEvent } from '../../bridge/client';
import type {
  GameDashboardDto,
  GameMediaDto,
  GameStatusDto,
  OperationProgressEvent,
  PayloadProgressEvent,
  SignProgressEvent,
  SignProviderStateDto,
  ToastMessage,
  WindowStateDto,
} from '../../bridge/types';
import { bindInstallRoot, receiveGameProgress, receivePayloadProgress } from '../downloadTasks';
import type {
  GlobalSettingsTab,
  LauncherGet,
  LauncherRuntime,
  LauncherSet,
  ModalKind,
} from './types';

let eventsWired = false;

export function wireBridgeEvents(
  set: LauncherSet,
  get: LauncherGet,
  rt: LauncherRuntime,
): void {
  if (eventsWired) return;
  eventsWired = true;

  onBridgeEvent<GameStatusDto>('game:statusChanged', (status) => {
    if (status.state === 'downloading') bindInstallRoot(status.iconName, status.installPath);
    set((s) => {
      const nextHistory = { ...s.speedHistory };
      if (status.state === 'downloading' && status.speedBytesPerSec >= 0) {
        const prev = nextHistory[status.iconName] ?? [];
        nextHistory[status.iconName] = [...prev.slice(-23), status.speedBytesPerSec];
      } else if (status.state !== 'downloading') {
        nextHistory[status.iconName] = [];
      }
      return {
        statuses: { ...s.statuses, [status.iconName]: status },
        speedHistory: nextHistory,
      };
    });
  });

  onBridgeEvent<GameMediaDto>('game:mediaUpdated', (mediaDto) => {
    set((s) => ({
      media: { ...s.media, [mediaDto.iconName]: mediaDto },
    }));
  });

  onBridgeEvent<GameDashboardDto>('dashboard:updated', (dash) => {
    set((s) => ({
      dashboards: { ...s.dashboards, [dash.iconName]: dash },
    }));
  });

  onBridgeEvent<SignProgressEvent>('sign:progress', (ev) => {
    const appendStateLog = (prev: SignProviderStateDto | null): SignProviderStateDto | null => {
      if (!prev) return prev;
      const msg = (ev.message ?? '').trim();
      if (!msg) return prev;
      const nextLogs = [...prev.logs, msg].slice(-200);
      return { ...prev, logs: nextLogs };
    };

    set((s) => ({
      skylandState: ev.provider === 'skyland' ? appendStateLog(s.skylandState) : s.skylandState,
      skportState: ev.provider === 'skport' ? appendStateLog(s.skportState) : s.skportState,
    }));
  });

  onBridgeEvent<OperationProgressEvent>('game:operationProgress', (ev) => {
    receiveGameProgress(ev);
    if (ev.kind === 'launch') {
      set((s) => ({
        launchBusy: { ...s.launchBusy, [ev.iconName]: !ev.done },
      }));
    }
  });

  onBridgeEvent<PayloadProgressEvent>('payload:progress', (ev) => {
    if (!ev.automatic && (!get().payloadUpdating || get().payloadProgress[ev.iconName]?.done)) return;
    receivePayloadProgress(ev);
    set((s) => ({
      payloadProgress: { ...s.payloadProgress, [ev.iconName]: ev },
    }));
    if (ev.automatic && ev.done) {
      if (get().payloadUpdating) rt.deferredPayloadRefresh = true;
      else void get().loadPayloads(ev.iconName);
    }
  });

  onBridgeEvent<WindowStateDto>('window:stateChanged', (windowState) => {
    set({ windowState });
  });

  onBridgeEvent<{ kind: ToastMessage['kind']; message: string }>('app:toast', (t) => {
    get().pushToast(t.kind || 'info', t.message);
  });

  onBridgeEvent<{ modal?: ModalKind; tab?: GlobalSettingsTab }>('app:openModal', (ev) => {
    if (ev?.modal) {
      get().openModal(ev.modal, ev.tab);
    }
  });
}
