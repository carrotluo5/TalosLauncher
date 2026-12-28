import { rpc } from '../../../bridge/client';
import { LogsViewer } from './SettingsControls';

export function LogsTab({
  logsDir,
  logsText,
  onRefresh,
  onCopied,
  showError,
}: {
  logsDir: string;
  logsText: string;
  onRefresh: () => void;
  onCopied: () => void;
  showError: (err: unknown) => void;
}) {
  return (
    <LogsViewer
      logsDir={logsDir}
      logsText={logsText}
      onRefresh={onRefresh}
      onCopy={() => {
        void navigator.clipboard.writeText(logsText)
          .then(onCopied)
          .catch(showError);
      }}
      onOpenDir={() => void rpc('settings.openDir', { kind: 'logs' }).catch(showError)}
    />
  );
}
