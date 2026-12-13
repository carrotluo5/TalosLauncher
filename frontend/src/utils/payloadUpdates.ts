import type { PayloadProgressEvent, PayloadUpdateBatchDto, ToastMessage } from '../bridge/types';

export function summarizePayloadUpdate({ results }: PayloadUpdateBatchDto) {
  const failed = results.filter((r) => r.failed).map((r) => r.iconName);
  const cancelled = results.filter((r) => r.stage === 'Cancelled').map((r) => r.iconName);
  const succeeded = results.filter((r) => r.stage === 'Completed').length;
  const kind: ToastMessage['kind'] = failed.length
    ? succeeded ? 'warn' : 'error'
    : cancelled.length ? 'info' : succeeded ? 'success' : 'warn';
  const message = results.length
    ? `切服资源更新成功 ${succeeded} 个，失败 ${failed.length} 个，取消 ${cancelled.length} 个。`
    : '没有可在线更新的切服资源。';
  return { failed, cancelled, succeeded, kind, message };
}

export function isPayloadReady(batch: PayloadUpdateBatchDto, iconName: string) {
  // An old directory can survive a failed update or cancellation.
  return batch.results.some((r) => r.iconName === iconName && r.stage === 'Completed') &&
    batch.profiles.some((p) => p.iconName === iconName && p.directoryExists);
}

const stageLabels: Record<string, string> = {
  Checking: '检查中',
  Comparing: '比对中',
  Downloading: '下载中',
  Verifying: '校验中',
  Applying: '应用中',
};

export function payloadProgressText(event?: PayloadProgressEvent) {
  if (!event) return '';
  if (event.failed) return event.errorMessage || '更新失败，请重试。';
  if (event.stage === 'Cancelled') return '已取消';
  if (event.done) return '';
  return `${stageLabels[event.stage] ?? event.stage} ${event.currentFile}`.trim();
}
