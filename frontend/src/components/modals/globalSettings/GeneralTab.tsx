import {
  closeActionToPatch,
  postLaunchActionToPatch,
  resolvePostLaunchAction,
  trayVisibilityToPatch,
  type CloseWindowAction,
  type PostLaunchAction,
} from '@launcher-kit/ui';
import { FolderOpen, ShieldAlert } from 'lucide-react';
import { rpc } from '../../../bridge/client';
import type { AppSettingsDto, WindowStateDto } from '../../../bridge/types';
import {
  SettingsActionRow,
  SettingsGroup,
  SettingsSegmented,
  SettingsToggle,
} from './SettingsControls';

const POST_LAUNCH_OPTIONS: ReadonlyArray<{
  value: PostLaunchAction;
  label: string;
  description: string;
}> = [
  {
    value: 'keep',
    label: '保持窗口',
    description: '启动游戏后保留启动器窗口，继续计时与后台下载任务。',
  },
  {
    value: 'tray',
    label: '隐藏至托盘',
    description: '启动游戏后隐藏至系统托盘，游戏退出后自动恢复（自动开启托盘图标）。',
  },
  {
    value: 'close',
    label: '退出启动器',
    description: '启动游戏后退出启动器，退出后将停止本地时长统计与后台下载。',
  },
];

const CLOSE_OPTIONS: ReadonlyArray<{
  value: CloseWindowAction;
  label: string;
  description: string;
}> = [
  {
    value: 'exit',
    label: '直接退出',
    description: '点击关闭按钮时直接退出启动器。',
  },
  {
    value: 'tray',
    label: '最小化到托盘',
    description: '点击关闭按钮时隐藏至系统托盘继续驻留（自动开启托盘图标）。',
  },
];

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
  const postLaunch = resolvePostLaunchAction(
    settings.hideToTrayOnLaunch,
    settings.closeAfterLaunch,
  );
  const closeAction: CloseWindowAction = settings.minimizeToTray ? 'tray' : 'exit';
  const dirBtnClass =
    'flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/12';

  return (
    <div className="flex flex-col gap-3.5">
      <SettingsGroup title="游戏与账号运行">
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
        <SettingsToggle
          title="自动备份并恢复 B服本地账号缓存"
          checked={settings.protectBiliAccountCache}
          onChange={(v) => void updateSettings({ protectBiliAccountCache: v })}
          description="自动将 B站 SDK 存放在系统临时目录中的账号库持久化备份到启动器目录，防止清理临时文件导致 B服历史账号丢失。"
        />
      </SettingsGroup>

      <SettingsGroup title="窗口、托盘与权限">
        <SettingsSegmented
          title="启动游戏后"
          value={postLaunch}
          options={POST_LAUNCH_OPTIONS}
          onChange={(action) => void updateSettings(postLaunchActionToPatch(action))}
        />
        <SettingsSegmented
          title="点击关闭按钮"
          value={closeAction}
          options={CLOSE_OPTIONS}
          onChange={(action) => void updateSettings(closeActionToPatch(action))}
        />
        <SettingsToggle
          title="显示系统托盘图标"
          checked={settings.showTrayIcon}
          onChange={(v) => void updateSettings(trayVisibilityToPatch(v))}
          description="关闭托盘图标时，将同步取消最小化到托盘与启动后隐藏至托盘。"
        />
        <SettingsToggle
          title="启动时请求管理员权限 (UAC)"
          checked={settings.requireAdminOnStartup}
          onChange={(v) => void updateSettings({ requireAdminOnStartup: v })}
          badge={windowState.isElevated ? '已提权 · 重启生效' : '重启生效'}
          badgeTone={windowState.isElevated ? 'success' : 'neutral'}
          action={
            !windowState.isElevated ? (
              <button
                type="button"
                onClick={() => void rpc('window.relaunchAsAdmin').catch(showError)}
                className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-amber-400/30 bg-amber-400/12 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition hover:bg-amber-400/22"
              >
                <ShieldAlert className="h-3 w-3" />
                <span>以管理员重启</span>
              </button>
            ) : undefined
          }
        />
      </SettingsGroup>

      <SettingsGroup title="本地数据与目录">
        <SettingsToggle
          title="归档官方封面与公告横幅"
          checked={settings.archiveLauncherImages}
          onChange={(v) => void updateSettings({ archiveLauncherImages: v })}
        />
        <SettingsActionRow
          title="配置目录"
          description={settings.configDir}
          monospace
          actions={
            <button
              type="button"
              onClick={() => void rpc('settings.openDir', { kind: 'config' }).catch(showError)}
              className={dirBtnClass}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>打开目录</span>
            </button>
          }
        />
        <SettingsActionRow
          title="切服资源目录"
          description={settings.payloadDir}
          monospace
          actions={
            <button
              type="button"
              onClick={() => void rpc('settings.openDir', { kind: 'payloads' }).catch(showError)}
              className={dirBtnClass}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>打开目录</span>
            </button>
          }
        />
      </SettingsGroup>
    </div>
  );
}
