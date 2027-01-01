// Keeps the 3D modes gentle on the machine: no rendering while the tab is hidden, at most ~60-80 frames a second
// (high-refresh screens would otherwise render 120-144), and when frames keep running slow it steps quality
// down one level at a time (each mode passes its own steps, cheapest loss first).
// Usage: const gate = governor([dropShadows, dropBloom]); in the loop: if (!gate(now)) return;
// A frame counts as slow when it takes over 1.5x the window's median frame time (so a 75 or 90 Hz screen,
// whose steady rhythm is not 60 fps, is never mistaken for a slow one). The median is capped at 1/45 s so a
// machine that is steadily slow still gets stepped down. `slowDt` (seconds) overrides the threshold if given.
// `onStep(level)` runs after each step, e.g. to show a "lite" badge.
export function governor(steps = [], { minGap = 12, slowDt = 0, warmup = 3000, onStep = null } = {}) {
  let last = 0, level = 0, dts = [], start = -1;
  return (now = performance.now()) => {
    if (document.hidden) return false;
    if (start < 0) start = now; // warmup counts from the first frame, not page load (a mode may start its loop late)
    if (now - last < minGap) return false;
    const dt = (now - last) / 1000;
    last = now;
    if (now - start > warmup && dt < .5) {
      dts.push(dt);
      if (dts.length >= 90) {
        const med = [...dts].sort((a, b) => a - b)[dts.length >> 1];
        const lim = slowDt || 1.5 * Math.min(med, 1 / 45);
        const slow = dts.filter(d => d > lim).length;
        if (slow / dts.length > .3 && level < steps.length) { try { steps[level](); } catch {} level++; try { onStep?.(level); } catch {} }
        dts = [];
      }
    }
    return true;
  };
}

// Frees a post-processing chain before a mode drops it (composer = null alone leaks its render targets).
export function disposeComposer(composer) {
  if (!composer) return;
  try { for (const p of composer.passes || []) p.dispose?.(); composer.dispose?.(); } catch {}
}
