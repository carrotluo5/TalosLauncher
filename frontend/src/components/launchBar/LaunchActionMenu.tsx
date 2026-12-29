import { FrostLayer } from '@launcher-kit/ui';
import {
  BarChart3,
  Database,
  FolderOpen,
  Menu,
  Settings2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { rpc } from '../../bridge/client';
import type { GameItemDto } from '../../bridge/types';

interface LaunchActionMenuProps {
  game: GameItemDto;
  menuOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onOpenGameSettings: () => void;
  onOpenPlaytime: () => void;
  onOpenPayloads: () => void;
  onStartRepair: (iconName: string) => void;
  onClearCache: (iconName: string) => void;
}

export function LaunchActionMenu({
  game,
  menuOpen,
  onToggleOpen,
  onClose,
  onOpenGameSettings,
  onOpenPlaytime,
  onOpenPayloads,
  onStartRepair,
  onClearCache,
}: LaunchActionMenuProps) {
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={onToggleOpen}
        title="更多操作"
        className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-[#1C1C14]/80 text-white transition hover:bg-[#1C1C14]/92 active:scale-95"
      >
        <Menu className="h-5 w-5" />
      </button>

      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={onClose}
          />
          <div className="absolute bottom-full right-0 z-40 mb-3 w-52 rounded-[14px] hg-popover p-1.5">
            <FrostLayer />
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGameSettings();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
            >
              <Settings2 className="h-4 w-4 text-zinc-400" />
              <span>游戏设置与目录</span>
            </button>

            <button
              type="button"
              data-testid="playtime-menu"
              onClick={() => {
                onClose();
                onOpenPlaytime();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
            >
              <BarChart3 className="h-4 w-4 text-zinc-400" />
              <span>游戏时长统计</span>
            </button>

            {game.supportsGameManagement && game.rootPath && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartRepair(game.iconName);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
              >
                <ShieldCheck className="h-4 w-4 text-zinc-400" />
                <span>验证并修复完整性</span>
              </button>
            )}

            {game.rootPath && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void rpc('settings.openDir', {
                    kind: 'custom',
                    path: game.rootPath,
                  });
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
              >
                <FolderOpen className="h-4 w-4 text-zinc-400" />
                <span>打开游戏目录</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPayloads();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
            >
              <Database className="h-4 w-4 text-zinc-400" />
              <span>切服资源管理 (load/)</span>
            </button>

            {game.supportsGameManagement && game.rootPath && (
              <>
                <div className="my-1 h-px bg-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onClearCache(game.iconName);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-amber-300 transition hover:bg-amber-500/15"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>清理下载缓存</span>
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
