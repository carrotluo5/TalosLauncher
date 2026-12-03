import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Megaphone,
} from 'lucide-react';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';

export function NoticePanel() {
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const media = useLauncherStore((s) => s.media);
  const games = useLauncherStore((s) => s.games);

  const activeMedia = media[selectedIconName];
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
  const [bannerIdx, setBannerIdx] = useState(0);
  const [activeCategory, setActiveCategory] = useState('全部');

  useEffect(() => {
    setBannerIdx(0);
    setActiveCategory('全部');
  }, [selectedIconName]);

  useEffect(() => {
    if (banners.length <= 1 || collapsed) return;
    const timer = window.setInterval(() => {
      setBannerIdx((i) => (i + 1) % banners.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [banners.length, collapsed]);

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
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={() => setCollapsed(false)}
        className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B0E15]/80 px-3.5 py-2 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-white/30 hover:bg-[#111520]/90"
      >
        <Megaphone className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
        <span>展开资讯与公告</span>
        <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
      </motion.button>
    );
  }

  const currentBanner = banners[bannerIdx % Math.max(1, banners.length)];

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="chamfer-card flex w-[min(410px,38vw)] min-w-[320px] flex-col overflow-hidden border border-white/12 bg-[#0B0E15]/82 shadow-2xl backdrop-blur-md"
    >
      {/* Top Carousel */}
      {currentBanner && (
        <div className="group relative aspect-[16/7] w-full overflow-hidden bg-black/50">
          <AnimatePresence mode="sync">
            <motion.img
              key={currentBanner.imageUrl}
              src={currentBanner.imageUrl}
              alt="Banner"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              onClick={() => {
                if (currentBanner.jumpUrl) {
                  void rpc('app.openExternal', { url: currentBanner.jumpUrl });
                }
              }}
              className={`h-full w-full object-cover ${
                currentBanner.jumpUrl ? 'cursor-pointer' : ''
              }`}
            />
          </AnimatePresence>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0B0E15] to-transparent" />

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-black/55 text-zinc-200 backdrop-blur transition hover:bg-black/80"
            title="收起公告面板"
          >
            <ChevronDown className="h-4 w-4" />
          </button>

          {banners.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setBannerIdx((i) => (i - 1 + banners.length) % banners.length)
                }
                className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition group-hover:opacity-100 hover:bg-black/80"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setBannerIdx((i) => (i + 1) % banners.length)}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition group-hover:opacity-100 hover:bg-black/80"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="absolute bottom-2 left-3 flex items-center gap-1.5">
                {banners.map((_, idx) => {
                  const active = idx === bannerIdx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setBannerIdx(idx)}
                      className="h-1.5 rounded-full transition-all"
                      style={{
                        width: active ? '18px' : '6px',
                        backgroundColor: active
                          ? 'var(--accent)'
                          : 'rgba(255,255,255,0.35)',
                      }}
                    />
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Category Tabs */}
      {notices.length > 0 && (
        <div className="flex flex-col px-3.5 pb-3 pt-2">
          <div className="flex items-center gap-4 border-b border-white/10 pb-1.5 overflow-x-auto">
            {categories.map((cat) => {
              const active = cat === activeCategory;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`relative shrink-0 pb-1 text-xs font-medium transition ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{cat}</span>
                  {active && (
                    <motion.div
                      layoutId="noticeTabUnderline"
                      className="absolute inset-x-0 -bottom-[7px] h-[2px]"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Notice list */}
          <div className="mt-2 flex max-h-[132px] flex-col gap-1 overflow-y-auto pr-1">
            {filteredNotices.slice(0, 12).map((item, idx) => (
              <button
                key={`${item.title}_${idx}`}
                type="button"
                onClick={() => {
                  if (item.jumpUrl) {
                    void rpc('app.openExternal', { url: item.jumpUrl });
                  }
                }}
                className="group flex w-full items-center gap-2.5 rounded px-1.5 py-1.5 text-left transition hover:bg-white/8"
              >
                <span className="shrink-0 rounded border border-white/12 bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-300">
                  {item.category}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-zinc-200 group-hover:text-white">
                  {item.title}
                </span>
                <span className="shrink-0 font-mono-tech text-[11px] text-zinc-400">
                  {item.date}
                </span>
                {item.jumpUrl && (
                  <ExternalLink className="h-3 w-3 shrink-0 text-zinc-500 opacity-0 transition group-hover:opacity-100" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.section>
  );
}
