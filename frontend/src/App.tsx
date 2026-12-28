import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import { scheduleStartupUpdateCheck } from '@launcher-kit/ui';
import { Plus } from 'lucide-react';
import { isWebView2, rpc } from './bridge/client';
import type { AppUpdateInfo } from './bridge/types';
import { GameSidebar } from './components/GameSidebar';
import { HeroBackdrop } from './components/HeroBackdrop';
import { LaunchCommandBar } from './components/LaunchCommandBar';
import { NoticePanel } from './components/NoticePanel';
import { QuickToolRail } from './components/QuickToolRail';
import { StageFrost } from './components/StageFrost';
import { TitleBar } from './components/TitleBar';
import { ToastStack } from './components/ToastStack';
import { ModalHost } from './components/modals/ModalHost';
import { useLauncherStore } from './store/useLauncherStore';
import { useLowResourceMode } from './utils/useLowResourceMode';

const LauncherSurface = memo(function LauncherSurface({ lowResource }: { lowResource: boolean }) {
  const booted = useLauncherStore((s) => s.booted);
  const bootError = useLauncherStore((s) => s.bootError);
  const games = useLauncherStore((s) => s.games);
  const openModal = useLauncherStore((s) => s.openModal);
  const bootstrap = useLauncherStore((s) => s.bootstrap);

  return (
    <>
      <div className="launcher-island launcher-sidebar-island shrink-0">
        <GameSidebar />
      </div>

      {/* Right Main Hero Stage Island (R_inner = 16px concentric match, borderless) */}
      <div className="launcher-island min-w-0 flex-1 bg-[#1C1D22]">
        <main className="relative flex h-full flex-col overflow-hidden">
          <HeroBackdrop lowResource={lowResource} />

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
              <div className="max-w-lg rounded-[14px] bg-[#1D1E24] p-6 text-sm text-red-200 shadow-2xl">
                <div className="font-bold text-red-300">启动器初始化失败</div>
                <p className="mt-2 font-mono-tech text-xs text-red-200/80">
                  {bootError}
                </p>
                <button
                  type="button"
                  onClick={() => void bootstrap()}
                  className="mt-4 rounded-lg bg-white/10 px-4 py-2 text-xs text-white hover:bg-white/20"
                >
                  重试初始化
                </button>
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
                  <NoticePanel lowResource={lowResource} />
                </div>
                <div className="pointer-events-auto">
                  <LaunchCommandBar />
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </>
  );
});

export default function App() {
  const ready = useLauncherStore((s) => s.booted && !s.bootError);
  const active = useLauncherStore((s) => Boolean(s.modal));
  const bootstrap = useLauncherStore((s) => s.bootstrap);
  const setAvailableUpdate = useLauncherStore((s) => s.setAvailableUpdate);
  const pushToast = useLauncherStore((s) => s.pushToast);
  const lowResource = useLowResourceMode();
  const nativeHost = isWebView2();
  const checkedUpdateRef = useRef(false);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    return scheduleStartupUpdateCheck({
      enabled: ready && nativeHost && !checkedUpdateRef.current,
      delayMs: 1500,
      check: async () => {
        checkedUpdateRef.current = true;
        const info = await rpc<AppUpdateInfo>('app.checkUpdate');
        return { ...info, sourceName: info.sourceName ?? undefined };
      },
      onAvailable: (info) => {
        setAvailableUpdate(info);
        pushToast('info', `发现新版本 v${info.latestVersion}，可在设置中更新`);
      },
    });
  }, [ready, nativeHost, setAvailableUpdate, pushToast]);

  // Match the lifetime of the shared backdrop, including modal-to-modal navigation.
  useLayoutEffect(() => {
    if (nativeHost) void rpc('window.setOverlayMode', { active }).catch(() => {});
  }, [active, nativeHost]);

  const content = (
    <>
      <div className="launcher-surface contents" inert={active} data-low-resource={lowResource}>
        <StageFrost>
          <LauncherSurface lowResource={lowResource} />
        </StageFrost>
      </div>
      <ModalHost warm={ready && !lowResource} />
      <ToastStack />
    </>
  );

  if (nativeHost) {
    /* Outer shadow & colorless glass bezel (+ synchronized OuterGlassDimmer) are rendered natively by WPF */
    return (
      <div className="relative flex h-screen w-screen gap-[10px] overflow-hidden p-[12px] text-zinc-100">
        {content}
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
          boxShadow:
            '0 10px 30px rgba(0, 0, 0, 0.16), inset 0 0 0 1px rgba(230, 234, 240, 0.56)',
        }}
      >
        {content}
      </div>
    </div>
  );
}
