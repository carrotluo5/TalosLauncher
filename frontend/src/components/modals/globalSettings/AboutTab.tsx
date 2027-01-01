import { ExternalLink, FolderOpen } from 'lucide-react';
import { rpc } from '../../../bridge/client';
import type { AppSettingsDto } from '../../../bridge/types';
import { AppUpdatePanel } from '../../AppUpdatePanel';
import { TalosPlanetIcon } from '../../TalosPlanetIcon';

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
    <div className="flex flex-col gap-3.5 text-xs leading-relaxed text-zinc-300">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <TalosPlanetIcon className="h-11 w-11 shrink-0 text-white" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-white">TalosLauncher</span>
              <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono-tech text-[11px] text-zinc-200">
                v{settings.appVersion}
              </span>
              <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono-tech text-[11px] text-zinc-300">
                Apache-2.0
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-zinc-400">
              《明日方舟》与《明日方舟：终末地》多区服启动器
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void rpc('app.openExternal', {
                url: 'https://github.com/carrotluo5/TalosLauncher',
              }).catch(showError)
            }
            className="flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>GitHub</span>
          </button>
          <button
            type="button"
            onClick={() => void rpc('settings.openDir', { kind: 'config' }).catch(showError)}
            className="flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>配置目录</span>
          </button>
        </div>
      </div>

      <AppUpdatePanel
        updateMirror={settings.updateMirror}
        updateMirrors={settings.updateMirrors}
        onChangeMirror={(mirrorId) => void updateSettings({ updateMirror: mirrorId })}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-4 py-3">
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
          <button
            type="button"
            onClick={() =>
              void rpc('app.openExternal', {
                url: 'https://github.com/carrotluo5/LauncherKit',
              }).catch(showError)
            }
            className="flex items-center gap-1 text-sky-300 hover:underline"
          >
            <span>LauncherKit</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
