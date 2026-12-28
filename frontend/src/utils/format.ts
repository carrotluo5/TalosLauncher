import { formatBytes as kitFormatBytes } from '@launcher-kit/ui';
export { formatSpeed, getChannelShortTag } from '@launcher-kit/ui';

export function formatBytes(bytes: number): string {
  return kitFormatBytes(bytes, { precision: 'adaptive' });
}
