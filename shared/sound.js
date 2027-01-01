// One sound setting for the whole site: the homepage's Sound on/off sets it, every mode follows it,
// and a mode's own toggle changes the same setting. On unless the visitor turned it off.
const KEY = 'mbf-sound';
export const soundOn = () => { try { return (localStorage.getItem(KEY) ?? localStorage.getItem('v2-ui-sound')) !== '0'; } catch { return true; } };
export const setSound = on => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {} };

// Browsers only allow audio after a click or key press on the page. Runs `fn` on the first one.
// A throwing callback (e.g. an AudioContext the browser refuses) never breaks the page's own handlers.
// Only these events grant that permission (HTML "activation-triggering" events): pointerdown/touchstart do NOT on
// touch screens (pointerup of a tap does), and Escape grants nothing, so it is skipped rather than spending the one go.
const EVENTS = ['pointerup', 'keydown'];
export function onFirstGesture(fn) {
  let done = false;
  const go = e => { if (done || (e.type === 'keydown' && (e.key === 'Escape' || e.repeat))) return; done = true; off(); try { fn(); } catch (e) { console.warn('onFirstGesture:', e); } };
  const off = () => EVENTS.forEach(e => removeEventListener(e, go, true));
  EVENTS.forEach(e => addEventListener(e, go, { capture: true, passive: true }));
  return off;
}
