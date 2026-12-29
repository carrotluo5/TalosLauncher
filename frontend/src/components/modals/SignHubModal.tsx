import { ModalShell, SettingsToggle } from '@launcher-kit/ui';
import { useEffect } from 'react';
import { Loader2, Play } from 'lucide-react';
import { useLauncherStore } from '../../store/useLauncherStore';
import { SignCredentialsPanel } from './signHub/SignCredentialsPanel';
import { SignLoginPanel } from './signHub/SignLoginPanel';

export function SignHubModal() {
  const closeModal = useLauncherStore((s) => s.closeModal);
  const signTab = useLauncherStore((s) => s.signTab);
  const setSignTab = useLauncherStore((s) => s.setSignTab);
  const skylandState = useLauncherStore((s) => s.skylandState);
  const skportState = useLauncherStore((s) => s.skportState);
  const signBusy = useLauncherStore((s) => s.signBusy);

  const loadSignStates = useLauncherStore((s) => s.loadSignStates);
  const signNow = useLauncherStore((s) => s.signNow);
  const updateSignSettings = useLauncherStore((s) => s.updateSignSettings);
  const removeSignToken = useLauncherStore((s) => s.removeSignToken);
  const clearSignTokens = useLauncherStore((s) => s.clearSignTokens);
  const clearSignLogs = useLauncherStore((s) => s.clearSignLogs);

  useEffect(() => {
    void loadSignStates();
  }, [loadSignStates]);

  const activeState = signTab === 'skyland' ? skylandState : skportState;
  const isBusySign = signBusy[signTab];

  return (
    <ModalShell
      title="森空岛 / SKPORT 每日签到中心"
      subtitle="多账号自动签到与游戏数据同步"
      widthClass="w-[860px]"
      onClose={closeModal}
    >
      <div className="flex flex-col gap-4">
        {/* Provider Tabs + Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.04] p-3">
          <div className="flex items-center gap-1.5 rounded-full bg-black/25 p-1">
            {(
              [
                { id: 'skyland' as const, label: '森空岛 (国服)', count: skylandState?.tokenCount ?? 0 },
                { id: 'skport' as const, label: 'SKPORT (国际服)', count: skportState?.tokenCount ?? 0 },
              ] as const
            ).map((t) => {
              const active = signTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSignTab(t.id)}
                  className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    active ? 'shadow' : 'text-zinc-300 hover:text-white'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                      : undefined
                  }
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-px font-mono-tech text-[10px] ${
                      active ? 'bg-black/20' : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono-tech text-xs text-zinc-300">
              上次自动签到：{activeState?.lastAutoSignDate || '尚未自动签到'}
            </span>
            <button
              type="button"
              disabled={isBusySign}
              onClick={() => void signNow(signTab)}
              className="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold shadow transition hover:brightness-105 disabled:opacity-55"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {isBusySign ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{isBusySign ? '签到中...' : '立即全部签到'}</span>
            </button>
          </div>
        </div>

        {/* Auto-sign switches */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
            <SettingsToggle
              title="启动器打开时每日自动签到"
              description="每天首次打开启动器自动签到"
              checked={Boolean(activeState?.signEnabled)}
              onChange={(checked) =>
                void updateSignSettings(signTab, { signEnabled: checked })
              }
            />
          </div>

          <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
            <SettingsToggle
              title="开机后台静默自动签到"
              description="开机后在后台静默完成签到"
              checked={Boolean(activeState?.startupSignEnabled)}
              onChange={(checked) =>
                void updateSignSettings(signTab, { startupSignEnabled: checked })
              }
            />
          </div>
        </div>

        {/* 2-Column Main Area */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SignLoginPanel signTab={signTab} />
          <SignCredentialsPanel
            signTab={signTab}
            activeState={activeState}
            onRemoveToken={(provider, idx) => void removeSignToken(provider, idx)}
            onClearTokens={(provider) => void clearSignTokens(provider)}
            onClearLogs={(provider) => void clearSignLogs(provider)}
          />
        </div>
      </div>
    </ModalShell>
  );
}
