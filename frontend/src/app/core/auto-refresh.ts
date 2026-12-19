import { DestroyRef, inject } from '@angular/core';

/**
 * Periodically re-run `fn` so charts/data stay live without a manual page
 * refresh. Pauses while the tab is hidden and refreshes immediately when
 * the tab becomes visible again. Must be called in an injection context.
 */
export function autoRefresh(fn: () => void, seconds = 30): void {
  const destroyRef = inject(DestroyRef);
  const timer = setInterval(() => {
    if (!document.hidden) fn();
  }, seconds * 1000);
  const onVisible = (): void => {
    if (!document.hidden) fn();
  };
  document.addEventListener('visibilitychange', onVisible);
  destroyRef.onDestroy(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  });
}
