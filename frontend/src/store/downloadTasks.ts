import { create } from 'zustand';
import type { OperationProgressEvent, PayloadProgressEvent } from '../bridge/types';
import { payloadProgressText } from '../utils/payloadUpdates';

export type GameTaskKind = 'update' | 'preload' | 'repair';
export type TaskState = 'queued' | 'running' | 'pausing' | 'paused' | 'completed' | 'failed' | 'cancelled';
export interface DownloadTask {
  id: number;
  iconName: string;
  kind: GameTaskKind | 'payload';
  root: string;
  automatic: boolean;
  state: TaskState;
  message: string;
  percent: number;
  downloaded: number;
  total: number;
  speed: number;
  canPause: boolean;
  updatedAt: number;
}

export const isWorking = (t: DownloadTask) =>
  t.state === 'running' || t.state === 'queued' || t.state === 'pausing';
export const sameRoot = (a: string, b: string) => {
  const normalize = (path: string) => path.trim().replace(/[\\/]+$/, '').replaceAll('/', '\\').toLowerCase();
  return Boolean(a && b && normalize(a) === normalize(b));
};

// Each job is represented once, even when the host pushes identical game status
// updates for every channel sharing one installation. No polling or disk writes.
export const useDownloadTasks = create<DownloadTask[]>(() => []);
let sequence = 0;
const tasks = useDownloadTasks.getState;
const replace = (next: DownloadTask[]) => useDownloadTasks.setState(next, true);
const change = (id: number, patch: Partial<DownloadTask>) => {
  replace(tasks().map((t) => t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t));
};

function begin(kind: DownloadTask['kind'], iconName: string, root = '', automatic = false) {
  const same = (t: DownloadTask) => t.kind === kind &&
    (t.iconName === iconName || sameRoot(t.root, root));
  if (tasks().some((t) => same(t) && isWorking(t))) return;
  const task: DownloadTask = {
    id: ++sequence, iconName, kind, root, automatic,
    state: kind === 'payload' && !automatic ? 'queued' : 'running', message: '',
    percent: 0, downloaded: 0, total: 0, speed: 0, canPause: false, updatedAt: Date.now(),
  };
  replace([task, ...tasks().filter((t) => !same(t))]);
  return task;
}

export function beginGameTask(kind: GameTaskKind, iconName: string, root: string) {
  return begin(kind, iconName, root);
}

export function bindInstallRoot(iconName: string, path: string) {
  const task = tasks().find((t) => t.kind === 'update' && t.iconName === iconName && !t.root && isWorking(t));
  if (task && path) change(task.id, { root: path });
}

export function queuePayloads(icons: string[]) {
  return icons.map((icon) => begin('payload', icon)).filter((t) => t !== undefined);
}

export function finishPending(task: DownloadTask, state: 'cancelled' | 'completed' | 'failed', message = '') {
  // The RPC can resolve after the user has already started a new attempt.
  const current = tasks().find((t) => t.id === task.id);
  if (!current || !isWorking(current)) return;
  change(task.id, { state, message, percent: state === 'completed' ? 100 : current.percent, speed: 0, canPause: false });
}

export function receiveGameProgress(ev: OperationProgressEvent) {
  if (ev.kind !== 'update' && ev.kind !== 'preload' && ev.kind !== 'repair') return;
  const current = tasks().find((t) => t.iconName === ev.iconName && t.kind === ev.kind);
  if (!current || !isWorking(current)) return;
  const state = !ev.done ? current.state :
    ev.failed ? 'failed' : ev.stage === 'Paused' ? 'paused' :
    ev.canceled || ev.stage === 'None' ? 'cancelled' : 'completed';
  change(current.id, {
    state, message: ev.message,
    percent: state === 'completed' ? 100 : ev.done ? current.percent : ev.progressPercent,
    downloaded: ev.done ? current.downloaded : ev.downloadedBytes,
    total: ev.done ? current.total : ev.totalBytes,
    speed: ev.done ? 0 : ev.speedBytesPerSec,
    canPause: state === 'running' && ev.canPause,
  });
}

export function receivePayloadProgress(ev: PayloadProgressEvent) {
  const automatic = Boolean(ev.automatic);
  let current = tasks().find((t) => t.kind === 'payload' && t.iconName === ev.iconName && t.automatic === automatic);
  if (automatic && !ev.done && (!current || !isWorking(current))) {
    current = begin('payload', ev.iconName, '', true);
  }
  if (!current || !isWorking(current)) return;
  const state = !ev.done ? 'running' : ev.failed ? 'failed' :
    ev.stage === 'Cancelled' ? 'cancelled' : 'completed';
  const percent = ev.totalBytes > 0 ? Math.min(100, ev.downloadedBytes / ev.totalBytes * 100) : 0;
  change(current.id, {
    state, message: payloadProgressText(ev),
    percent: state === 'completed' ? 100 : ev.done ? current.percent : percent,
    downloaded: ev.done && !ev.totalBytes ? current.downloaded : ev.downloadedBytes,
    total: ev.done && !ev.totalBytes ? current.total : ev.totalBytes,
  });
}

export function runningUpdateId(iconName: string, root: string) {
  return tasks().find((t) => t.kind === 'update' && t.state === 'running' &&
    (t.iconName === iconName || sameRoot(t.root, root)))?.id;
}

export function markPausing(id: number | undefined) {
  // A pause can finish and the user can resume before the pause response arrives.
  if (id !== undefined && tasks().some((t) => t.id === id && t.state === 'running')) {
    change(id, { state: 'pausing', canPause: false, speed: 0 });
  }
}

export function forgetPaused(iconName: string, root: string) {
  replace(tasks().filter((t) => t.state !== 'paused' || (t.iconName !== iconName && !sameRoot(t.root, root))));
}

export function clearHistory() {
  replace(tasks().filter((t) => isWorking(t) || t.state === 'paused'));
}
