import { useEffect, useRef } from 'react';
import { useFrostSource } from '@launcher-kit/ui';
import { AnimatePresence, motion } from 'framer-motion';
import { useLauncherStore } from '../store/useLauncherStore';

interface HeroBackdropProps {
  lowResource?: boolean;
}

export function HeroBackdrop({ lowResource = false }: HeroBackdropProps) {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const activeMedia = useLauncherStore((s) => s.media[s.selectedIconName]);
  const videoEnabled = useLauncherStore((s) => s.settings?.enableVideoBackground);

  const activeGame = games.find((g) => g.iconName === selectedIconName);

  const coverUrl =
    activeMedia?.coverUrl || activeGame?.fallbackCoverUrl || '';
  const videoUrl = !lowResource && videoEnabled && activeMedia?.isVideoEnabled
    ? activeMedia.customVideoUrl : '';
  const stage = useFrostSource(coverUrl, videoUrl, lowResource);
  const video = useRef<HTMLVideoElement>(null);
  const covered = useLauncherStore((s) => Boolean(s.modal));

  // Keep the last frame under a dialog instead of continuously blurring a playing video.
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (covered) element.pause();
    else void element.play().catch(() => {});
  }, [videoUrl, covered]);

  return (
    <div ref={stage} className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#1C1D22]">
      <AnimatePresence mode="sync">
        {coverUrl && (
          <motion.img
            key={coverUrl}
            src={coverUrl}
            alt={activeGame?.displayName ?? 'Game Cover'}
            initial={{ opacity: 0, scale: 1.015 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
      </AnimatePresence>

      {videoUrl && (
        <video
          ref={video}
          key={videoUrl}
          src={videoUrl}
          loop
          muted
          playsInline
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      )}

      {/* Minimal top/bottom edge scrims only so cover artwork remains bright */}
      <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#18171a]/38 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#18171a]/36 to-transparent" />
    </div>
  );
}
