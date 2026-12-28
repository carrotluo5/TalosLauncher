import { createBridgeClient, RpcError } from '@launcher-kit/ui';

export { RpcError };

// A timeout bounds the UI wait only. Never replay an operation automatically.
function timeoutFor(method: string): number {
  switch (method) {
    case 'games.startUpdate':
    case 'games.startPreload':
    case 'games.startRepair':
    case 'payloads.update':
      return 24 * 60 * 60_000;
    case 'app.prepareUpdate':
    case 'migration.import':
    case 'payloads.importFromDir':
    case 'media.setCustomVideo':
    case 'games.launch':
    case 'dialog.pickFolder':
    case 'dialog.pickImageFile':
    case 'dialog.pickVideoFile':
      return 60 * 60_000;
    case 'app.checkUpdate':
      return 60_000;
    case 'media.refresh':
    case 'payloads.checkIntegrity':
    case 'games.refreshStatus':
    case 'dashboard.refresh':
    case 'sign.skylandSignNow':
    case 'sign.skportSignNow':
      return 5 * 60_000;
    default:
      return 30_000;
  }
}

const client = createBridgeClient({
  getTimeoutMs: timeoutFor,
  loadPreview: async () => (await import('./preview')).mockRpc,
});

export const isWebView2 = client.isWebView2;
export const onBridgeEvent = client.onEvent;
export const rpc = client.rpc;
