import { ToastStack as KitToastStack } from '@launcher-kit/ui';
import { useLauncherStore } from '../store/useLauncherStore';

export function ToastStack() {
  const toasts = useLauncherStore((s) => s.toasts);
  const dismissToast = useLauncherStore((s) => s.dismissToast);
  return <KitToastStack toasts={toasts} onDismiss={dismissToast} />;
}
