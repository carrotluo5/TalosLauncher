import { useLowResourceMode as useKitLowResourceMode } from '@launcher-kit/ui';
import { useLauncherStore } from '../store/useLauncherStore';

export function useLowResourceMode(): boolean {
  const enabled = useLauncherStore((s) => s.settings?.lowResourceMode === true);
  const gameRunning = useLauncherStore((s) =>
    s.games.some((game) => s.statuses[game.iconName]?.isRunning),
  );
  return useKitLowResourceMode({ enabled, gameRunning });
}
