import { FolderOpen, Settings2, ShieldCheck, Wrench } from 'lucide-react';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';

export function QuickToolRail() {
  const settings = useLauncherStore((s) => s.settings);
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const startRepair = useLauncherStore((s) => s.startRepair);
  const openModal = useLauncherStore((s) => s.openModal);

  if (settings?.hideToolSidebar) return null;

  const game = games.find((g) => g.iconName === selectedIconName);
  if (!game) return null;

  return (
    <div className="relative z-20 flex flex-col items-center gap-2 rounded-2xl border border-white/12 bg-[#0B0E15]/76 p-2 shadow-2xl backdrop-blur-md">
      {game.tools.map((tool) => (
        <button
          key={tool.id}
          type="button"
          onClick={() => void rpc('app.openExternal', { url: tool.url })}
          title={tool.name}
          className="group relative flex h-10 w-10 items-center justify-center rounded-xl border border-transparent bg-white/[0.04] transition hover:border-white/20 hover:bg-white/12"
        >
          {tool.iconUrl ? (
            <img
              src={tool.iconUrl}
              alt={tool.name}
              className="h-6 w-6 rounded-md object-contain transition-transform group-hover:scale-110"
            />
          ) : (
            <span className="text-xs font-bold text-zinc-200">
              {tool.name.slice(0, 1)}
            </span>
          )}
          <span className="pointer-events-none absolute right-full mr-2.5 whitespace-nowrap rounded border border-white/15 bg-[#0E121B]/95 px-2.5 py-1 text-xs text-zinc-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
            {tool.name}
          </span>
        </button>
      ))}

      <div className="my-0.5 h-px w-6 bg-white/12" />

      {game.rootPath && (
        <button
          type="button"
          onClick={() =>
            void rpc('settings.openDir', { kind: 'custom', path: game.rootPath })
          }
          title="打开游戏目录"
          className="group relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-300 transition hover:bg-white/12 hover:text-white"
        >
          <FolderOpen className="h-4.5 w-4.5" />
          <span className="pointer-events-none absolute right-full mr-2.5 whitespace-nowrap rounded border border-white/15 bg-[#0E121B]/95 px-2.5 py-1 text-xs text-zinc-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
            打开游戏目录
          </span>
        </button>
      )}

      {game.supportsGameManagement && game.rootPath && (
        <button
          type="button"
          onClick={() => void startRepair(game.iconName)}
          title="完整性校验与修复"
          className="group relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-300 transition hover:bg-white/12 hover:text-white"
        >
          <ShieldCheck className="h-4.5 w-4.5" />
          <span className="pointer-events-none absolute right-full mr-2.5 whitespace-nowrap rounded border border-white/15 bg-[#0E121B]/95 px-2.5 py-1 text-xs text-zinc-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
            验证与修复
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => openModal('gameSettings')}
        title="游戏独立设置"
        className="group relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-300 transition hover:bg-white/12 hover:text-white"
      >
        {game.rootPath ? (
          <Settings2 className="h-4.5 w-4.5" />
        ) : (
          <Wrench className="h-4.5 w-4.5 text-amber-300" />
        )}
        <span className="pointer-events-none absolute right-full mr-2.5 whitespace-nowrap rounded border border-white/15 bg-[#0E121B]/95 px-2.5 py-1 text-xs text-zinc-100 opacity-0 shadow-xl transition-opacity group-hover:opacity-100">
          游戏设置
        </span>
      </button>
    </div>
  );
}
