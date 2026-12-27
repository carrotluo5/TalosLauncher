import { FolderOpen, ShieldAlert } from 'lucide-react';
import { rpc } from '../../../bridge/client';
import type { AppSettingsDto, WindowStateDto } from '../../../bridge/types';
import { SettingsGroup, SettingsToggle } from './SettingsControls';

export function GeneralTab({
  settings,
  windowState,
  updateSettings,
  showError,
}: {
  settings: AppSettingsDto;
  windowState: WindowStateDto;
  updateSettings: (patch: Partial<AppSettingsDto>) => Promise<void>;
  showError: (err: unknown) => void;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      <SettingsGroup title="游戏运行">
        <SettingsToggle
          title="共用目录启用硬链接运行时"
          checked={settings.useHardLink}
          onChange={(v) => void updateSettings({ useHardLink: v })}
        />
        <SettingsToggle
          title="游戏运行时低资源模式"
          checked={settings.lowResourceMode}
          onChange={(v) => void updateSettings({ lowResourceMode: v })}
          description="切出启动器时暂停视频和轮播，最小化后尝试挂起页面。下载和计时继续。"
        />
      </SettingsGroup>

      <SettingsGroup title="启动与托盘">
        <SettingsToggle
          title="启动时请求管理员权限 (UAC)"
          checked={settings.requireAdminOnStartup}
          onChange={(v) => void updateSettings({ requireAdminOnStartup: v })}
          badge="重启生效"
        />
        <SettingsToggle
          title="启动游戏后隐藏至托盘"
          checked={settings.hideToTrayOnLaunch}
          onChange={(v) => void updateSettings({ hideToTrayOnLaunch: v })}
        />
        <SettingsToggle
          title="启动游戏后关闭启动器"
          checked={settings.closeAfterLaunch}
          onChange={(v) => void updateSettings({ closeAfterLaunch: v })}
        />
        <SettingsToggle
          title="关闭窗口时最小化到托盘"
          checked={settings.minimizeToTray}
          onChange={(v) =>
            void updateSettings({
              minimizeToTray: v,
              showTrayIcon: v || settings.showTrayIcon,
            })
          }
        />
      </SettingsGroup>

      <SettingsGroup title="本地资源">
        <SettingsToggle
          title="归档官方封面与公告横幅"
          checked={settings.archiveLauncherImages}
          onChange={(v) => void updateSettings({ archiveLauncherImages: v })}
        />
        <SettingsToggle
          title="自动备份并恢复 B服本地账号缓存"
          checked={settings.protectBiliAccountCache}
          onChange={(v) => void updateSettings({ protectBiliAccountCache: v })}
          description="自动将 B站 SDK 存放在系统临时目录中的账号库持久化备份到启动器目录，防止清理临时文件导致 B服历史账号丢失。"
        />
      </SettingsGroup>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void rpc('settings.openDir', { kind: 'config' }).catch(showError)}
          className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>配置目录</span>
        </button>
        <button
          type="button"
          onClick={() => void rpc('settings.openDir', { kind: 'payloads' }).catch(showError)}
          className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>切服资源目录</span>
        </button>
        {!windowState.isElevated && (
          <button
            type="button"
            onClick={() => void rpc('window.relaunchAsAdmin').catch(showError)}
            className="ml-auto flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/12 px-3 py-2 text-xs text-amber-200 hover:bg-amber-400/22"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>管理员重启</span>
          </button>
        )}
      </div>
    </div>
  );
}
