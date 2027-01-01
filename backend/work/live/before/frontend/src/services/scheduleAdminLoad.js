// Skip loads discarded during Strict Mode replay or a same-turn route change.
export function scheduleAdminLoad(load) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) void load();
  });
  return () => { cancelled = true; };
}
