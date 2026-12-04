import { useEffect, useState } from 'react';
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
import {
  useLauncherStore,
  type GlobalSettingsTab,
} from '../../store/useLauncherStore';
import { formatBytes } from '../../utils/format';
import { AppUpdatePanel } from '../AppUpdatePanel';
import { ModalShell } from './ModalShell';

const TABS: { id: GlobalSettingsTab; label: string; icon: typeof Settings }[] = [
  { id: 'general', label: '常规设置', icon: Settings },
  { id: 'payloads', label: '切服资源 (load/)', icon: Database },
  { id: 'migration', label: 'Xel 数据迁移', icon: ArrowDownToLine },
  { id: 'appearance', label: '视觉与外观', icon: Palette },
  { id: 'logs', label: '运行日志', icon: ScrollText },
  { id: 'about', label: '关于项目', icon: Info },
];

export function GlobalSettingsModal() {
  const settings = useLauncherStore((s) => s.settings);
  const windowState = useLauncherStore((s) => s.windowState);
  const tab = useLauncherStore((s) => s.globalSettingsTab);
  const openModal = useLauncherStore((s) => s.openModal);
  const closeModal = useLauncherStore((s) => s.closeModal);
  const updateSettings = useLauncherStore((s) => s.updateSettings);

  const payloads = useLauncherStore((s) => s.payloads);
  const payloadProgress = useLauncherStore((s) => s.payloadProgress);
  const loadPayloads = useLauncherStore((s) => s.loadPayloads);
  const setPayloadAutoUpdate = useLauncherStore((s) => s.setPayloadAutoUpdate);
  const updatePayloads = useLauncherStore((s) => s.updatePayloads);
  const cancelPayloads = useLauncherStore((s) => s.cancelPayloads);
  const importPayloadsFromDir = useLauncherStore((s) => s.importPayloadsFromDir);

  const migration = useLauncherStore((s) => s.migration);
  const importMigration = useLauncherStore((s) => s.importMigration);
  const pushToast = useLauncherStore((s) => s.pushToast);

  const [payloadUpdating, setPayloadUpdating] = useState(false);
  const [logsText, setLogsText] = useState('');
  const [migConfig, setMigConfig] = useState(true);
  const [migAccounts, setMigAccounts] = useState(true);
  const [migPlaytime, setMigPlaytime] = useState(true);
  const [migCovers, setMigCovers] = useState(true);
  const [migPayloads, setMigPayloads] = useState(true);
  const [migLoadPath, setMigLoadPath] = useState(
    migration?.detectedLoadPath ?? '',
  );
  const [migBusy, setMigBusy] = useState(false);

  useEffect(() => {
    if (tab === 'logs') {
      void rpc<string>('logs.get', { maxLines: 500 }).then(setLogsText);
    } else if (tab === 'payloads') {
      void loadPayloads();
    } else if (tab === 'migration') {
      void rpc<typeof migration>('migration.detect').then((det) => {
        if (det) {
          useLauncherStore.setState({ migration: det });
          if (!migLoadPath && det.detectedLoadPath) {
            setMigLoadPath(det.detectedLoadPath);
          }
        }
      });
    }
  }, [tab]);

  if (!settings) return null;

  const handleUpdateAllPayloads = async (targets: string[]) => {
    setPayloadUpdating(true);
    try {
      await updatePayloads(targets, false);
      pushToast('success', '切服资源检查更新完成。');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setPayloadUpdating(false);
    }
  };

  const handleImportPayloadsFolder = async () => {
    const dir = await rpc<string | null>('dialog.pickFolder', {
      title: '选择包含 ArkOfficial / EndOfficial / EndSteam 等的 load 目录',
      initialDirectory: migLoadPath || undefined,
    });
    if (!dir) return;
    await importPayloadsFromDir(dir);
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
      pushToast(
        'success',
        `迁移成功：${res.importedGames} 个游戏、${res.importedAccounts} 个账号、${res.importedPayloadChannels} 个切服目录。`,
      );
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
    hint?: string,
  ) => (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/8 bg-white/[0.025] px-4 py-3 transition hover:border-white/15">
      <div className="min-w-0">
        <div className="text-sm font-medium text-white">{title}</div>
        {hint && <div className="mt-0.5 text-xs text-zinc-400">{hint}</div>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 shrink-0 accent-[var(--accent)]"
      />
    </label>
  );

  return (
    <ModalShell
      title="设置"
      widthClass="w-[860px]"
      onClose={closeModal}
    >
      <div className="flex min-h-[420px] flex-col gap-5 sm:flex-row">
        {/* Left Tab Rail */}
        <nav className="flex shrink-0 flex-row gap-1 overflow-x-auto sm:w-44 sm:flex-col sm:border-r sm:border-white/10 sm:pr-4">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = t.id === tab;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => openModal('globalSettings', t.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${
                  active
                    ? 'bg-white/12 text-white font-semibold'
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
        <div className="min-w-0 flex-1">
          {tab === 'general' && (
            <div className="flex flex-col gap-3">
              {renderToggle(
                '共用目录启用硬链接运行时',
                settings.useHardLink,
                (v) => void updateSettings({ useHardLink: v }),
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
              {renderToggle(
                '启动时请求管理员权限 (UAC)',
                settings.requireAdminOnStartup,
                (v) => void updateSettings({ requireAdminOnStartup: v }),
                '重启生效',
              )}
              {renderToggle(
                '归档官方封面与公告横幅',
                settings.archiveLauncherImages,
                (v) => void updateSettings({ archiveLauncherImages: v }),
              )}

              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void rpc('settings.openDir', { kind: 'config' })}
                  className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>配置目录</span>
                </button>
                <button
                  type="button"
                  onClick={() => void rpc('settings.openDir', { kind: 'payloads' })}
                  className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>切服资源目录</span>
                </button>
                {!windowState.isElevated && (
                  <button
                    type="button"
                    onClick={() => void rpc('window.relaunchAsAdmin')}
                    className="flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/12 px-3 py-2 text-xs text-amber-200 hover:bg-amber-400/22"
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
                    onClick={() => void handleImportPayloadsFolder()}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/15"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>从本地目录导入</span>
                  </button>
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
                      onClick={() =>
                        void handleUpdateAllPayloads(
                          payloads
                            .filter((p) => p.supportsOnlineUpdate)
                            .map((p) => p.iconName),
                        )
                      }
                      className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition hover:brightness-110"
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

              <div className="flex flex-col gap-2">
                {payloads.map((p) => {
                  const prog = payloadProgress[p.iconName];
                  const active = prog && !prog.done;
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
                            onChange={(e) =>
                              void setPayloadAutoUpdate(
                                p.iconName,
                                e.target.checked,
                              )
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
                          <div className="mt-0.5 text-[11px] text-zinc-400 font-mono-tech">
                            {active
                              ? `${prog.stage} ${prog.currentFile}`
                              : p.directoryExists
                                ? `v${p.version || '?'} · ${p.fileCount} 文件 · ${formatBytes(p.totalBytes)}`
                                : '未拉取'}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                            p.isCurrentVersion
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : p.directoryExists
                                ? 'bg-sky-500/15 text-sky-300'
                                : 'bg-zinc-700/40 text-zinc-400'
                          }`}
                        >
                          {p.isCurrentVersion
                            ? '已是最新'
                            : p.directoryExists
                              ? '已就绪'
                              : '未拉取'}
                        </span>
                        {p.supportsOnlineUpdate && (
                          <button
                            type="button"
                            disabled={payloadUpdating}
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

              <div className="flex flex-col gap-2">
                {renderToggle(
                  '游戏配置 (config.json)',
                  migConfig,
                  setMigConfig,
                  migration?.configExists
                    ? `检测到 ${migration.configuredGamesCount} 项`
                    : '未检测到',
                )}
                {renderToggle(
                  '账号快照与游玩时长',
                  migAccounts && migPlaytime,
                  (v) => {
                    setMigAccounts(v);
                    setMigPlaytime(v);
                  },
                  `${migration?.accountBackupCount ?? 0} 份快照`,
                )}
                {renderToggle(
                  '封面与公告缓存',
                  migCovers,
                  setMigCovers,
                  migration?.hasCovers ? '已检测' : '无',
                )}
                {renderToggle(
                  '切服资源目录 (load/)',
                  migPayloads,
                  setMigPayloads,
                )}
              </div>

              {migPayloads && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={migLoadPath}
                    onChange={(e) => setMigLoadPath(e.target.value)}
                    placeholder="原 XelLauncher 的 load 目录路径..."
                    className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white font-mono-tech outline-none focus:border-white/35"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const picked = await rpc<string | null>('dialog.pickFolder', {
                        title: '选择原 XelLauncher load 目录',
                        initialDirectory: migLoadPath || undefined,
                      });
                      if (picked) setMigLoadPath(picked);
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
                  disabled={migBusy}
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
            </div>
          )}

          {tab === 'logs' && (
            <div className="flex h-[380px] flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-400 font-mono-tech">
                  {settings.logsDir}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void rpc<string>('logs.get', { maxLines: 500 }).then(
                        setLogsText,
                      )
                    }
                    className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>刷新</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(logsText);
                      pushToast('success', '日志已复制到剪贴板。');
                    }}
                    className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>复制</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void rpc('settings.openDir', { kind: 'logs' })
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
                      })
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
                      })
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
