export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return '0 MB/s';
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

export function getChannelShortTag(channel: string): string {
  switch (channel) {
    case 'Official':
      return '官';
    case 'Bilibili':
      return 'B';
    case 'Global':
      return '国际';
    case 'GooglePlay':
      return 'GP';
    case 'Steam':
      return 'Steam';
    default:
      return channel.slice(0, 3);
  }
}
