import { useEffect, useLayoutEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Plus } from 'lucide-react';
import { isWebView2, rpc } from './bridge/client';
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
import { ManageToolsModal } from './components/modals/ManageToolsModal';
import { MigrationBannerModal } from './components/modals/MigrationBannerModal';
import { MissingPayloadModal } from './components/modals/MissingPayloadModal';
import { PayloadOnboardingModal } from './components/modals/PayloadOnboardingModal';
import { SignHubModal } from './components/modals/SignHubModal';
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

  // Trigger WPF OuterGlassDimmer fade synchronously with Framer Motion ModalShell enter/exit
  useLayoutEffect(() => {
    if (!isWebView2()) return;
    void rpc('window.setOverlayMode', { active: Boolean(modal) });
  }, [modal]);

  const nativeHost = isWebView2();

  const shellContent = (
    <>
      <GameSidebar />

      {/* Right Main Hero Stage Island (R_inner = 16px concentric match, borderless) */}
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[16px] shadow-[0_4px_20px_rgba(0,0,0,0.16)]">
        <HeroBackdrop variant="stage" />

        <TitleBar />

        {!booted ? (
          <div className="relative z-10 flex flex-1 items-center justify-center">
            <div className="hg-glass flex flex-col items-center gap-3 rounded-[14px] px-6 py-5 text-xs tracking-widest text-zinc-200">
              <div
                className="h-6 w-6 animate-spin rounded-full border-2 border-white/20"
                style={{ borderTopColor: 'var(--accent)' }}
              />
              <span>INITIALIZING TALOS LAUNCHER...</span>
            </div>
          </div>
        ) : bootError ? (
          <div className="relative z-10 flex flex-1 items-center justify-center p-8">
            <div className="max-w-lg rounded-[14px] bg-[#1D1E24]/95 p-6 text-sm text-red-200 shadow-2xl backdrop-blur-xl">
              <div className="font-bold text-red-300">启动器初始化失败</div>
              <p className="mt-2 font-mono-tech text-xs text-red-200/80">
                {bootError}
              </p>
            </div>
          </div>
        ) : games.length === 0 ? (
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <h2 className="hg-text-shadow text-2xl font-bold text-white">尚未添加游戏渠道</h2>
            <p className="hg-text-shadow max-w-md text-xs text-zinc-200">
              你可以从左侧栏或下方按钮添加明日方舟 / 终末地各渠道，或从顶部「导入 Xel 数据」迁移原有配置。
            </p>
            <button
              type="button"
              onClick={() => openModal('addGame')}
              className="flex items-center gap-2 rounded-full px-6 py-3 text-sm font-bold shadow-xl transition hover:brightness-105"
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
          <>
            <QuickToolRail />

            <div className="pointer-events-none absolute inset-x-5 bottom-5 z-20 flex items-end justify-between">
              <div className="pointer-events-auto">
                <NoticePanel />
              </div>
              <div className="pointer-events-auto">
                <LaunchCommandBar />
              </div>
            </div>
          </>
        )}
      </main>
    </>
  );

  const overlays = (
    <>
      <ToastStack />

      <AnimatePresence>
        {modal === 'addGame' && <AddGameModal key="addGame" />}
        {modal === 'manageTools' && <ManageToolsModal key="manageTools" />}
        {modal === 'accounts' && <AccountManagerModal key="accounts" />}
        {modal === 'gameSettings' && <GameSettingsModal key="gameSettings" />}
        {modal === 'globalSettings' && (
          <GlobalSettingsModal key="globalSettings" />
        )}
        {modal === 'migrationPrompt' && (
          <MigrationBannerModal key="migrationPrompt" />
        )}
        {modal === 'payloadOnboarding' && (
          <PayloadOnboardingModal key="payloadOnboarding" />
        )}
        {modal === 'missingPayload' && (
          <MissingPayloadModal key="missingPayload" />
        )}
        {modal === 'signHub' && <SignHubModal key="signHub" />}
      </AnimatePresence>
    </>
  );

  if (nativeHost) {
    /* Outer shadow & colorless glass bezel (+ synchronized OuterGlassDimmer) are rendered natively by WPF */
    return (
      <div className="relative flex h-screen w-screen gap-[10px] overflow-hidden p-[12px] text-zinc-100">
        {shellContent}
        {overlays}
      </div>
    );
  }

  return (
    /* Browser preview: outer 12px shadow margin + bright desktop wallpaper proxy + colorless clear glass */
    <div className="relative h-screen w-screen overflow-hidden p-3 text-zinc-100">
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 20% 20%, rgba(162, 186, 224, 0.72), transparent 55%), radial-gradient(circle at 82% 76%, rgba(196, 178, 222, 0.7), transparent 55%), linear-gradient(135deg, #c7d4e6 0%, #dcd4e4 52%, #e6dfd5 100%)',
        }}
      />

      <div
        data-testid="outer-glass-shell"
        className="relative z-10 flex h-full w-full gap-[10px] overflow-hidden rounded-[28px] p-[12px]"
        style={{
          backgroundColor: 'rgba(210, 214, 220, 0.38)',
          backdropFilter: 'blur(22px) saturate(140%)',
          boxShadow:
            '0 10px 30px rgba(0, 0, 0, 0.16), inset 0 0 0 1px rgba(230, 234, 240, 0.56)',
        }}
      >
        {shellContent}
        {overlays}
      </div>
    </div>
  );
}
