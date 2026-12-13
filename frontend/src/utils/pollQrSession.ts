import type { SkylandQrPollDto } from '../bridge/types';

export function pollQrSession(
  poll: () => Promise<SkylandQrPollDto>,
  onMessage: (message: string) => void,
  onEnd: () => void,
) {
  let cancelled = false;
  async function tick() {
    try {
      const result = await poll();
      if (cancelled) return;
      if (result.message) onMessage(result.message);
      if (result.completed || result.expired) {
        onEnd();
        return;
      }
    } catch (error) {
      if (!cancelled) onMessage(error instanceof Error ? error.message : String(error));
    }
    if (!cancelled) timer = setTimeout(tick, 2200);
  }
  let timer = setTimeout(tick, 2200);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
