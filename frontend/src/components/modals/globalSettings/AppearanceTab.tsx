import type { AppSettingsDto } from '../../../bridge/types';
import { SettingsGroup, SettingsToggle } from './SettingsControls';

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
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div className="text-xs font-semibold text-zinc-200">
          主题强调色
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {ACCENT_OPTIONS.map((opt) => {
            const active = settings.accentMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => void updateSettings({ accentMode: opt.id })}
                className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-white/35 bg-white/10'
                    : 'border-white/10 bg-white/[0.025] hover:border-white/20'
                }`}
              >
                <span
                  className="h-4 w-10 rounded"
                  style={{ background: opt.swatch }}
                />
                <div className="text-xs font-semibold text-white">
                  {opt.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <SettingsGroup>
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
