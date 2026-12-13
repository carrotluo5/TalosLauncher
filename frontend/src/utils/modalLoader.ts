// React Suspense can defer revealing a just-loaded dialog. Keep the module,
// not the rendered tree, so reopening is synchronous with fresh UI state.
export function createModuleLoader<T>(read: () => Promise<T>) {
  let value: T | undefined;
  let request: Promise<T> | undefined;
  return {
    current: () => value,
    load() {
      return request ??= read().then((result) => {
        value = result;
        return result;
      }).catch((error) => {
        request = undefined;
        throw error;
      });
    },
  };
}

export function warmWhenIdle(modules: ReturnType<typeof createModuleLoader<unknown>>[]) {
  if (typeof window.requestIdleCallback !== 'function') return () => {};
  const queue = modules.filter((entry) => !entry.current());
  let id: number | undefined;
  let cancelled = false;
  function schedule() {
    if (id !== undefined || cancelled || document.hidden || !queue.length) return;
    id = window.requestIdleCallback(async () => {
      if (!document.hidden && !cancelled) {
        // Failed preloads remain retryable when the user opens the dialog.
        await queue.shift()?.load().catch(() => {});
      }
      id = undefined;
      schedule();
    });
  }
  document.addEventListener('visibilitychange', schedule);
  schedule();
  return () => {
    cancelled = true;
    document.removeEventListener('visibilitychange', schedule);
    if (id !== undefined) window.cancelIdleCallback(id);
  };
}
