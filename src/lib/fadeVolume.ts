/** Smoothly move an audio or video element's volume to `target` over `ms`. A new fade on the same element replaces the running one. */
const running = new WeakMap<object, number>();

export function fadeVolume(el: { volume: number }, target: number, ms: number, done?: () => void) {
  const prev = running.get(el);
  if (prev) cancelAnimationFrame(prev);
  const to = Math.min(1, Math.max(0, target));
  const from = el.volume;
  if (ms <= 0 || Math.abs(from - to) < 0.01) {
    el.volume = to;
    running.delete(el);
    done?.();
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    // An ease in and out, so neither end of the fade clicks.
    el.volume = from + (to - from) * (t * t * (3 - 2 * t));
    if (t < 1) running.set(el, requestAnimationFrame(step));
    else {
      running.delete(el);
      done?.();
    }
  };
  running.set(el, requestAnimationFrame(step));
}
