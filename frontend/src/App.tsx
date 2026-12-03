import { useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Plus } from 'lucide-react';
import { GameInfoHud } from './components/GameInfoHud';
import { GameSidebar } from './components/GameSidebar';
import { HeroBackdrop } from './components/HeroBackdrop';
import { LaunchCommandBar } from './components/LaunchCommandBar';
import { NoticePanel } from './components/NoticePanel';
import { QuickToolRail } from './components/QuickToolRail';
import { TitleBar } from './components/TitleBar';
import { ToastStack } from './components/ToastStack';
import { AccountManagerModal } from './components/modals/AccountManagerModal';
import { AddGameModal } from './components/modals/AddGameModal';
import { GameSettingsModal } from './components/modals/GameSettingsModal';
import { GlobalSettingsModal } from './components/modals/GlobalSettingsModal';
import { MigrationBannerModal } from './components/modals/MigrationBannerModal';
import { useLauncherStore } from './store/useLauncherStore';

export default function App() {
  const booted = useLauncherStore((s) => s.booted);
  const bootError = useLauncherStore((s) => s.bootError);
  const games = useLauncherStore((s) => s.games);
  const modal = useLauncherStore((s) => s.modal);
  const openModal = useLauncherStore((s) => s.openModal);
  const bootstrap = useLauncherStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#0A0C10] text-zinc-100">
      <TitleBar />

      <div className="relative flex min-h-0 flex-1">
        <GameSidebar />

        {/* Main Hero Stage */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <HeroBackdrop />

          {!booted ? (
            <div className="relative z-10 flex flex-1 items-center justify-center">
              <div className="flex flex-col items-center gap-3 text-xs tracking-widest text-zinc-400">
                <div
                  className="h-6 w-6 animate-spin rounded-full border-2 border-white/15"
                  style={{ borderTopColor: 'var(--accent)' }}
                />
                <span>INITIALIZING TALOS LAUNCHER...</span>
              </div>
            </div>
          ) : bootError ? (
            <div className="relative z-10 flex flex-1 items-center justify-center p-8">
              <div className="max-w-lg rounded-2xl border border-red-500/40 bg-[#120D12]/90 p-6 text-sm text-red-200 shadow-2xl">
                <div className="font-bold text-red-300">启动器初始化失败</div>
                <p className="mt-2 font-mono-tech text-xs text-red-200/80">
                  {bootError}
                </p>
              </div>
            </div>
          ) : games.length === 0 ? (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
              <h2 className="text-xl font-bold text-white">尚未添加游戏渠道</h2>
              <p className="max-w-md text-xs text-zinc-400">
                你可以从左侧栏或下方按钮添加明日方舟 / 终末地各渠道，或从顶部「导入 Xel 数据」迁移原有配置。
              </p>
              <button
                type="button"
                onClick={() => openModal('addGame')}
                className="chamfer-btn flex items-center gap-2 px-6 py-3 text-sm font-bold"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="h-4 w-4" />
                <span>添加游戏渠道</span>
              </button>
            </div>
          ) : (
            <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-between p-6">
              {/* Top Row: Left Game HUD + Right Floating Tool Rail */}
              <div className="flex items-start justify-between gap-4">
                <GameInfoHud />
                <QuickToolRail />
              </div>

              {/* Bottom Row: Left Notice Carousel + Right Primary Launch Bar */}
              <div className="mt-auto flex items-end justify-between gap-6 pt-4">
                <div className="min-w-0">
                  <NoticePanel />
                </div>
                <div className="shrink-0">
                  <LaunchCommandBar />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      <ToastStack />

      <AnimatePresence>
        {modal === 'addGame' && <AddGameModal key="addGame" />}
        {modal === 'accounts' && <AccountManagerModal key="accounts" />}
        {modal === 'gameSettings' && <GameSettingsModal key="gameSettings" />}
        {modal === 'globalSettings' && (
          <GlobalSettingsModal key="globalSettings" />
        )}
        {modal === 'migrationPrompt' && (
          <MigrationBannerModal key="migrationPrompt" />
        )}
      </AnimatePresence>
    </div>
  );
}
