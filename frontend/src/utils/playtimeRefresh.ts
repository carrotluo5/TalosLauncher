import type { PlaytimeStats } from './playtime';

export type RefreshFeedback =
  | { state: 'idle' | 'refreshing' | 'success' }
  | { state: 'error'; message: string };

export function createPlaytimeRefresh(
  read: () => Promise<PlaytimeStats>,
  onData: (data: PlaytimeStats) => void,
  onFeedback: (feedback: RefreshFeedback) => void,
) {
  let disposed = false;
  let pending = false;
  let finalRead = false;
  let hasData = false;
  let failed = false;
  let manual = false;
  let animation: ReturnType<typeof setTimeout> | undefined;
  let reset: ReturnType<typeof setTimeout> | undefined;
  let result: RefreshFeedback | undefined;

  function finish() {
    if (disposed || pending || animation !== undefined) return;
    if (result) {
      manual = false;
      onFeedback(result);
      if (result.state === 'success') {
        reset = setTimeout(() => onFeedback({ state: 'idle' }), 1800);
      }
      result = undefined;
    }
    if (finalRead) {
      finalRead = false;
      void refresh();
    }
  }

  // The last running game stopped. Polling ends here, so a read started before
  // exit cannot stand in for the final sample, even during manual feedback.
  function refreshAfterExit() {
    if (disposed) return;
    if (pending || manual) finalRead = true;
    else void refresh();
  }

  async function refresh(clicked = false) {
    if (disposed || manual) return;
    if (clicked) {
      manual = true;
      clearTimeout(reset);
      onFeedback({ state: 'refreshing' });
      // A local read may finish before the first paint. Keep the spinner visible
      // without delaying new data or adding any latency to a slow request.
      animation = setTimeout(() => {
        animation = undefined;
        finish();
      }, 450);
    }
    // A click during a background read shares the same result.
    if (pending) return;
    pending = true;
    try {
      const stats = await read();
      if (disposed) return;
      hasData = true;
      onData(stats);
      if (manual) result = { state: 'success' };
      else if (failed) result = { state: 'idle' };
      failed = false;
    } catch (error) {
      if (disposed) return;
      if (manual || !hasData) {
        failed = true;
        result = { state: 'error', message: error instanceof Error ? error.message : String(error) };
      }
    } finally {
      pending = false;
      finish();
    }
  }

  function stop() {
    disposed = true;
    clearTimeout(animation);
    clearTimeout(reset);
  }

  return { refresh, refreshAfterExit, stop };
}
