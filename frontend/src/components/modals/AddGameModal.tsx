import { Check, Plus } from 'lucide-react';
import { useLauncherStore } from '../../store/useLauncherStore';
import { ModalShell } from './ModalShell';

export function AddGameModal() {
  const channels = useLauncherStore((s) => s.channels);
  const addGame = useLauncherStore((s) => s.addGame);
  const removeGame = useLauncherStore((s) => s.removeGame);
  const closeModal = useLauncherStore((s) => s.closeModal);

  const endfieldChannels = channels.filter((c) => c.family === 'Endfield');
  const arknightsChannels = channels.filter((c) => c.family === 'Arknights');

  const renderGroup = (label: string, list: typeof channels) => {
    if (list.length === 0) return null;
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <span
            className="h-3 w-1 rounded-full"
            style={{ backgroundColor: 'var(--accent)' }}
          />
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            {label}
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {list.map((ch) => (
            <div
              key={ch.iconName}
              className={`flex items-center gap-3.5 rounded-xl border p-3.5 transition ${
                ch.isConfigured
                  ? 'border-white/20 bg-white/[0.06]'
                  : 'border-white/10 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
              }`}
            >
              <img
                src={ch.iconUrl}
                alt={ch.labelZh}
                className={`h-11 w-11 shrink-0 object-contain ${
                  ch.roundIconCorners ? 'rounded-xl' : 'rounded-md'
                }`}
              />

              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-white">
                  {ch.labelZh}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                  <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono-tech">
                    {ch.channelLabel}
                  </span>
                  {ch.supportsGameManagement ? (
                    <span>支持下载/更新</span>
                  ) : (
                    <span>本地切换启动</span>
                  )}
                </div>
              </div>

              {ch.isConfigured ? (
                <button
                  type="button"
                  onClick={() => void removeGame(ch.iconName)}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
                  title="点击可从侧栏移除"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>已添加</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void addGame(ch.iconName)}
                  className="flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition hover:brightness-110"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>添加</span>
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <ModalShell
      title="添加或管理游戏渠道"
      subtitle="选择要在左侧栏展示与管理的鹰角游戏渠道"
      widthClass="w-[720px]"
      onClose={closeModal}
    >
      <div className="flex flex-col gap-6">
        {renderGroup('明日方舟：终末地 (Arknights: Endfield)', endfieldChannels)}
        {renderGroup('明日方舟 (Arknights)', arknightsChannels)}
      </div>
    </ModalShell>
  );
}
