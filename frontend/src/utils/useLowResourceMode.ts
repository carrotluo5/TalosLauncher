import { useSyncExternalStore } from 'react';
import { useLauncherStore } from '../store/useLauncherStore';

function watchFocus(onChange: () => void) {
  window.addEventListener('focus', onChange);
  window.addEventListener('blur', onChange);
  document.addEventListener('visibilitychange', onChange);
  return () => {
    window.removeEventListener('focus', onChange);
    window.removeEventListener('blur', onChange);
    document.removeEventListener('visibilitychange', onChange);
  };
}

const isBackground = () => document.hidden || !document.hasFocus();
const noop = () => () => {};
const inactive = () => false;

export function useLowResourceMode() {
  const enabled = useLauncherStore((s) => s.settings?.lowResourceMode === true &&
    s.games.some((game) => s.statuses[game.iconName]?.isRunning));
  return useSyncExternalStore(enabled ? watchFocus : noop, enabled ? isBackground : inactive, inactive);
}
