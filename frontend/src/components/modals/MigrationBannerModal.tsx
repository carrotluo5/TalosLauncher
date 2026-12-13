import { useState } from 'react';
import { ArrowDownToLine, CheckCircle2, FolderOpen, Sparkles } from 'lucide-react';
import { rpc } from '../../bridge/client';
import { useLauncherStore } from '../../store/useLauncherStore';
import { ModalShell } from './ModalShell';

export function MigrationBannerModal() {
  const migration = useLauncherStore((s) => s.migration);
  const dismissMigration = useLauncherStore((s) => s.dismissMigration);
  const importMigration = useLauncherStore((s) => s.importMigration);
  const openModal = useLauncherStore((s) => s.openModal);
  const pushToast = useLauncherStore((s) => s.pushToast);

  const [loadPath, setLoadPath] = useState(migration?.detectedLoadPath ?? '');
  const [importing, setImporting] = useState(false);

  if (!migration) return null;

  const showError = (error: unknown) => pushToast('error', error instanceof Error ? error.message : String(error));

  const handleBrowseLoad = async () => {
    const picked = await rpc<string | null>('dialog.pickFolder', {
      title: '选择原 XelLauncher 的 load 切服资源目录',
      initialDirectory: loadPath || undefined,
    });
    if (picked) setLoadPath(picked);
  };

  const handleImportAll = async () => {
    setImporting(true);
    try {
      const res = await importMigration({
        importConfig: migration.configExists,
        importAccounts: migration.accountBackupCount > 0,
        importPlaytime: migration.hasPlaytime,
        importCovers: migration.hasCovers,
        importPayloads: Boolean(loadPath),
        customLoadPath: loadPath,
      });
      const counts = `导入了 ${res.importedGames} 个游戏配置、${res.importedAccounts} 个账号、${res.importedPayloadChannels} 个切服资源。`;
      if (res.warnings?.length) {
        pushToast('warn', `${counts}有 ${res.warnings.length} 条提示。${res.warnings[0]}`);
      } else {
        pushToast('success', counts);
      }
      useLauncherStore.getState().closeModal();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalShell
      title="检测到本地 XelLauncher 数据"
      subtitle="TalosLauncher 使用独立配置目录，可一键无损导入旧版配置、账号备份与切服资源"
      widthClass="w-[620px]"
      onClose={() => void dismissMigration().catch(showError)}
      footer={
        <>
          <button
            type="button"
            onClick={() => void dismissMigration().catch(showError)}
            className="rounded-xl border border-white/12 px-4 py-2 text-xs text-zinc-300 transition hover:bg-white/10"
          >
            暂不导入
          </button>
          <button
            type="button"
            onClick={() => openModal('globalSettings', 'migration')}
            className="rounded-xl border border-white/15 bg-white/8 px-4 py-2 text-xs text-white transition hover:bg-white/15"
          >
            自定义导入项
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleImportAll()}
            className="flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold transition hover:brightness-110 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
          >
            <ArrowDownToLine className="h-4 w-4" />
            <span>{importing ? '正在迁移...' : '一键无损导入'}</span>
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-zinc-300 leading-relaxed">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Sparkles className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <span>不会修改或删除你原本的 XelLauncher 文件</span>
          </div>
          <p className="mt-1.5 text-zinc-400">
            所有内容仅以只读复制方式迁移到 TalosLauncher 独立目录（%LocalAppData%\TalosLauncher），两套启动器互不干扰。
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
            <div className="text-zinc-400">游戏与全局配置</div>
            <div className="mt-1 flex items-center gap-1.5 font-semibold text-white">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>
                {migration.configExists
                  ? `已配置 ${migration.configuredGamesCount} 个渠道（${migration.configuredInstalledGamesCount} 个已绑定目录）`
                  : '未发现旧配置'}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
            <div className="text-zinc-400">账号快照与时长</div>
            <div className="mt-1 flex items-center gap-1.5 font-semibold text-white">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>
                {migration.accountBackupCount} 份账号快照
                {migration.hasPlaytime ? ' · 含游玩时长' : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium text-zinc-200">
            切服资源目录 (load/)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={loadPath}
              onChange={(e) => setLoadPath(e.target.value)}
              placeholder="例如 D:\Software\GameTools\XelLauncher\load"
              className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/35 font-mono-tech"
            />
            <button
              type="button"
              onClick={() => void handleBrowseLoad().catch(showError)}
              className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs text-zinc-200 hover:bg-white/15"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>选择</span>
            </button>
          </div>
          {migration.detectedLoadChannels.length > 0 && (
            <div className="text-[11px] text-zinc-400">
              检测到渠道：{migration.detectedLoadChannels.join(', ')}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
