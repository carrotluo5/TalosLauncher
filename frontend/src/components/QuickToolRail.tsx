import { useState } from 'react';
import { CalendarCheck2, FolderOpen, Settings2, ShieldCheck, Wrench } from 'lucide-react';
import { isWebView2, rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';

export function QuickToolRail() {
  const settings = useLauncherStore((s) => s.settings);
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const skylandState = useLauncherStore((s) => s.skylandState);
  const skportState = useLauncherStore((s) => s.skportState);
  const startRepair = useLauncherStore((s) => s.startRepair);
  const openModal = useLauncherStore((s) => s.openModal);
  const openSignHub = useLauncherStore((s) => s.openSignHub);

  const [sklandImgErr, setSklandImgErr] = useState(false);
  const useNativeAssets = isWebView2();

  if (settings?.hideToolSidebar) return null;

  const game = games.find((g) => g.iconName === selectedIconName);
  if (!game) return null;

  const hasSignTokens =
    (skylandState?.tokenCount ?? 0) > 0 || (skportState?.tokenCount ?? 0) > 0;

  const itemBtnClass =
    'group relative flex h-10 w-10 items-center justify-center rounded-full text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.4)] transition hover:bg-white/24 hover:text-white';
  const tooltipClass =
    'pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-[10px] bg-[#1D1E24]/95 px-2.5 py-1 text-xs text-zinc-100 opacity-0 shadow-xl backdrop-blur-md transition-opacity group-hover:opacity-100';

  return (
    /* Unified Right Frosted Island: cooler neutral gray with higher grayness & soft frost */
    <aside
      data-testid="quick-tool-rail"
      className="absolute right-0 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-l-[18px] px-2 py-3"
      style={{
        backgroundColor: 'rgba(68, 70, 76, 0.22)',
        backdropFilter: 'blur(24px) saturate(68%) grayscale(52%) brightness(0.92)',
        boxShadow:
          '-4px 4px 20px rgba(0, 0, 0, 0.14), inset 1px 0 0 rgba(255, 255, 255, 0.16)',
      }}
    >
      {/* Top: Only Daily Sign entry point (Skyland / SKPORT) */}
      <button
        type="button"
        onClick={() => openSignHub('skyland')}
        title="森空岛 / SKPORT 每日签到"
        className={itemBtnClass}
      >
        {useNativeAssets && !sklandImgErr ? (
          <img
            src="https://icons.talos.local/Skland.png"
            alt="森空岛签到"
            onError={() => setSklandImgErr(true)}
            className="h-5 w-5 rounded-[4px] object-contain transition-transform group-hover:scale-110"
          />
        ) : (
          <CalendarCheck2
            className="h-5 w-5 transition-transform group-hover:scale-110"
            style={{ color: 'var(--accent)' }}
          />
        )}
        {hasSignTokens && (
          <span
            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]"
            title="已绑定签到凭据"
          />
        )}
        <span className={tooltipClass}>森空岛 / SKPORT 每日签到</span>
      </button>

      {game.tools.map((tool) => (
        <button
          key={tool.id}
          type="button"
          onClick={() => void rpc('app.openExternal', { url: tool.url })}
          title={tool.name}
          className={itemBtnClass}
        >
          {tool.iconUrl ? (
            <img
              src={tool.iconUrl}
              alt={tool.name}
              className="h-5 w-5 rounded-full object-contain transition-transform group-hover:scale-110"
            />
          ) : (
            <span className="text-xs font-bold text-white">
              {tool.name.slice(0, 1)}
            </span>
          )}
          <span className={tooltipClass}>{tool.name}</span>
        </button>
      ))}

      <div className="my-0.5 h-px w-5 bg-white/35" />

      {game.rootPath && (
        <button
          type="button"
          onClick={() =>
            void rpc('settings.openDir', { kind: 'custom', path: game.rootPath })
          }
          title="打开游戏目录"
          className={itemBtnClass}
        >
          <FolderOpen className="h-[18px] w-[18px]" />
          <span className={tooltipClass}>打开游戏目录</span>
        </button>
      )}

      {game.supportsGameManagement && game.rootPath && (
        <button
          type="button"
          onClick={() => void startRepair(game.iconName)}
          title="完整性校验与修复"
          className={itemBtnClass}
        >
          <ShieldCheck className="h-[18px] w-[18px]" />
          <span className={tooltipClass}>验证与修复</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => openModal('gameSettings')}
        title="游戏独立设置"
        className={itemBtnClass}
      >
        {game.rootPath ? (
          <Settings2 className="h-[18px] w-[18px]" />
        ) : (
          <Wrench className="h-[18px] w-[18px] text-amber-300" />
        )}
        <span className={tooltipClass}>游戏设置</span>
      </button>
    </aside>
  );
}
