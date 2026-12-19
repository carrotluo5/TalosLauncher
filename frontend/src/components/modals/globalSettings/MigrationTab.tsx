import { useState } from 'react';
import { ArrowDownToLine, CheckCircle2 } from 'lucide-react';
import { rpc } from '../../../bridge/client';
import type { ImportLegacyOptions, LegacyDetectionDto } from '../../../bridge/types';
import { SettingsGroup, SettingsToggle } from './SettingsControls';

export function MigrationTab({
  migration,
  migLoadPath,
  onChangeLoadPath,
  migBusy,
  payloadBusy,
  onRunMigration,
  showError,
}: {
  migration: LegacyDetectionDto | null;
  migLoadPath: string;
  onChangeLoadPath: (path: string) => void;
  migBusy: boolean;
  payloadBusy: boolean;
  onRunMigration: (options: ImportLegacyOptions) => Promise<void>;
  showError: (err: unknown) => void;
}) {
  const [migConfig, setMigConfig] = useState(true);
  const [migAccounts, setMigAccounts] = useState(true);
  const [migPlaytime, setMigPlaytime] = useState(true);
  const [migCovers, setMigCovers] = useState(true);
  const [migPayloads, setMigPayloads] = useState(true);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs text-zinc-400">
        <span className="truncate font-mono-tech">
          {migration?.configPath || '%LocalAppData%\\XelLauncher\\config.json'}
        </span>
        {migration?.alreadyImportedAtUtc && (
          <span className="flex shrink-0 items-center gap-1.5 text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>已导入</span>
          </span>
        )}
      </div>

      <SettingsGroup>
        <SettingsToggle
          title="游戏配置 (config.json)"
          checked={migConfig}
          onChange={setMigConfig}
          badge={migration?.configExists
            ? `检测到 ${migration.configuredGamesCount} 项`
            : '未检测到'}
        />
        <SettingsToggle
          title="账号快照与游玩时长"
          checked={migAccounts && migPlaytime}
          onChange={(v) => {
            setMigAccounts(v);
            setMigPlaytime(v);
          }}
          badge={`${migration?.accountBackupCount ?? 0} 份快照`}
        />
        <SettingsToggle
          title="封面与公告缓存"
          checked={migCovers}
          onChange={setMigCovers}
          badge={migration?.hasCovers ? '已检测' : '无'}
        />
        <SettingsToggle
          title="切服资源目录 (load/)"
          checked={migPayloads}
          onChange={setMigPayloads}
        />
      </SettingsGroup>

      {migPayloads && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={migLoadPath}
            onChange={(e) => onChangeLoadPath(e.target.value)}
            placeholder="原 XelLauncher 的 load 目录路径..."
            className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white font-mono-tech outline-none focus:border-white/35"
          />
          <button
            type="button"
            onClick={async () => {
              const picked = await rpc<string | null>('dialog.pickFolder', {
                title: '选择原 XelLauncher load 目录',
                initialDirectory: migLoadPath || undefined,
              }).catch(showError);
              if (picked) onChangeLoadPath(picked);
            }}
            className="rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs text-zinc-200 hover:bg-white/15"
          >
            浏览
          </button>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={migBusy || (migPayloads && payloadBusy)}
          onClick={() =>
            void onRunMigration({
              importConfig: migConfig,
              importAccounts: migAccounts,
              importPlaytime: migPlaytime,
              importCovers: migCovers,
              importPayloads: migPayloads,
              customLoadPath: migLoadPath,
            })
          }
          className="flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold transition hover:brightness-110 disabled:opacity-50"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
          }}
        >
          <ArrowDownToLine className="h-4 w-4" />
          <span>{migBusy ? '导入中...' : '开始迁移'}</span>
        </button>
      </div>
    </div>
  );
}
