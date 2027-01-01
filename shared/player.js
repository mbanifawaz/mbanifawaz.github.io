// A video player with its own controls, used wherever a project has a video.
// Play/pause, seek with a scrubbable bar (buffered range and hover time), ±10 s, volume, speed,
// picture-in-picture, fullscreen, keyboard shortcuts, double-tap to seek on touch, controls that hide while watching.
const I = {
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
  back: '<path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/><text x="12" y="16.5" font-size="6.5" text-anchor="middle" font-family="sans-serif" font-weight="700">10</text>',
  fwd: '<path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"/><text x="12" y="16.5" font-size="6.5" text-anchor="middle" font-family="sans-serif" font-weight="700">10</text>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 9v6h4l5 4V5L8 9z"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="12" y="11" width="7" height="6" rx="1"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2"/>',
  exit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2"/>',
  replay: '<path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/>',
};
const icon = (n, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true">${I[n]}</svg>`;
const fmt = t => { if (!isFinite(t)) return '0:00'; t = Math.floor(t); const h = t / 3600 | 0, m = (t % 3600) / 60 | 0, s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const SPEEDS = [.5, .75, 1, 1.25, 1.5, 2, 3, 4];
// the player brings its own styles, so it also works on pages without shared.css (the classic site)
if (!document.querySelector('link[data-vp-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('player.css', import.meta.url).href; l.dataset.vpCss = ''; document.head.append(l); }

export function createPlayer({ src, poster = '', title = '', narrated = false, autoplay = false, rate = 1, loop = false }) {
  const root = document.createElement('div');
  root.className = 'vp';
  root.tabIndex = 0;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', `Video: ${title}`);
  root.innerHTML = `
    <video playsinline preload="metadata"></video>
    <div class="vp-spin" aria-hidden="true"></div>
    <div class="vp-flash" aria-hidden="true"></div>
    <button class="vp-big" type="button" aria-label="Play">${icon('play', 34)}</button>
    <div class="vp-bar">
      <div class="vp-track" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <div class="vp-rail"><i class="vp-buf"></i><i class="vp-fill"></i></div><i class="vp-knob"></i><span class="vp-tip">0:00</span>
      </div>
      <div class="vp-row">
        <button type="button" class="vp-b" data-a="play" aria-label="Play">${icon('play')}</button>
        <button type="button" class="vp-b" data-a="back" aria-label="Back 10 seconds">${icon('back')}</button>
        <button type="button" class="vp-b" data-a="fwd" aria-label="Forward 10 seconds">${icon('fwd')}</button>
        <div class="vp-vol"><button type="button" class="vp-b" data-a="mute" aria-label="Mute">${icon('vol')}</button><input type="range" min="0" max="1" step="0.05" aria-label="Volume"></div>
        <span class="vp-time">0:00 / 0:00</span>
        <span class="vp-gap"></span>
        <button type="button" class="vp-b vp-speed" data-a="speed" aria-label="Playback speed">1×</button>
        <button type="button" class="vp-b" data-a="pip" aria-label="Picture in picture">${icon('pip')}</button>
        <button type="button" class="vp-b" data-a="full" aria-label="Full screen">${icon('full')}</button>
      </div>
    </div>`;
  const $ = s => root.querySelector(s);
  const v = $('video'), track = $('.vp-track'), fill = $('.vp-fill'), buf = $('.vp-buf'), knob = $('.vp-knob'), tip = $('.vp-tip');
  const vol = $('.vp-vol input'), time = $('.vp-time'), flash = $('.vp-flash');
  v.src = src; if (poster) v.poster = poster; v.loop = loop;
  // silent screen recordings can start fast; the speed button shows and changes it
  if (rate !== 1) v.addEventListener('loadedmetadata', () => { v.playbackRate = rate; $('.vp-speed').textContent = rate + '×'; }, { once: true });
  // Narrated films start with sound; silent demos start muted so they can play straight away.
  v.volume = Math.max(0, Math.min(1, Number(store.get('vp-volume', 1)) || 0)); // a bad stored value must not throw (volume only takes 0-1)
  v.muted = narrated ? store.get('vp-muted', false) : true;
  vol.value = v.muted ? 0 : v.volume;
  if (!('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) $('[data-a=pip]').hidden = true;

  const set = (a, html, label) => { const b = $(`[data-a=${a}]`); b.innerHTML = html; b.setAttribute('aria-label', label); };
  const paint = () => {
    const d = v.duration || 0, p = d ? v.currentTime / d : 0;
    fill.style.transform = `scaleX(${p})`; knob.style.left = `${p * 100}%`;
    track.setAttribute('aria-valuenow', Math.round(p * 100));
    track.setAttribute('aria-valuetext', `${fmt(v.currentTime)} of ${fmt(d)}`);
    time.textContent = `${fmt(v.currentTime)} / ${fmt(d)}`;
    if (v.buffered.length && d) buf.style.transform = `scaleX(${v.buffered.end(v.buffered.length - 1) / d})`;
  };
  const pop = html => { flash.innerHTML = html; flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); };
  const toggle = () => { if (v.paused || v.ended) v.play().catch(() => {}); else v.pause(); };
  const seek = s => { v.currentTime = Math.max(0, Math.min((v.duration || 0) - .1, v.currentTime + s)); pop(icon(s < 0 ? 'back' : 'fwd', 40)); };
  const mute = () => { v.muted = !v.muted; if (!v.muted && v.volume === 0) v.volume = .6; };
  const speed = () => { const i = (SPEEDS.indexOf(v.playbackRate) + 1) % SPEEDS.length; v.playbackRate = SPEEDS[i]; $('.vp-speed').textContent = SPEEDS[i] + '×'; };
  const full = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else if (root.requestFullscreen) root.requestFullscreen().catch(() => {}); else v.webkitEnterFullscreen?.(); };
  const pip = () => { if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); else v.requestPictureInPicture?.().catch(() => {}); };
  const act = { play: toggle, back: () => seek(-10), fwd: () => seek(10), mute, speed, full, pip };

  root.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (b) { act[b.dataset.a](); return; }
    if (e.target.closest('.vp-big')) { toggle(); return; }
    if (e.target === v || e.target === flash) { if (matchMedia('(pointer: coarse)').matches) return; toggle(); }
  });
  // double-click for full screen with a mouse only; on touch a double tap seeks (below)
  v.addEventListener('dblclick', () => { if (!matchMedia('(pointer: coarse)').matches) full(); });
  // touch: tap shows controls, double-tap on either side seeks
  let lastTap = 0;
  v.addEventListener('touchend', e => {
    const now = Date.now(), x = e.changedTouches[0].clientX, r = root.getBoundingClientRect();
    if (now - lastTap < 300) { seek(x < r.left + r.width / 2 ? -10 : 10); lastTap = 0; } else { lastTap = now; wake(); }
  }, { passive: true });

  // the big button fades out while playing: take it out of the tab order then, so focus never lands on it unseen
  const big = $('.vp-big'), bigState = (on, label) => { if (!on && document.activeElement === big) root.focus({ preventScroll: true }); big.tabIndex = on ? 0 : -1; big.setAttribute('aria-hidden', String(!on)); if (label) big.setAttribute('aria-label', label); };
  v.addEventListener('play', () => { root.classList.add('playing'); if (root.classList.contains('ended')) { root.classList.remove('ended'); big.innerHTML = icon('play', 34); } bigState(false, 'Play'); set('play', icon('pause'), 'Pause'); wake(); });
  v.addEventListener('pause', () => { root.classList.remove('playing'); bigState(true); set('play', icon('play'), 'Play'); root.classList.add('show'); });
  v.addEventListener('ended', () => { root.classList.add('ended'); big.innerHTML = icon('replay', 34); bigState(true, 'Replay'); });
  v.addEventListener('waiting', () => root.classList.add('wait'));
  ['playing', 'canplay', 'seeked'].forEach(ev => v.addEventListener(ev, () => root.classList.remove('wait')));
  ['timeupdate', 'progress', 'loadedmetadata', 'durationchange'].forEach(ev => v.addEventListener(ev, paint));
  v.addEventListener('volumechange', () => {
    vol.value = v.muted ? 0 : v.volume;
    set('mute', icon(v.muted || v.volume === 0 ? 'mute' : 'vol'), v.muted ? 'Unmute' : 'Mute');
    store.set('vp-volume', v.volume); if (narrated) store.set('vp-muted', v.muted);
  });
  vol.addEventListener('input', () => { v.volume = +vol.value; v.muted = +vol.value === 0; });
  const ac = new AbortController(); // document-level listeners, removed in destroy()
  document.addEventListener('fullscreenchange', () => { const on = document.fullscreenElement === root; set('full', icon(on ? 'exit' : 'full'), on ? 'Exit full screen' : 'Full screen'); }, { signal: ac.signal });

  // scrubbing
  const at = e => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  let drag = false, was = false;
  track.addEventListener('pointerdown', e => { drag = true; was = !v.paused; v.pause(); track.setPointerCapture(e.pointerId); v.currentTime = at(e) * (v.duration || 0); paint(); });
  track.addEventListener('pointermove', e => {
    const p = at(e); tip.textContent = fmt(p * (v.duration || 0)); tip.style.left = `${p * 100}%`;
    if (drag) { v.currentTime = p * (v.duration || 0); paint(); }
  });
  const endDrag = () => { if (drag && was) v.play().catch(() => {}); drag = false; };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag); // a system gesture took the pointer: don't stay stuck in scrub mode
  track.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { seek(-5); e.preventDefault(); } if (e.key === 'ArrowRight') { seek(5); e.preventDefault(); }
    if (e.key === 'Home' || e.key === 'End') { v.currentTime = e.key === 'Home' ? 0 : Math.max(0, (v.duration || 0) - .1); paint(); e.preventDefault(); }
  });

  // keyboard shortcuts while the player has focus
  root.addEventListener('keydown', e => {
    if (e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts (Ctrl+F, Cmd+L...) alone
    // Space/Enter on a focused control press that control, not the play/pause shortcut
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest('button, a, input')) return;
    const k = e.key.toLowerCase();
    const map = { ' ': toggle, k: toggle, j: () => seek(-10), l: () => seek(10), arrowleft: () => seek(-5), arrowright: () => seek(5), m: mute, f: full,
      arrowup: () => { v.muted = false; v.volume = Math.min(1, v.volume + .1); }, arrowdown: () => { v.volume = Math.max(0, v.volume - .1); } };
    if (map[k] && !(e.target === track && (k === 'arrowleft' || k === 'arrowright'))) { map[k](); e.preventDefault(); wake(); }
    else if (/^[0-9]$/.test(k) && v.duration) { v.currentTime = v.duration * (+k / 10); }
  });

  // controls hide after a moment of watching without moving
  let idle;
  function wake() { root.classList.add('show'); clearTimeout(idle); idle = setTimeout(() => { if (!v.paused && !drag) root.classList.remove('show'); }, 2600); }
  root.addEventListener('pointermove', wake);
  root.addEventListener('focusin', wake);
  root.classList.add('show');

  if (autoplay) v.play().catch(() => {});
  return { el: root, video: v, pause: () => v.pause(), destroy: () => { ac.abort(); clearTimeout(idle); if (document.pictureInPictureElement === v) document.exitPictureInPicture().catch(() => {}); if (document.fullscreenElement === root) document.exitFullscreen?.().catch(() => {}); v.pause(); v.removeAttribute('src'); v.load(); root.remove(); } };
}
