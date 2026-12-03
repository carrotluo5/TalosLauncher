import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Award,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  KeyRound,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  UserCheck,
  Zap,
} from 'lucide-react';
import { isWebView2 } from '../bridge/client';
import type { DashboardMetricDto } from '../bridge/types';
import { useLauncherStore } from '../store/useLauncherStore';

export function GameDataPanel() {
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const dash = useLauncherStore((s) => s.dashboards[s.selectedIconName]);
  const settings = useLauncherStore((s) => s.settings);
  const setDashboardExpanded = useLauncherStore((s) => s.setDashboardExpanded);
  const refreshDashboard = useLauncherStore((s) => s.refreshDashboard);
  const switchDashboardRole = useLauncherStore((s) => s.switchDashboardRole);
  const openSignHub = useLauncherStore((s) => s.openSignHub);

  const [showDisclaimer, setShowDisclaimer] = useState(false);

  if (settings && !settings.showGameData) return null;
  if (!dash || !dash.visible) return null;

  const summaryText =
    dash.playtimeSummary ||
    [dash.weeklyPlaytime && `本周 ${dash.weeklyPlaytime}`, dash.totalPlaytime && `总计 ${dash.totalPlaytime}`]
      .filter(Boolean)
      .join(' · ') ||
    '暂无游玩时长记录';

  const levelBadge = dash.playerLevel
    ? dash.playerLevel.startsWith('Lv.')
      ? dash.playerLevel
      : `Lv.${dash.playerLevel}`
    : '';

  return (
    <div className="relative z-30">
      {/* Compact uniform top-right playtime pill */}
      <button
        type="button"
        data-testid="playtime-pill"
        onClick={() => void setDashboardExpanded(selectedIconName, !dash.expanded)}
        title={dash.expanded ? '收起游戏数据面板' : '展开游戏数据面板'}
        className="hg-glass-btn flex h-9 items-center gap-2 overflow-hidden rounded-full px-3.5 text-xs font-medium text-white shadow-lg"
      >
        <Clock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
        <span className="whitespace-nowrap font-mono-tech">{summaryText}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-300 transition-transform duration-200 ${
            dash.expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Animated floating dropdown card (no redundant playtime row or close button) */}
      <AnimatePresence>
        {dash.expanded && (
          <motion.section
            key="game-data-dropdown"
            data-testid="game-data-dropdown"
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-full z-40 mt-2 flex w-[336px] flex-col rounded-[14px] bg-[#18171a]/88 p-3.5 text-zinc-100 shadow-2xl backdrop-blur-xl"
          >
            {!dash.supportsGameData ? (
              <div className="rounded-xl bg-white/[0.06] px-3 py-2 text-xs text-zinc-300">
                {dash.emptyMessage || '当前渠道仅统计本地游玩时长'}
              </div>
            ) : dash.needsSkylandLogin ? (
              <div className="flex flex-col items-start gap-2.5 rounded-xl bg-white/[0.06] p-3">
                <div className="text-xs leading-relaxed text-zinc-200">
                  绑定森空岛账号后，即可在此查看实时理智、日常及周常进度。
                </div>
                <button
                  type="button"
                  onClick={() => openSignHub('skyland')}
                  className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold shadow transition hover:brightness-105"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>登录森空岛同步实时数据</span>
                </button>
              </div>
            ) : dash.hasData ? (
              <div className="flex flex-col gap-2.5">
                {/* Role identity bar */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-white">
                      {dash.playerName || '未知角色'}
                    </span>
                    {levelBadge && (
                      <span
                        className="shrink-0 rounded-full px-1.5 py-px font-mono-tech text-[10px] font-bold"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        {levelBadge}
                      </span>
                    )}
                  </div>

                  <div className="relative flex shrink-0 items-center gap-1">
                    {dash.roleCount > 1 && (
                      <div className="flex items-center gap-0.5 rounded-full bg-white/[0.08] px-1 py-0.5 text-[11px] font-mono-tech text-zinc-200">
                        <button
                          type="button"
                          onClick={() => void switchDashboardRole(selectedIconName, -1)}
                          title="上一个角色"
                          className="rounded-full p-0.5 hover:bg-white/15"
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </button>
                        <span className="px-1">
                          {dash.selectedIndex + 1}/{dash.roleCount}
                        </span>
                        <button
                          type="button"
                          onClick={() => void switchDashboardRole(selectedIconName, 1)}
                          title="下一个角色"
                          className="rounded-full p-0.5 hover:bg-white/15"
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => void refreshDashboard(selectedIconName, true)}
                      disabled={dash.loading}
                      title="刷新角色实时数据"
                      className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/15 hover:text-zinc-100 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${dash.loading ? 'animate-spin' : ''}`}
                      />
                    </button>

                    {dash.disclaimer && (
                      <button
                        type="button"
                        onClick={() => setShowDisclaimer((s) => !s)}
                        onMouseEnter={() => setShowDisclaimer(true)}
                        onMouseLeave={() => setShowDisclaimer(false)}
                        title={dash.disclaimer}
                        className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/15 hover:text-zinc-100"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {showDisclaimer && dash.disclaimer && (
                      <div className="absolute right-0 top-7 z-50 w-56 rounded-[12px] bg-[#1D1E24]/95 p-2.5 text-[11px] leading-relaxed text-zinc-200 shadow-2xl backdrop-blur-xl">
                        {dash.disclaimer}
                      </div>
                    )}
                  </div>
                </div>

                {/* Metrics grid */}
                <div className="grid grid-cols-2 gap-2">
                  {dash.metrics.map((metric, idx) => (
                    <MetricTile key={`${metric.iconName}_${idx}`} metric={metric} />
                  ))}
                </div>

                {dash.statusMessage && (
                  <div className="text-[11px] text-zinc-400">{dash.statusMessage}</div>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-xs text-zinc-300">
                <span className="min-w-0 flex-1 truncate">
                  {dash.emptyMessage || dash.statusMessage || '暂无数据，点击刷新'}
                </span>
                {dash.supportsGameData && (
                  <button
                    type="button"
                    onClick={() => void refreshDashboard(selectedIconName, true)}
                    disabled={dash.loading}
                    title="刷新角色实时数据"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/15 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${dash.loading ? 'animate-spin' : ''}`}
                    />
                  </button>
                )}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

function MetricTile({ metric }: { metric: DashboardMetricDto }) {
  const [imgFailed, setImgFailed] = useState(false);
  const useNativeAssets = isWebView2();

  const renderFallbackIcon = () => {
    const cls = 'h-3.5 w-3.5 shrink-0';
    switch (metric.iconName) {
      case 'sanity':
        return <Zap className={cls} style={{ color: 'var(--accent)' }} />;
      case 'endfield-daily':
      case 'daily':
        return <CalendarCheck className={cls} style={{ color: 'var(--accent)' }} />;
      case 'endfield-weekly':
      case 'weekly':
        return <Activity className={cls} style={{ color: 'var(--accent)' }} />;
      case 'endfield-protocol':
        return <Sparkles className={cls} style={{ color: 'var(--accent)' }} />;
      case 'endfield-authority':
        return <Award className={cls} style={{ color: 'var(--accent)' }} />;
      case 'recruit':
        return <UserCheck className={cls} style={{ color: 'var(--accent)' }} />;
      case 'annihilation':
        return <Swords className={cls} style={{ color: 'var(--accent)' }} />;
      case 'security':
        return <Shield className={cls} style={{ color: 'var(--accent)' }} />;
      default:
        return <Activity className={cls} style={{ color: 'var(--accent)' }} />;
    }
  };

  const valueText =
    metric.current && metric.total ? `${metric.current} / ${metric.total}` : metric.rawText;

  return (
    <div className="flex flex-col gap-1.5 rounded-[10px] bg-white/[0.06] px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        {useNativeAssets && metric.iconUrl && !imgFailed ? (
          <img
            src={metric.iconUrl}
            alt={metric.label}
            onError={() => setImgFailed(true)}
            className="h-3.5 w-3.5 shrink-0 object-contain brightness-125"
          />
        ) : (
          renderFallbackIcon()
        )}
        <span className="truncate text-[11px] text-zinc-300">{metric.label}</span>
      </div>

      <div className="font-mono-tech text-xs font-semibold text-white">
        {valueText}
      </div>

      {metric.ratioPercent != null && (
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/12">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.max(0, metric.ratioPercent))}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      )}
    </div>
  );
}
