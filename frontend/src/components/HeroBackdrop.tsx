import { AnimatePresence, motion } from 'framer-motion';
import { useLauncherStore } from '../store/useLauncherStore';

interface HeroBackdropProps {
  variant?: 'stage' | 'acrylic';
}

export function HeroBackdrop({ variant = 'stage' }: HeroBackdropProps) {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const media = useLauncherStore((s) => s.media);

  const activeGame = games.find((g) => g.iconName === selectedIconName);
  const activeMedia = media[selectedIconName];

  const coverUrl =
    activeMedia?.coverUrl || activeGame?.fallbackCoverUrl || '';
  const showVideo =
    variant === 'stage' &&
    Boolean(activeMedia?.isVideoEnabled) &&
    Boolean(activeMedia?.customVideoUrl);

  if (variant === 'acrylic') {
    return (
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#18171a]">
        <AnimatePresence mode="sync">
          {coverUrl && (
            <motion.img
              key={`acrylic_${coverUrl}`}
              src={coverUrl}
              alt=""
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="absolute inset-0 h-full w-full scale-110 object-cover object-center blur-2xl saturate-125 brightness-95"
            />
          )}
        </AnimatePresence>
        <div className="absolute inset-0 bg-white/[0.10] backdrop-blur-2xl" />
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#1C1D22]">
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

      {showVideo && activeMedia?.customVideoUrl && (
        <video
          key={activeMedia.customVideoUrl}
          src={activeMedia.customVideoUrl}
          autoPlay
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
