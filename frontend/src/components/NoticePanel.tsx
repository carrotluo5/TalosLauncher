import { useMemo } from 'react';
import { NoticePanel as KitNoticePanel } from '@launcher-kit/ui';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';

export function NoticePanel({ lowResource = false }: { lowResource?: boolean }) {
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const activeMedia = useLauncherStore((s) => s.media[s.selectedIconName]);
  const games = useLauncherStore((s) => s.games);

  const activeGame = games.find((g) => g.iconName === selectedIconName);

  const banners = useMemo(() => {
    if (activeMedia?.banners && activeMedia.banners.length > 0) {
      return activeMedia.banners.map((b) => ({ imageUrl: b.imageUrl, url: b.jumpUrl }));
    }
    const fallback = activeMedia?.coverUrl || activeGame?.fallbackCoverUrl;
    return fallback ? [{ imageUrl: fallback, url: '' }] : [];
  }, [activeMedia, activeGame]);

  const notices = useMemo(
    () =>
      (activeMedia?.notices ?? []).map((n) => ({
        category: n.category,
        title: n.title,
        date: n.date,
        url: n.jumpUrl,
      })),
    [activeMedia?.notices],
  );

  return (
    <KitNoticePanel
      resetKey={selectedIconName}
      banners={banners}
      notices={notices}
      lowResource={lowResource}
      onOpenExternal={(url) => void rpc('app.openExternal', { url })}
    />
  );
}
