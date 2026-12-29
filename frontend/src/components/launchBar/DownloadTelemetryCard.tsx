import { FrostLayer } from '@launcher-kit/ui';
import type { GameStatusDto } from '../../bridge/types';
import { formatBytes, formatSpeed } from '../../utils/format';

interface DownloadTelemetryCardProps {
  status: GameStatusDto;
  isDownloading: boolean;
  isPausing: boolean;
  isRepairing: boolean;
  samples: number[];
}

export function DownloadTelemetryCard({
  status,
  isDownloading,
  isPausing,
  isRepairing,
  samples,
}: DownloadTelemetryCardProps) {
  return (
    <div className="relative w-[340px] rounded-[14px] hg-popover p-3.5">
      <FrostLayer />
      <div className="flex items-center justify-between text-xs">
        <span className="truncate font-medium text-zinc-100">
          {status.operationStage || (isRepairing ? '校验游戏中...' : isPausing ? '正在暂停下载...' : '下载中...')}
        </span>
        <span
          className="ml-2 shrink-0 font-mono-tech font-semibold"
          style={{ color: 'var(--accent)' }}
        >
          {status.progressPercent.toFixed(1)}%
        </span>
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
        <div
          className="h-full transition-all duration-200"
          style={{
            width: `${Math.min(100, Math.max(2, status.progressPercent))}%`,
            backgroundColor: 'var(--accent)',
          }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between font-mono-tech text-[11px] text-zinc-300">
        <span>
          {status.totalBytes > 0
            ? `${formatBytes(status.downloadedBytes)} / ${formatBytes(status.totalBytes)}`
            : '计算资源中...'}
        </span>
        {isDownloading && status.speedBytesPerSec > 0 && (
          <span className="text-white">
            {formatSpeed(status.speedBytesPerSec)}
          </span>
        )}
      </div>

      {samples.length > 1 && <SpeedSparkline samples={samples} />}
    </div>
  );
}

function SpeedSparkline({ samples }: { samples: number[] }) {
  const max = Math.max(...samples, 1024 * 1024);
  const w = 314;
  const h = 24;
  const points = samples
    .map((v, i) => {
      const x = (i / Math.max(1, samples.length - 1)) * w;
      const y = h - (v / max) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="mt-1.5 h-6 w-full overflow-visible opacity-80"
    >
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}
