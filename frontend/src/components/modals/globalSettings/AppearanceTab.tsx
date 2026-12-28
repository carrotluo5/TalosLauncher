import type { AppSettingsDto } from '../../../bridge/types';
import { AccentSwatchGrid, SettingsGroup, SettingsToggle } from './SettingsControls';

const ACCENT_OPTIONS = [
  {
    id: 'game' as const,
    label: '跟随游戏',
    swatch: 'linear-gradient(135deg,#FDFC00,#22BBFF)',
  },
  {
    id: 'endfield' as const,
    label: '终末地黄',
    swatch: '#FDFC00',
  },
  {
    id: 'arknights' as const,
    label: '罗德岛蓝',
    swatch: '#22BBFF',
  },
];

export function AppearanceTab({
  settings,
  updateSettings,
}: {
  settings: AppSettingsDto;
  updateSettings: (patch: Partial<AppSettingsDto>) => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      <AccentSwatchGrid
        value={settings.accentMode}
        options={ACCENT_OPTIONS}
        onChange={(mode) => void updateSettings({ accentMode: mode })}
      />

      <SettingsGroup title="界面元素">
        <SettingsToggle
          title="显示游戏数据面板"
          checked={settings.showGameData}
          onChange={(v) => void updateSettings({ showGameData: v })}
        />
        <SettingsToggle
          title="启用自定义视频背景"
          checked={settings.enableVideoBackground}
          onChange={(v) => void updateSettings({ enableVideoBackground: v })}
        />
        <SettingsToggle
          title="隐藏右侧快捷工具栏"
          checked={settings.hideToolSidebar}
          onChange={(v) => void updateSettings({ hideToolSidebar: v })}
        />
      </SettingsGroup>
    </div>
  );
}
