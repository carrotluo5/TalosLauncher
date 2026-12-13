import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  CloudDownload,
  Copy,
  Database,
  ExternalLink,
  FolderOpen,
  Info,
  Palette,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { rpc } from '../../bridge/client';
import type { PayloadProgressEvent, ServerPayloadInfoDto } from '../../bridge/types';
import { createPayloadTabRefresh, migrationLoadPath, readSettingsTab } from '../../store/settingsTabs';
import {
  useLauncherStore,
  hasAutomaticPayloadUpdate,
  type GlobalSettingsTab,
} from '../../store/useLauncherStore';
import { formatBytes } from '../../utils/format';
import { payloadProgressText, summarizePayloadUpdate } from '../../utils/payloadUpdates';
import { AppUpdatePanel } from '../AppUpdatePanel';
import { PayloadIntegrityCheck } from '../PayloadIntegrityCheck';
import { ModalShell } from './ModalShell';

const TABS: { id: GlobalSettingsTab; label: string; icon: typeof Settings }[] = [
  { id: 'general', label: '常规设置', icon: Settings },
  { id: 'payloads', label: '切服资源 (load/)', icon: Database },
  { id: 'migration', label: 'Xel 数据迁移', icon: ArrowDownToLine },
  { id: 'appearance', label: '视觉与外观', icon: Palette },
  { id: 'logs', label: '运行日志', icon: ScrollText },
  { id: 'about', label: '关于项目', icon: Info },
];

function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      {title && <h3 className="px-1 text-xs font-semibold text-zinc-300">{title}</h3>}
      <div className="divide-y divide-white/8 overflow-hidden rounded-xl border border-white/10 bg-white/[0.025]">
        {children}
      </div>
    </section>
  );
}

function payloadBadge(profile: ServerPayloadInfoDto, progress?: PayloadProgressEvent) {
  const neutral = 'bg-zinc-700/40 text-zinc-400';
  if (progress?.failed) return ['更新失败', 'bg-red-500/15 text-red-300'];
  if (progress?.stage === 'Cancelled') return ['已取消', neutral];
  if (progress && !progress.done) return ['更新中', 'bg-amber-500/15 text-amber-300'];
  if (profile.isCurrentVersion) return ['已是最新', 'bg-emerald-500/15 text-emerald-300'];
  if (profile.directoryExists) return ['已就绪', 'bg-sky-500/15 text-sky-300'];
  return ['未拉取', neutral];
}

export function GlobalSettingsModal() {
  const settings = useLauncherStore((s) => s.settings);
  const windowState = useLauncherStore((s) => s.windowState);
  const tab = useLauncherStore((s) => s.globalSettingsTab);
  const open = useLauncherStore((s) => s.modal === 'globalSettings');
  const openModal = useLauncherStore((s) => s.openModal);
  const closeModal = useLauncherStore((s) => s.closeModal);
  const saveSettings = useLauncherStore((s) => s.updateSettings);

  const payloads = useLauncherStore((s) => s.payloads);
  const payloadProgress = useLauncherStore((s) => s.payloadProgress);
  const [refreshPayloadTab] = useState(createPayloadTabRefresh);
  const setPayloadAutoUpdate = useLauncherStore((s) => s.setPayloadAutoUpdate);
  const updatePayloads = useLauncherStore((s) => s.updatePayloads);
  const cancelPayloads = useLauncherStore((s) => s.cancelPayloads);
  const importPayloadsFromDir = useLauncherStore((s) => s.importPayloadsFromDir);

  const migration = useLauncherStore((s) => s.migration);
  const importMigration = useLauncherStore((s) => s.importMigration);
  const pushToast = useLauncherStore((s) => s.pushToast);

  const payloadUpdating = useLauncherStore((s) => s.payloadUpdating);
  const [importing, setImporting] = useState(false);
  const [logsText, setLogsText] = useState('');
  const [logRevision, refreshLogs] = useState(0);
  const [migConfig, setMigConfig] = useState(true);
  const [migAccounts, setMigAccounts] = useState(true);
  const [migPlaytime, setMigPlaytime] = useState(true);
  const [migCovers, setMigCovers] = useState(true);
  const [migPayloads, setMigPayloads] = useState(true);
  const [customLoadPath, setCustomLoadPath] = useState<string>();
  const migLoadPath = migrationLoadPath(customLoadPath, migration);
  const [migBusy, setMigBusy] = useState(false);
  const automatic = useLauncherStore(hasAutomaticPayloadUpdate);
  const payloadBusy = payloadUpdating || automatic || importing || migBusy;
  const showError = (err: unknown) => pushToast('error', err instanceof Error ? err.message : String(err));
  const updateSettings = (patch: Parameters<typeof saveSettings>[0]) => saveSettings(patch).catch(showError);

  useEffect(() => {
    if (open && (tab === 'migration' || tab === 'logs')) return readSettingsTab(tab, setLogsText);
  }, [open, tab, logRevision]);

  useEffect(() => {
    refreshPayloadTab(open && tab === 'payloads', payloadBusy);
  }, [open, tab, payloadBusy, refreshPayloadTab]);

  if (!settings) return null;

  const failedTargets = payloads
    .filter((p) => p.supportsOnlineUpdate && payloadProgress[p.iconName]?.failed)
    .map((p) => p.iconName);

  const handleUpdateAllPayloads = async (targets: string[]) => {
    if (!targets.length || payloadBusy) return;
    try {
      const summary = summarizePayloadUpdate(await updatePayloads(targets, false));
      pushToast(summary.kind, summary.message);
    } catch (err) {
      showError(err);
    }
  };

  const handleImportPayloadsFolder = async () => {
    const dir = await rpc<string | null>('dialog.pickFolder', {
      title: '选择包含 ArkOfficial / EndOfficial / EndSteam 等的 load 目录',
      initialDirectory: migLoadPath || undefined,
    });
    if (!dir) return;
    setImporting(true);
    try {
      await importPayloadsFromDir(dir);
    } finally {
      setImporting(false);
    }
  };

  const handleMigrationRun = async () => {
    setMigBusy(true);
    try {
      const res = await importMigration({
        importConfig: migConfig,
        importAccounts: migAccounts,
        importPlaytime: migPlaytime,
        importCovers: migCovers,
        importPayloads: migPayloads,
        customLoadPath: migLoadPath,
      });
      const counts = `已迁移 ${res.importedGames} 个游戏、${res.importedAccounts} 个账号、${res.importedPayloadChannels} 个切服目录。`;
      if (res.warnings?.length) {
        pushToast('warn', `${counts}有 ${res.warnings.length} 条提示。${res.warnings[0]}`);
      } else {
        pushToast('success', counts);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setMigBusy(false);
    }
  };

  const renderToggle = (
    title: string,
    checked: boolean,
    onChange: (val: boolean) => void,
    note?: { badge?: string; description?: string },
  ) => (
    <label className="flex min-h-[42px] cursor-pointer items-center justify-between gap-4 px-3.5 py-2 transition-colors hover:bg-white/5 focus-within:bg-white/5">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium leading-5 text-zinc-100">
          {title}
          {note?.badge && (
            <span className="rounded-md bg-white/8 px-1.5 text-[11px] font-normal leading-[18px] text-zinc-300">{note.badge}</span>
          )}
        </span>
        {note?.description && (
          <span className="mt-0.5 block text-balance text-xs leading-[18px] text-zinc-400">{note.description}</span>
        )}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-9 shrink-0 appearance-none rounded-full bg-white/20 p-[3px] transition-colors before:block before:size-3.5 before:rounded-full before:bg-zinc-100 before:shadow-sm before:transition-transform checked:bg-[var(--accent)] checked:before:translate-x-4 checked:before:bg-[var(--accent-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:before:transition-none"
      />
    </label>
  );

  return (
    <ModalShell
      title="设置"
      widthClass="w-[860px]"
      onClose={closeModal}
    >
      <div className="flex h-[min(500px,calc(85vh_-_108px))] flex-col gap-4 sm:flex-row">
        {/* Left Tab Rail */}
        <nav className="flex shrink-0 gap-1 overflow-x-auto sm:w-44 sm:flex-col sm:border-r sm:border-white/10 sm:pr-4">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = t.id === tab;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => openModal('globalSettings', t.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium leading-5 transition-colors ${
                  active
                    ? 'bg-white/10 text-white'
                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                }`}
              >
                <Icon
                  className="h-4 w-4 shrink-0"
                  style={active ? { color: 'var(--accent)' } : undefined}
                />
                <span className="whitespace-nowrap">{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Content */}
        <div key={tab} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain pr-2 [scrollbar-gutter:stable]">
          {tab === 'general' && (
            <div className="flex flex-col gap-3.5">
              <SettingsGroup title="游戏运行">
                {renderToggle(
                  '共用目录启用硬链接运行时',
                  settings.useHardLink,
                  (v) => void updateSettings({ useHardLink: v }),
                )}
                {renderToggle(
                  '游戏运行时低资源模式',
                  settings.lowResourceMode,
                  (v) => void updateSettings({ lowResourceMode: v }),
                  { description: '切出启动器时暂停视频和轮播，最小化后尝试挂起页面。下载和计时继续。' },
                )}
              </SettingsGroup>

              <SettingsGroup title="启动与托盘">
                {renderToggle(
                  '启动时请求管理员权限 (UAC)',
                  settings.requireAdminOnStartup,
                  (v) => void updateSettings({ requireAdminOnStartup: v }),
                  { badge: '重启生效' },
                )}
                {renderToggle(
                  '启动游戏后隐藏至托盘',
                  settings.hideToTrayOnLaunch,
                  (v) => void updateSettings({ hideToTrayOnLaunch: v }),
                )}
                {renderToggle(
                  '启动游戏后关闭启动器',
                  settings.closeAfterLaunch,
                  (v) => void updateSettings({ closeAfterLaunch: v }),
                )}
                {renderToggle(
                  '关闭窗口时最小化到托盘',
                  settings.minimizeToTray,
                  (v) =>
                    void updateSettings({
                      minimizeToTray: v,
                      showTrayIcon: v || settings.showTrayIcon,
                    }),
                )}
              </SettingsGroup>

              <SettingsGroup title="本地资源">
                {renderToggle(
                  '归档官方封面与公告横幅',
                  settings.archiveLauncherImages,
                  (v) => void updateSettings({ archiveLauncherImages: v }),
                )}
              </SettingsGroup>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void rpc('settings.openDir', { kind: 'config' }).catch(showError)}
                  className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>配置目录</span>
                </button>
                <button
                  type="button"
                  onClick={() => void rpc('settings.openDir', { kind: 'payloads' }).catch(showError)}
                  className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>切服资源目录</span>
                </button>
                {!windowState.isElevated && (
                  <button
                    type="button"
                    onClick={() => void rpc('window.relaunchAsAdmin').catch(showError)}
                    className="ml-auto flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/12 px-3 py-2 text-xs text-amber-200 hover:bg-amber-400/22"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>管理员重启</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'payloads' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.025] p-3">
                <div className="text-xs text-zinc-400">
                  Steam 需自备{' '}
                  <code className="rounded bg-black/50 px-1 py-0.5 text-zinc-200">
                    load\EndSteam
                  </code>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={payloadBusy}
                    onClick={() => void handleImportPayloadsFolder().catch(showError)}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/15 disabled:opacity-40"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>{importing ? '导入中…' : '从本地目录导入'}</span>
                  </button>
                  {!payloadBusy && failedTargets.length > 0 && (
                    <button
                      type="button"
                      data-testid="payload-retry-failed"
                      onClick={() => void handleUpdateAllPayloads(failedTargets)}
                      className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-400/20"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>重试失败项 ({failedTargets.length})</span>
                    </button>
                  )}
                  {payloadUpdating ? (
                    <button
                      type="button"
                      onClick={() => void cancelPayloads()}
                      className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs text-red-200 hover:bg-red-500/25"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>取消</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={payloadBusy || !payloads.some((p) => p.supportsOnlineUpdate)}
                      onClick={() =>
                        void handleUpdateAllPayloads(
                          payloads
                            .filter((p) => p.supportsOnlineUpdate)
                            .map((p) => p.iconName),
                        )
                      }
                      className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition hover:brightness-110 disabled:opacity-40"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      <CloudDownload className="h-3.5 w-3.5" />
                      <span>全部检查更新</span>
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs leading-5 text-zinc-400">
                {automatic ? '正在自动更新切服资源，可在下载任务中心查看进度。'
                  : '点击盾牌检查本地文件。点击刷新可在线检查更新并修复文件，Steam 资源需重新导入。'}
              </p>
              <div className="flex flex-col gap-2">
                {payloads.map((p) => {
                  const prog = payloadProgress[p.iconName];
                  const progressText = prog?.stage === 'Cancelled' ? '' : payloadProgressText(prog);
                  const [badge, color] = payloadBadge(p, prog);
                  return (
                    <div
                      key={p.iconName}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {p.supportsOnlineUpdate ? (
                          <input
                            type="checkbox"
                            checked={p.autoUpdateEnabled}
                            disabled={payloadBusy}
                            onChange={(e) =>
                              void setPayloadAutoUpdate(
                                p.iconName,
                                e.target.checked,
                              ).catch(showError)
                            }
                            title="游戏更新后自动更新此服切服资源"
                            className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                          />
                        ) : (
                          <span className="h-4 w-4 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold text-white">
                              {p.displayNameZh}
                            </span>
                            <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono-tech text-[10px] text-zinc-400">
                              {p.payloadDirectoryName}
                            </span>
                          </div>
                          <div
                            title={progressText || undefined}
                            className={`mt-0.5 truncate font-mono-tech text-[11px] ${prog?.failed ? 'text-red-300' : 'text-zinc-400'}`}
                          >
                            {progressText || (p.directoryExists
                              ? `v${p.version || '?'} · ${p.fileCount} 文件 · ${formatBytes(p.totalBytes)}`
                              : '未拉取')}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <PayloadIntegrityCheck profile={p} disabled={payloadBusy}>
                          <span className={`rounded px-2 py-0.5 text-[10px] font-medium ${color}`}>
                            {badge}
                          </span>
                        </PayloadIntegrityCheck>
                        {p.supportsOnlineUpdate && (
                          <button
                            type="button"
                            disabled={payloadBusy}
                            onClick={() =>
                              void handleUpdateAllPayloads([p.iconName])
                            }
                            className="rounded-lg border border-white/12 bg-white/5 p-1.5 text-zinc-200 hover:bg-white/12 disabled:opacity-40"
                            title="检查更新"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'migration' && (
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
                {renderToggle(
                  '游戏配置 (config.json)',
                  migConfig,
                  setMigConfig,
                  { badge: migration?.configExists
                    ? `检测到 ${migration.configuredGamesCount} 项`
                    : '未检测到' },
                )}
                {renderToggle(
                  '账号快照与游玩时长',
                  migAccounts && migPlaytime,
                  (v) => {
                    setMigAccounts(v);
                    setMigPlaytime(v);
                  },
                  { badge: `${migration?.accountBackupCount ?? 0} 份快照` },
                )}
                {renderToggle(
                  '封面与公告缓存',
                  migCovers,
                  setMigCovers,
                  { badge: migration?.hasCovers ? '已检测' : '无' },
                )}
                {renderToggle(
                  '切服资源目录 (load/)',
                  migPayloads,
                  setMigPayloads,
                )}
              </SettingsGroup>

              {migPayloads && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={migLoadPath}
                    onChange={(e) => setCustomLoadPath(e.target.value)}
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
                      if (picked) setCustomLoadPath(picked);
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
                  onClick={() => void handleMigrationRun()}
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
          )}

          {tab === 'appearance' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <div className="text-xs font-semibold text-zinc-200">
                  主题强调色
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    {
                      id: 'game' as const,
                      label: '跟随游戏',
                      swatch: 'linear-gradient(135deg,#FDFC00,#22BBFF)',
                    },
                    {
                      id: 'endfield' as const,
                      label: '终末地黄',
                      swatch: '#FDFC00',
                    },
                    {
                      id: 'arknights' as const,
                      label: '罗德岛蓝',
                      swatch: '#22BBFF',
                    },
                  ].map((opt) => {
                    const active = settings.accentMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void updateSettings({ accentMode: opt.id })
                        }
                        className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition ${
                          active
                            ? 'border-white/35 bg-white/10'
                            : 'border-white/10 bg-white/[0.025] hover:border-white/20'
                        }`}
                      >
                        <span
                          className="h-4 w-10 rounded"
                          style={{ background: opt.swatch }}
                        />
                        <div className="text-xs font-semibold text-white">
                          {opt.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <SettingsGroup>
                {renderToggle(
                  '显示游戏数据面板',
                  settings.showGameData,
                  (v) => void updateSettings({ showGameData: v }),
                )}
                {renderToggle(
                  '启用自定义视频背景',
                  settings.enableVideoBackground,
                  (v) => void updateSettings({ enableVideoBackground: v }),
                )}
                {renderToggle(
                  '隐藏右侧快捷工具栏',
                  settings.hideToolSidebar,
                  (v) => void updateSettings({ hideToolSidebar: v }),
                )}
              </SettingsGroup>
            </div>
          )}

          {tab === 'logs' && (
            <div className="flex h-full flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="min-w-0 truncate text-xs text-zinc-400 font-mono-tech" title={settings.logsDir}>
                  {settings.logsDir}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => refreshLogs((revision) => revision + 1)}
                    className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>刷新</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(logsText)
                        .then(() => pushToast('success', '日志已复制到剪贴板。'))
                        .catch(showError);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>复制</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void rpc('settings.openDir', { kind: 'logs' }).catch(showError)
                    }
                    className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>打开目录</span>
                  </button>
                </div>
              </div>
              <pre className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/55 p-3 font-mono-tech text-[11px] leading-relaxed text-zinc-300 whitespace-pre-wrap break-all">
                {logsText || '暂无日志输出。'}
              </pre>
            </div>
          )}

          {tab === 'about' && (
            <div className="flex flex-col gap-4 text-xs leading-relaxed text-zinc-300">
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5">
                <div className="text-base font-bold text-white">
                  TalosLauncher v{settings.appVersion}
                </div>
                <span className="rounded bg-white/8 px-2 py-0.5 font-mono-tech text-[11px] text-zinc-300">
                  Apache-2.0
                </span>
              </div>

              <AppUpdatePanel />

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3">
                <div className="font-semibold text-white">致谢</div>
                <div className="flex flex-wrap gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      void rpc('app.openExternal', {
                        url: 'https://github.com/lTinchl/Xel-Launcher',
                      }).catch(showError)
                    }
                    className="flex items-center gap-1 text-sky-300 hover:underline"
                  >
                    <span>Xel-Launcher</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void rpc('app.openExternal', {
                        url: 'https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph',
                      }).catch(showError)
                    }
                    className="flex items-center gap-1 text-sky-300 hover:underline"
                  >
                    <span>Hi3Helper.Plugin.Hypergryph</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
