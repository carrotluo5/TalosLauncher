import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Database,
  Info,
  Palette,
  ScrollText,
  Settings,
} from 'lucide-react';
import { rpc } from '../../bridge/client';
import type { ImportLegacyOptions } from '../../bridge/types';
import { createPayloadTabRefresh, migrationLoadPath, readSettingsTab } from '../../store/settingsTabs';
import {
  hasAutomaticPayloadUpdate,
  useLauncherStore,
  type GlobalSettingsTab,
} from '../../store/useLauncherStore';
import { summarizePayloadUpdate } from '../../utils/payloadUpdates';
import { ModalShell } from './ModalShell';
import { AboutTab } from './globalSettings/AboutTab';
import { AppearanceTab } from './globalSettings/AppearanceTab';
import { GeneralTab } from './globalSettings/GeneralTab';
import { LogsTab } from './globalSettings/LogsTab';
import { MigrationTab } from './globalSettings/MigrationTab';
import { PayloadsTab } from './globalSettings/PayloadsTab';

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

  const handleMigrationRun = async (options: ImportLegacyOptions) => {
    setMigBusy(true);
    try {
      const res = await importMigration(options);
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
            <GeneralTab
              settings={settings}
              windowState={windowState}
              updateSettings={updateSettings}
              showError={showError}
            />
          )}
          {tab === 'payloads' && (
            <PayloadsTab
              payloads={payloads}
              payloadProgress={payloadProgress}
              payloadUpdating={payloadUpdating}
              importing={importing}
              automatic={automatic}
              payloadBusy={payloadBusy}
              failedTargets={failedTargets}
              onImportFolder={handleImportPayloadsFolder}
              onUpdateTargets={handleUpdateAllPayloads}
              onCancel={cancelPayloads}
              onSetAutoUpdate={setPayloadAutoUpdate}
              showError={showError}
            />
          )}
          {tab === 'migration' && (
            <MigrationTab
              migration={migration}
              migLoadPath={migLoadPath}
              onChangeLoadPath={setCustomLoadPath}
              migBusy={migBusy}
              payloadBusy={payloadBusy}
              onRunMigration={handleMigrationRun}
              showError={showError}
            />
          )}
          {tab === 'appearance' && (
            <AppearanceTab
              settings={settings}
              updateSettings={updateSettings}
            />
          )}
          {tab === 'logs' && (
            <LogsTab
              logsDir={settings.logsDir}
              logsText={logsText}
              onRefresh={() => refreshLogs((revision) => revision + 1)}
              onCopied={() => pushToast('success', '日志已复制到剪贴板。')}
              showError={showError}
            />
          )}
          {tab === 'about' && (
            <AboutTab
              settings={settings}
              updateSettings={updateSettings}
              showError={showError}
            />
          )}
        </div>
      </div>
    </ModalShell>
  );
}
