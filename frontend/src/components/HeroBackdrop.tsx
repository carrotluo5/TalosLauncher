import { AnimatePresence, motion } from 'framer-motion';
import { useLauncherStore } from '../store/useLauncherStore';

export function HeroBackdrop() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const media = useLauncherStore((s) => s.media);

  const activeGame = games.find((g) => g.iconName === selectedIconName);
  const activeMedia = media[selectedIconName];

  const coverUrl =
    activeMedia?.coverUrl || activeGame?.fallbackCoverUrl || '';
  const showVideo =
    Boolean(activeMedia?.isVideoEnabled) && Boolean(activeMedia?.customVideoUrl);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0A0C10]">
      <AnimatePresence mode="sync">
        {coverUrl && (
          <motion.img
            key={coverUrl}
            src={coverUrl}
            alt={activeGame?.displayName ?? 'Game Cover'}
            initial={{ opacity: 0, scale: 1.02 }}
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

      {/* Subtle tactical grid texture */}
      <div className="tactical-grid absolute inset-0 opacity-50" />

      {/* Directional vignette for guaranteed text & HUD readability */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(8,10,14,0.68) 0%, rgba(8,10,14,0.12) 22%, rgba(8,10,14,0.12) 58%, rgba(8,10,14,0.88) 100%)',
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,10,14,0.72) 0%, rgba(8,10,14,0.18) 38%, rgba(8,10,14,0.10) 70%, rgba(8,10,14,0.52) 100%)',
        }}
      />
    </div>
  );
}
