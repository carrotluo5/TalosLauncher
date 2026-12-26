import { ExternalLink } from 'lucide-react';
import { rpc } from '../../../bridge/client';
import type { AppSettingsDto } from '../../../bridge/types';
import { AppUpdatePanel } from '../../AppUpdatePanel';

export function AboutTab({
  settings,
  updateSettings,
  showError,
}: {
  settings: AppSettingsDto;
  updateSettings: (patch: Partial<AppSettingsDto>) => Promise<void>;
  showError: (err: unknown) => void;
}) {
  return (
    <div className="flex flex-col gap-4 text-xs leading-relaxed text-zinc-300">
      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5">
        <div className="text-base font-bold text-white">
          TalosLauncher v{settings.appVersion}
        </div>
        <span className="rounded bg-white/8 px-2 py-0.5 font-mono-tech text-[11px] text-zinc-300">
          Apache-2.0
        </span>
      </div>

      <AppUpdatePanel
        updateMirror={settings.updateMirror}
        updateMirrors={settings.updateMirrors}
        onChangeMirror={(mirrorId) => void updateSettings({ updateMirror: mirrorId })}
      />

      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3">
        <div className="font-semibold text-white">致谢</div>
        <div className="flex flex-wrap gap-4">
          <button
            type="button"
            onClick={() =>
              void rpc('app.openExternal', {
                url: 'https://github.com/lTinchl/Xel-Launcher',
              }).catch(showError)
            }
            className="flex items-center gap-1 text-sky-300 hover:underline"
          >
            <span>Xel-Launcher</span>
            <ExternalLink className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() =>
              void rpc('app.openExternal', {
                url: 'https://github.com/misaka10843/Hi3Helper.Plugin.Hypergryph',
              }).catch(showError)
            }
            className="flex items-center gap-1 text-sky-300 hover:underline"
          >
            <span>Hi3Helper.Plugin.Hypergryph</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
