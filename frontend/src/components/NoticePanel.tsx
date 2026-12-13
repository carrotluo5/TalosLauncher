import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Megaphone,
} from 'lucide-react';
import { FrostLayer, useFrostRefresh } from './StageFrost';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';

const bannerSlideVariants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? '100%' : '-100%',
    opacity: 0.9,
  }),
  center: {
    x: '0%',
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? '-100%' : '100%',
    opacity: 0.9,
  }),
};

export function NoticePanel({ lowResource = false }: { lowResource?: boolean }) {
  const refreshFrost = useFrostRefresh();
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const activeMedia = useLauncherStore((s) => s.media[s.selectedIconName]);
  const games = useLauncherStore((s) => s.games);

  const activeGame = games.find((g) => g.iconName === selectedIconName);

  const banners = useMemo(() => {
    if (activeMedia?.banners && activeMedia.banners.length > 0) {
      return activeMedia.banners;
    }
    const fallback = activeMedia?.coverUrl || activeGame?.fallbackCoverUrl;
    return fallback ? [{ imageUrl: fallback, jumpUrl: '' }] : [];
  }, [activeMedia, activeGame]);

  const notices = activeMedia?.notices ?? [];

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const n of notices) {
      if (n.category) set.add(n.category);
    }
    return ['全部', ...Array.from(set)];
  }, [notices]);

  const [collapsed, setCollapsed] = useState(false);
  const [[bannerIdx, direction], setBannerState] = useState<[number, number]>([0, 1]);
  const [activeCategory, setActiveCategory] = useState('全部');

  useEffect(() => {
    setBannerState([0, 1]);
    setActiveCategory('全部');
  }, [selectedIconName]);

  const paginate = useCallback(
    (delta: 1 | -1) => {
      if (banners.length <= 1) return;
      setBannerState(([prev]) => {
        const next = (prev + delta + banners.length) % banners.length;
        return [next, delta];
      });
    },
    [banners.length],
  );

  const jumpToBanner = useCallback((target: number) => {
    setBannerState(([prev]) => {
      if (prev === target) return [prev, 1];
      return [target, target > prev ? 1 : -1];
    });
  }, []);

  useEffect(() => {
    if (banners.length <= 1 || collapsed || lowResource) return;
    const timer = window.setInterval(() => {
      paginate(1);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [banners.length, collapsed, lowResource, paginate]);

  const filteredNotices = useMemo(() => {
    if (activeCategory === '全部') return notices;
    return notices.filter((n) => n.category === activeCategory);
  }, [notices, activeCategory]);

  if (banners.length === 0 && notices.length === 0) {
    return null;
  }

  if (collapsed) {
    return (
      <motion.button
        type="button"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={() => setCollapsed(false)}
        className="hg-glass-btn flex h-10 items-center gap-2 rounded-full px-4 text-xs font-medium text-white shadow-lg"
      >
        <Megaphone className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
        <span>展开资讯与公告</span>
        <ChevronUp className="h-3.5 w-3.5 text-zinc-300" />
      </motion.button>
    );
  }

  const safeIdx = bannerIdx % Math.max(1, banners.length);
  const currentBanner = banners[safeIdx];

  return (
    <motion.section
      onAnimationComplete={refreshFrost}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="hg-notices relative isolate flex h-[138px] w-[540px] max-w-[min(540px,calc(100vw-460px))] min-w-[260px] overflow-hidden rounded-[14px] shadow-xl"
    >
      <FrostLayer />
      {/* Left Banner Carousel with directional left/right slide + seamless loop */}
      {currentBanner && (
        <div className="group relative hidden h-full w-[228px] shrink-0 overflow-hidden bg-black/20 lg:block">
          <AnimatePresence initial={false} custom={direction}>
            <motion.img
              key={`${safeIdx}_${currentBanner.imageUrl}`}
              src={currentBanner.imageUrl}
              alt="Banner"
              custom={direction}
              variants={bannerSlideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => {
                if (currentBanner.jumpUrl) {
                  void rpc('app.openExternal', { url: currentBanner.jumpUrl });
                }
              }}
              className={`absolute inset-0 h-full w-full object-cover ${
                currentBanner.jumpUrl ? 'cursor-pointer' : ''
              }`}
            />
          </AnimatePresence>

          {banners.length > 1 && (
            <>
              <button
                type="button"
                aria-label="上一张横幅"
                onClick={() => paginate(-1)}
                className="absolute left-1.5 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100 hover:bg-black/70"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="下一张横幅"
                onClick={() => paginate(1)}
                className="absolute right-1.5 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100 hover:bg-black/70"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>

              <div className="absolute bottom-2 left-2.5 z-10 flex items-center gap-1">
                {banners.map((_, idx) => {
                  const active = idx === safeIdx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`切换到第 ${idx + 1} 张横幅`}
                      onClick={() => jumpToBanner(idx)}
                      className="h-1.5 rounded-full transition-all"
                      style={{
                        width: active ? '16px' : '5px',
                        backgroundColor: active
                          ? 'var(--accent)'
                          : 'rgba(255,255,255,0.45)',
                      }}
                    />
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Right Tabs + Compact Notice Rows (zero scrollbar on tabs row) */}
      <div className="flex min-w-0 flex-1 flex-col px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2 border-b border-white/10">
          <div className="flex shrink-0 items-center gap-4">
            {categories.map((cat) => {
              const active = cat === activeCategory;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`relative shrink-0 pb-2 text-xs font-medium transition ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{cat}</span>
                  {active && (
                    <motion.div
                      layoutId="noticeTabUnderline"
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="mb-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/15 hover:text-white"
            title="收起公告面板"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-1.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pr-1">
          {filteredNotices.length === 0 ? (
            <div className="flex flex-1 items-center text-xs text-zinc-400">
              暂无该分类公告。
            </div>
          ) : (
            filteredNotices.slice(0, 10).map((item, idx) => (
              <button
                key={`${item.title}_${idx}`}
                type="button"
                disabled={!item.jumpUrl}
                onClick={() => {
                  if (item.jumpUrl) {
                    void rpc('app.openExternal', { url: item.jumpUrl });
                  }
                }}
                className="group flex w-full items-center gap-2 rounded-[6px] px-1.5 py-1 text-left transition enabled:hover:bg-white/10 disabled:cursor-default"
              >
                <span className="min-w-0 flex-1 truncate text-xs text-zinc-100 group-enabled:group-hover:text-white">
                  {item.title}
                </span>
                <span className="shrink-0 font-mono-tech text-[11px] text-zinc-400">
                  {item.date}
                </span>
                {item.jumpUrl && (
                  <ExternalLink className="h-3 w-3 shrink-0 text-zinc-400 opacity-0 transition group-hover:opacity-100" />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </motion.section>
  );
}
