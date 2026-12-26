export class RpcError extends Error {
  readonly code?: string;
  readonly data?: unknown;

  constructor(message: string, code?: string, data?: unknown) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    this.data = data;
  }
}

interface WebView2Bridge {
  postMessage: (message: unknown) => void;
  addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
  removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
}

declare global {
  interface Window {
    chrome?: {
      webview?: WebView2Bridge;
    };
  }
}

interface PendingCall {
  timer: ReturnType<typeof setTimeout>;
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
}

type EventListener = (payload: unknown) => void;

const pending = new Map<string, PendingCall>();
const eventListeners = new Map<string, Set<EventListener>>();
let rpcSeq = 0;
let initialized = false;

export const isWebView2 = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.chrome?.webview);

function ensureInitialized(): void {
  if (initialized) return;
  const wv = window.chrome?.webview;
  if (!wv) return;
  initialized = true;

  wv.addEventListener('message', (event: MessageEvent) => {
    let msg: Record<string, unknown>;
    try {
      msg = typeof event.data === 'string'
        ? (JSON.parse(event.data) as Record<string, unknown>)
        : (event.data as Record<string, unknown>);
    } catch {
      return;
    }

    if (!msg || typeof msg !== 'object') return;

    if (typeof msg.id === 'string' && msg.id.length > 0) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(msg.data);
      } else {
        entry.reject(
          new RpcError(
            typeof msg.error === 'string' ? msg.error : 'RPC 调用失败',
            typeof msg.errorCode === 'string' ? msg.errorCode : undefined,
            msg.errorData,
          ),
        );
      }
      return;
    }

    if (typeof msg.event === 'string' && msg.event.length > 0) {
      const set = eventListeners.get(msg.event);
      if (!set) return;
      for (const listener of set) {
        try {
          listener(msg.payload);
        } catch {
          // Isolate listener failures.
        }
      }
    }
  });
}

export function onBridgeEvent<T = unknown>(
  eventName: string,
  handler: (payload: T) => void,
): () => void {
  ensureInitialized();
  let set = eventListeners.get(eventName);
  if (!set) {
    set = new Set();
    eventListeners.set(eventName, set);
  }
  const wrapped = handler as EventListener;
  set.add(wrapped);
  return () => {
    set?.delete(wrapped);
  };
}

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

export async function rpc<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
  ensureInitialized();

  const wv = window.chrome?.webview;
  if (!wv) {
    const { mockRpc } = await import('./preview');
    return mockRpc(method, params) as T;
  }

  const id = `rpc_${++rpcSeq}_${Date.now()}`;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new RpcError(`等待启动器响应超时（${method}），请检查操作状态。`, 'RPC_TIMEOUT'));
    }, timeoutFor(method));
    pending.set(id, { resolve: resolve as (data: unknown) => void, reject, timer });
    try {
      wv.postMessage({ id, method, params: params ?? {} });
    } catch (error) {
      clearTimeout(timer);
      pending.delete(id);
      reject(error);
    }
  });
}
