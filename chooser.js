// The mode chooser: five glowing cards on a mirror floor, each showing a live preview of its mode.
// The selected card steps forward and its colour takes over the scene; entering flies the camera into it.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { soundOn as savedSound, setSound } from './shared/sound.js';
import { governor, disposeComposer } from './shared/perf.js';
import { loadData } from './shared/data.js';

// Name, title and the page's meta follow data.json (profile); the HTML keeps the same text for no-JS, crawlers and offline.
loadData().then(({ profile: p, links }) => {
  const set = (id, v) => { const n = document.getElementById(id); if (n && v) n.textContent = v; };
  set('logoMark', p.name.charAt(0)); set('logoName', p.name); set('logoTitle', p.title);
  document.title = `${p.name} — Choose how to explore`;
  const md = document.querySelector('meta[name="description"]');
  if (md) md.content = md.content.replace(/^[^.]*\.\s*/, `${p.name}, ${p.title}. `);
  const ld = document.getElementById('ld');
  if (ld) try {
    const j = JSON.parse(ld.textContent);
    Object.assign(j, { name: p.name, jobTitle: p.title, sameAs: links.map(l => l.href).filter(h => !/wa\.me/i.test(h)) });
    ld.textContent = JSON.stringify(j);
  } catch {}
}).catch(() => {}); // offline or no data: the static text stays

const MODES = [
  { key: 'classic', name: 'Classic', href: '/classic/', tag: 'Read', color: '#e2e8f0', cta: 'Open the classic site',
    desc: 'The original site. Clean and quick, with everything on one page.', meta: ['One page', 'Fastest', 'Any device'] },
  { key: 'studio', name: 'Studio', href: '/studio/', tag: 'Scroll', color: '#8b5cf6', cta: 'Enter the studio',
    desc: 'Glossy 3D blocks that reshape as you scroll: a helix, a carousel of the work, a wave, my initials.', meta: ['three.js', 'Scroll story', 'Bloom'] },
  { key: 'city', name: 'City', href: '/city/', tag: 'Fly', color: '#fb7185', cta: 'Fly into the city',
    desc: 'Fly over a neon coastal city at sunset. Every district is a chapter: missions, stats, career.', meta: ['Flythrough', 'Minimap', 'Night falls'] },
  { key: 'drive', name: 'Drive', href: '/drive/', tag: 'Play', color: '#22d3ee', cta: 'Start driving',
    desc: 'Take the car around a small island and drive into a zone to open it. Keyboard or touch, skip any time.', meta: ['Playable', 'Touch controls', 'Skip option'] },
  { key: 'film', name: 'Film', href: '/film/', tag: 'Watch', color: '#fbbf24', cta: 'Roll the film',
    desc: 'Sit back. The whole portfolio plays by itself as a film, with a score if you want one.', meta: ['About 17 min', 'Hands free', 'Sound optional'] },
];
const $ = s => document.querySelector(s);
// The mode links in index.html work on their own; without GSAP (CDN down) leave them as a plain list.
if (!window.gsap) {
  document.documentElement.classList.add('nogl', 'js-ready'); document.body.classList.add('nogl'); $('#intro')?.remove();
  const b = $('#snd'), paint = () => { const on = savedSound(); b.textContent = on ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', String(on)); };
  b?.addEventListener('click', () => { setSound(!savedSound()); paint(); }); if (b) paint(); // the site-wide setting still works
  throw new Error('GSAP did not load: showing the plain list of modes');
}
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
// `mobile` is the device (touch or a small screen: lighter rendering); `narrow()` is the layout (same breakpoint
// as the CSS: title at the bottom, cards centred), which can change with resize or rotation.
const mobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const narrowMQ = matchMedia('(max-width: 820px)'), narrow = () => narrowMQ.matches;
// Returning visitors get their last mode preselected; a first visit always starts on Classic.
const LAST = 'mbf-mode';
let saved = -1; try { saved = MODES.findIndex(m => m.key === localStorage.getItem(LAST)); } catch {}
let sel = Math.max(0, saved), entering = false, begun = false;

/* ---------- menu sounds: a short tick per move and a whoosh on enter, made in WebAudio ---------- */
let ac = null, soundOn = savedSound();
const audio = () => { try { ac ||= new AudioContext(); if (ac.state === 'suspended') ac.resume(); } catch {} return ac; };
function tick(f = 1) {
  if (!soundOn || !audio()) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(760 * f * (.92 + Math.random() * .16), t); o.frequency.exponentialRampToValueAtTime(380 * f, t + .09);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.07, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .12);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .14);
}
function whoosh() {
  if (!soundOn || !audio()) return;
  const t = ac.currentTime, len = 1.3, buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf; bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(4200, t + 1.1);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .8); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  src.connect(bp).connect(g).connect(ac.destination); src.start(t);
}
const sndBtn = document.getElementById('snd');
const introSnd = document.getElementById('introSnd');
const paintSnd = () => { for (const b of [sndBtn, introSnd]) { if (!b) continue; b.textContent = soundOn ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', String(soundOn)); } };
introSnd?.addEventListener('click', e => { e.stopPropagation(); soundOn = !soundOn; setSound(soundOn); paintSnd(); tick(1.3); });
sndBtn.addEventListener('click', () => { soundOn = !soundOn; setSound(soundOn); paintSnd(); tick(1.3); });
paintSnd();

// titles settle through a short scramble of random glyphs
const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&*+/<>';
function scramble(el, text) { // el is the aria-hidden glyph span; the real name sits in #titleName
  if (reduce) { el.textContent = text; return; }
  el.innerHTML = [...text].map(c => `<span class="ch">${c}</span>`).join('');
  const chs = [...el.children], t0 = performance.now();
  const run = now => {
    let done = true;
    chs.forEach((c, i) => { const end = 160 + i * 70; if (now - t0 < end) { done = false; c.textContent = GLYPHS[Math.random() * GLYPHS.length | 0]; } else c.textContent = text[i]; });
    if (!done) requestAnimationFrame(run);
  };
  requestAnimationFrame(run);
}

/* ---------- HUD ---------- */
// The list items are real links in index.html (no-JS, crawlers, middle-click); here they select first, then enter.
const prefetched = new Set();
function prefetch(m) { // warm the next page once per mode, unless the visitor is saving data
  if (prefetched.has(m.href) || navigator.connection?.saveData) return;
  prefetched.add(m.href);
  const l = document.createElement('link'); l.rel = 'prefetch'; l.href = m.href; document.head.append(l);
}
function hud(first) {
  const m = MODES[sel];
  document.documentElement.style.setProperty('--c', m.color);
  $('#idx').textContent = `0${sel + 1}`;
  $('#tag').textContent = m.tag;
  $('#enter').href = m.href;
  $('#enterText').textContent = m.cta;
  $('#meta').innerHTML = m.meta.map(x => `<span>${x}</span>`).join('');
  document.querySelectorAll('#list a').forEach((b, i) => b.setAttribute('aria-current', String(i === sel)));
  $('#titleName').textContent = m.name;
  const glyphs = $('#titleGlyphs');
  if (first) glyphs.innerHTML = [...m.name].map(c => `<span class="ch">${c}</span>`).join(''); else scramble(glyphs, m.name);
  if (!first) $('#status').textContent = `${m.name}, ${sel + 1} of ${MODES.length}. ${m.tag}.`; // announced once per change
  const resume = $('#resume');
  resume.hidden = saved < 0 || sel !== saved;
  if (!resume.hidden) resume.innerHTML = `Continue: <b>${MODES[saved].name}</b>`;
  $('#desc').textContent = m.desc;
  if (!reduce && !first) {
    gsap.fromTo('#title .ch', { yPercent: 110, rotateX: -80, opacity: 0 }, { yPercent: 0, rotateX: 0, opacity: 1, duration: .8, ease: 'expo.out', stagger: .035 });
    gsap.fromTo(['#desc', '#meta', '#enter'], { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .6, ease: 'power3.out', stagger: .06, delay: .1 });
  }
}
function select(i) {
  i = (i + MODES.length) % MODES.length;
  if (i === sel || entering) return;
  sel = i; hud(); tick(1 + i * .06); prefetch(MODES[i]);
  if (fx) gsap.fromTo(fx.uniforms.uShift, { value: .028 }, { value: .0025, duration: .9, ease: 'expo.out' });
}
function enter(i = sel) {
  if (entering) return;
  if (i !== sel) { select(i); return; }
  entering = true;
  const m = MODES[sel];
  try { localStorage.setItem(LAST, m.key); } catch {}
  if (!gl || reduce) { location.href = m.href; return; }
  const c = cards[sel].group.position;
  whoosh();
  if (fx) gsap.to(fx.uniforms.uShift, { value: .14, duration: 1.1, ease: 'expo.in' });
  gsap.timeline({ onComplete: () => { location.href = m.href; } })
    .to(camPos, { x: c.x, y: c.y, z: c.z + 2.4, duration: 1.1, ease: 'expo.in' }, 0)
    .to(camLook, { x: c.x, y: c.y, z: c.z, duration: 1.1, ease: 'expo.in' }, 0)
    .to('.hud, .top', { opacity: 0, duration: .4 }, 0)
    .to('#flash', { opacity: 1, duration: .35, ease: 'power2.in' }, .8);
}
// ctrl/cmd/shift-click (and middle-click, which fires no click) open the link the browser's way
const plain = e => !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button);
$('#list').addEventListener('click', e => {
  const a = e.target.closest('a[data-i]'); if (!a || !plain(e)) return;
  const i = +a.dataset.i;
  if (!gl) { try { localStorage.setItem(LAST, MODES[i].key); } catch {} return; } // no 3D: the link just navigates
  e.preventDefault();
  i === sel ? enter() : select(i);
});
$('#enter').addEventListener('click', e => { if (!plain(e)) return; e.preventDefault(); enter(); });
addEventListener('keydown', e => {
  if (!begun || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { select(sel + 1); e.preventDefault(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { select(sel - 1); e.preventDefault(); }
  else if (e.key === 'Enter' && !e.target.closest('a, button')) enter();
  else if (/^[1-5]$/.test(e.key)) select(+e.key - 1);
});
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
hud(true);

/* ---------- live previews, drawn in 2D onto each card ---------- */
const CW = 512, CH = 720; // the drawing space; on mobile the canvases are half size (256x360) and the context is scaled
const CS = mobile ? .5 : 1;
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
const blocks = Array.from({ length: 60 }, () => ({ a: rnd() * 6.28, r: .12 + rnd() * .3, y: rnd() * 2 - 1, s: .05 + rnd() * .06, hue: [262, 240, 190, 160][rnd() * 4 | 0] }));
const towers = Array.from({ length: 24 }, (_, i) => ({ x: i / 24, w: .04 + rnd() * .05, h: .1 + rnd() * .32, lit: rnd() }));
const dust = Array.from({ length: 40 }, () => ({ x: rnd(), y: rnd(), s: rnd() }));
const ART = {
  classic(x, t) {
    x.fillStyle = '#0b0d14'; x.fillRect(0, 0, CW, CH);
    const g = x.createRadialGradient(CW * .2, 0, 0, CW * .2, 0, CW); g.addColorStop(0, 'rgba(124,58,237,.35)'); g.addColorStop(1, 'transparent'); x.fillStyle = g; x.fillRect(0, 0, CW, CH);
    x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(0, 0, CW, 44);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(22 + i * 18, 22, 5, 0, 7); x.fill(); });
    const sc = (t * 26) % 380;
    x.save(); x.beginPath(); x.rect(0, 44, CW, CH - 44); x.clip(); x.translate(0, -sc);
    const gr = x.createLinearGradient(40, 0, 400, 0); gr.addColorStop(0, '#a78bfa'); gr.addColorStop(.5, '#22d3ee'); gr.addColorStop(1, '#34d399');
    x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(40, 110, 300, 34); x.fillStyle = gr; x.fillRect(40, 156, 380, 34); x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(40, 202, 240, 34);
    x.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 3; i++) x.fillRect(40, 262 + i * 18, 400 - i * 70, 8);
    x.fillStyle = gr; x.beginPath(); x.roundRect(40, 334, 130, 40, 20); x.fill();
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) {
      const px = 40 + c * 222, py = 420 + r * 190;
      x.fillStyle = 'rgba(255,255,255,.05)'; x.beginPath(); x.roundRect(px, py, 208, 170, 14); x.fill();
      x.fillStyle = `hsla(${200 + r * 30 + c * 20},70%,60%,.5)`; x.beginPath(); x.roundRect(px + 10, py + 10, 188, 96, 9); x.fill();
      x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(px + 12, py + 122, 120, 9); x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(px + 12, py + 142, 160, 7);
    }
    x.restore();
  },
  studio(x, t) {
    x.fillStyle = '#07080f'; x.fillRect(0, 0, CW, CH);
    const g = x.createRadialGradient(CW / 2, CH / 2, 0, CW / 2, CH / 2, CW * .7); g.addColorStop(0, 'rgba(124,58,237,.45)'); g.addColorStop(1, 'transparent'); x.fillStyle = g; x.fillRect(0, 0, CW, CH);
    const list = blocks.map(b => { const ang = b.a + t * .5, z = Math.sin(ang); return { b, px: CW / 2 + Math.cos(ang) * b.r * CW * 1.1, py: CH / 2 + b.y * CH * .36 + Math.sin(t + b.a) * 8, z }; }).sort((p, q) => p.z - q.z);
    for (const { b, px, py, z } of list) {
      const s = b.s * CW * (.7 + z * .3);
      x.save(); x.translate(px, py); x.rotate(t * .6 + b.a); x.globalAlpha = .5 + z * .4;
      x.fillStyle = `hsl(${b.hue} 80% ${55 + z * 15}%)`; x.beginPath(); x.roundRect(-s / 2, -s / 2, s, s, s * .22); x.fill();
      x.fillStyle = 'rgba(255,255,255,.4)'; x.beginPath(); x.roundRect(-s / 2 + s * .12, -s / 2 + s * .1, s * .5, s * .16, s * .08); x.fill(); x.restore();
    }
    x.globalAlpha = 1;
  },
  city(x, t) {
    const hz = CH * .6;
    const sky = x.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#12062a'); sky.addColorStop(.5, '#6d1b5a'); sky.addColorStop(1, '#ff7a3d'); x.fillStyle = sky; x.fillRect(0, 0, CW, hz);
    const sr = CW * .3, sy = hz - sr * .2; const sg = x.createLinearGradient(0, sy - sr, 0, sy + sr * .2); sg.addColorStop(0, '#ffe27a'); sg.addColorStop(1, '#ff3d7f');
    x.save(); x.beginPath(); x.arc(CW / 2, sy, sr, 0, 7); x.clip(); x.fillStyle = sg; x.fillRect(0, 0, CW, CH);
    x.fillStyle = '#6d1b5a'; for (let i = 0; i < 7; i++) { const yy = sy - sr * .45 + i * sr * .14 + ((t * 8) % (sr * .14)); x.fillRect(0, yy, CW, 2 + i * 1.6); } x.restore();
    const off = (t * .025) % 1;
    for (let k = 0; k < 2; k++) for (const tw of towers) {
      const px = (tw.x - off + k) * CW, th = tw.h * CH, w = tw.w * CW;
      if (px > CW || px + w < 0) continue;
      x.fillStyle = '#12071f'; x.fillRect(px, hz - th, w, th);
      x.fillStyle = tw.lit > .5 ? 'rgba(255,200,120,.85)' : 'rgba(34,211,238,.75)';
      for (let yy = hz - th + 8; yy < hz - 6; yy += 11) for (let xx = px + 4; xx < px + w - 4; xx += 7) if (((xx * 7 + yy * 3) | 0) % 5 < 2) x.fillRect(xx, yy, 3, 4);
    }
    const sea = x.createLinearGradient(0, hz, 0, CH); sea.addColorStop(0, '#3b0f4a'); sea.addColorStop(1, '#07030f'); x.fillStyle = sea; x.fillRect(0, hz, CW, CH - hz);
    x.strokeStyle = 'rgba(255,140,80,.6)'; x.lineWidth = 3;
    for (let i = 0; i < 9; i++) { const yy = hz + 10 + i * i * 4.5 + Math.sin(t * 2 + i) * 2, hw = CW * (.08 + i * .03); x.beginPath(); x.moveTo(CW / 2 - hw, yy); x.lineTo(CW / 2 + hw, yy); x.stroke(); }
  },
  drive(x, t) {
    const hz = CH * .38;
    const sky = x.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#04101f'); sky.addColorStop(1, '#1d5a78'); x.fillStyle = sky; x.fillRect(0, 0, CW, hz);
    x.fillStyle = '#0b2b2a'; x.beginPath(); x.moveTo(0, hz); for (let i = 0; i <= 8; i++) x.lineTo(i * CW / 8, hz - 20 - Math.sin(i * 1.7) * 16); x.lineTo(CW, hz); x.fill();
    x.fillStyle = '#081510'; x.fillRect(0, hz, CW, CH - hz);
    const cx = CW / 2 + Math.sin(t * .7) * CW * .12;
    x.fillStyle = '#1a1d26'; x.beginPath(); x.moveTo(CW / 2 - 8, hz); x.lineTo(CW / 2 + 8, hz); x.lineTo(cx + CW * .7, CH); x.lineTo(cx - CW * .7, CH); x.fill();
    for (let i = 0; i < 12; i++) { const p = ((i / 12) + t * .55) % 1, y = hz + (CH - hz) * p * p, ww = 3 + p * 12, xx = CW / 2 + (cx - CW / 2) * p * p; x.fillStyle = 'rgba(255,220,120,.9)'; x.fillRect(xx - ww / 2, y, ww, 5 + p * 26); }
    for (let i = 0; i < 8; i++) { const p = ((i / 8) + t * .55) % 1, y = hz + (CH - hz) * p * p, s = 1 + p * 4; for (const side of [-1, 1]) { const xx = CW / 2 + (cx - CW / 2) * p * p + side * (CW * .05 + p * p * CW * .8); x.fillStyle = '#071410'; x.fillRect(xx - s, y - 34 * s, s * 2, 34 * s); x.fillStyle = 'rgba(34,211,238,.95)'; x.beginPath(); x.arc(xx, y - 34 * s, 3 * s, 0, 7); x.fill(); } }
    const carX = CW / 2 + Math.sin(t * .7 + .6) * CW * .05, carY = CH * .8, cw = CW * .36, ch = CH * .09;
    x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.ellipse(carX, carY + ch * .6, cw * .6, ch * .22, 0, 0, 7); x.fill();
    x.fillStyle = '#e11d74'; x.beginPath(); x.roundRect(carX - cw / 2, carY - ch * .3, cw, ch * .75, 10); x.fill();
    x.fillStyle = '#9d174d'; x.beginPath(); x.roundRect(carX - cw * .32, carY - ch * .8, cw * .64, ch * .55, 10); x.fill();
    x.fillStyle = 'rgba(103,232,249,.75)'; x.beginPath(); x.roundRect(carX - cw * .27, carY - ch * .72, cw * .54, ch * .36, 6); x.fill();
    x.fillStyle = '#ff3d5a'; x.fillRect(carX - cw * .46, carY - ch * .12, cw * .15, ch * .16); x.fillRect(carX + cw * .31, carY - ch * .12, cw * .15, ch * .16);
  },
  film(x, t) {
    x.fillStyle = '#050403'; x.fillRect(0, 0, CW, CH);
    // projector beam
    const beam = x.createLinearGradient(0, 0, 0, CH); beam.addColorStop(0, 'rgba(255,214,140,.55)'); beam.addColorStop(1, 'rgba(255,214,140,0)');
    x.fillStyle = beam; x.beginPath(); x.moveTo(CW / 2 - 14, 0); x.lineTo(CW / 2 + 14, 0); x.lineTo(CW * 1.1, CH); x.lineTo(-CW * .1, CH); x.fill();
    for (const d of dust) { const yy = (d.y * CH + t * 20 * (d.s + .3)) % CH, xx = CW / 2 + (d.x - .5) * CW * (yy / CH) * 1.1; x.fillStyle = `rgba(255,230,180,${.2 + d.s * .6})`; x.fillRect(xx, yy, 2, 2); }
    // countdown leader
    const cx = CW / 2, cy = CH * .5, r = CW * .3, n = 3 - (Math.floor(t) % 3), f = t % 1;
    x.strokeStyle = 'rgba(255,235,200,.8)'; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, cy, r * .82, 0, 7); x.stroke();
    x.beginPath(); x.moveTo(cx - r * 1.2, cy); x.lineTo(cx + r * 1.2, cy); x.moveTo(cx, cy - r * 1.2); x.lineTo(cx, cy + r * 1.2); x.stroke();
    x.fillStyle = 'rgba(251,191,36,.35)'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, r * .82, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); x.fill();
    x.fillStyle = '#fff3d6'; x.font = `700 ${r * 1.1}px Georgia, serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), cx, cy + 6);
    // letterbox + sprockets
    x.fillStyle = '#000'; x.fillRect(0, 0, CW, CH * .12); x.fillRect(0, CH * .88, CW, CH * .12);
    x.fillStyle = 'rgba(255,255,255,.18)'; const so = (t * 60) % 40;
    for (let yy = -40 + so; yy < CH; yy += 40) { x.fillRect(10, yy, 14, 22); x.fillRect(CW - 24, yy, 14, 22); }
    if (Math.random() < .12) { x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(rnd() * CW, 0, 2, CH); }
  },
};

/* ---------- three.js scene ---------- */
let gl = true, renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, powerPreference: 'high-performance' });
} catch { gl = false; }
if (!gl) {
  document.documentElement.classList.add('nogl'); document.body.classList.add('nogl');
  $('#intro').remove(); begun = true;
  document.documentElement.classList.add('js-ready');
} else {
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.6 : 1.75));
  renderer.setSize(innerWidth, innerHeight);
  renderer.setClearColor(0x05060a, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
}
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05060a, mobile ? .06 : .05);
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, .1, 100);
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camHome = new THREE.Vector3(), lookHome = new THREE.Vector3();
let spacing = 2.75;
// Camera framing follows the layout: on wide screens the row sits right of centre, leaving the left for the title.
// Re-run on resize and rotation so a phone turned sideways (or a narrowed window) gets the right framing.
function frameLayout() {
  const n = narrow(), shift = n ? 0 : -2.3;
  camera.fov = n ? 48 : 34; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  camHome.set(shift, n ? 1.9 : 1.6, n ? 9.6 : 11.5); lookHome.set(shift, n ? 1.0 : 1.55, 0);
  spacing = n ? 2.55 : 2.75;
  if (entering) return;
  camLook.copy(lookHome); camPos.x = camHome.x; camPos.y = camHome.y;
  if (begun && !gsap.isTweening(camPos)) camPos.z = camHome.z;
}
frameLayout();
camPos.z = camHome.z;

const tex = draw => { const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); return t; };
const roundMask = (w, h, r) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, r); x.fill(); return new THREE.CanvasTexture(c); };
const glowTex = tex(x => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); });
const beamTex = tex(x => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.6, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(255,255,255,.7)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const h = x.createLinearGradient(0, 0, 256, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = h; x.fillRect(0, 0, 256, 256); });
const dotTex = tex(x => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); });

// floor: a mirror dimmed by a dark sheet that is clearer in the middle, plus a faint grid
const FLOOR = 0;
let mirror = null;
if (!mobile && gl) {
  mirror = new Reflector(new THREE.PlaneGeometry(80, 80), { textureWidth: innerWidth * .6, textureHeight: innerHeight * .6, color: 0x8a8aa0 });
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = FLOOR; scene.add(mirror);
}
const sheetMask = tex(x => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, '#9a9a9a'); g.addColorStop(.5, '#e0e0e0'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); });
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, alphaMap: sheetMask, opacity: mobile ? 1 : .94 }));
sheet.rotation.x = -Math.PI / 2; sheet.position.y = FLOOR + .002; scene.add(sheet);
const grid = new THREE.GridHelper(80, 80, 0xffffff, 0xffffff);
grid.material.transparent = true; grid.material.opacity = .045; grid.position.y = FLOOR + .004; scene.add(grid);

// cards
const CARD_W = 2.1, CARD_H = 2.95;
const screenMask = roundMask(256, 360, 22), frameMask = roundMask(256, 360, 26);
const cards = MODES.map((m, i) => {
  const canvas = document.createElement('canvas'); canvas.width = CW * CS; canvas.height = CH * CS;
  const ctx2d = canvas.getContext('2d'); ctx2d.scale(CS, CS);
  // redrawn often, so no mipmaps to rebuild on every upload
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  const group = new THREE.Group();
  const col = new THREE.Color(m.color);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 6.5), new THREE.MeshBasicMaterial({ map: glowTex, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.position.set(0, 0, -.25);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 9), new THREE.MeshBasicMaterial({ map: beamTex, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  beam.position.set(0, 3.2, -.35); beam.rotation.z = Math.PI;
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W + .08, CARD_H + .08), new THREE.MeshBasicMaterial({ color: col, alphaMap: frameMask, transparent: true, opacity: .2, toneMapped: false }));
  frame.position.z = -.01;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W + .08, CARD_H + .08), new THREE.MeshBasicMaterial({ color: 0x0a0b12, alphaMap: frameMask, transparent: true, side: THREE.BackSide }));
  back.position.z = -.012;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W, CARD_H), new THREE.MeshBasicMaterial({ map, alphaMap: screenMask, transparent: true, toneMapped: false }));
  screen.userData.i = i;
  group.add(beam, halo, back, frame, screen);
  group.position.set((i - sel) * 2.7, -4, -2);
  scene.add(group);
  return { m, group, screen, frame, halo, beam, map, ctx2d, col, dim: 1, glow: 0, rise: 0, drawn: false };
});

// floating dust
const N = mobile ? 260 : 700;
const pts = new Float32Array(N * 3), spd = new Float32Array(N);
for (let i = 0; i < N; i++) { pts[i * 3] = (Math.random() - .5) * 26; pts[i * 3 + 1] = Math.random() * 9; pts[i * 3 + 2] = (Math.random() - .5) * 16 - 2; spd[i] = .05 + Math.random() * .15; }
const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
const dustMat = new THREE.PointsMaterial({ size: mobile ? .05 : .04, map: dotTex, transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff });
scene.add(new THREE.Points(dustGeo, dustMat));

// post: bloom on desktop
let composer = null, bloom = null, fx = null;
const FX = {
  uniforms: { tDiffuse: { value: null }, uShift: { value: .0025 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uShift; varying vec2 vUv;
    void main(){
      vec2 d = vUv - .5; float r = dot(d, d);
      vec2 off = d * uShift * (.6 + r * 3.);
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      c *= 1. - smoothstep(.12, .6, r) * .5;
      gl_FragColor = vec4(c, 1.);
    }`,
};
if (gl && !mobile) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .85, .7, .72);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  fx = new ShaderPass(FX); composer.addPass(fx);
}
const onResize = () => {
  if (!gl) return;
  frameLayout();
  renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight);
};
addEventListener('resize', onResize);
addEventListener('orientationchange', () => setTimeout(onResize, 150)); // some phones report the new size late
narrowMQ.addEventListener?.('change', onResize);
// the GPU dropped the context (driver reset, memory pressure on phones): fall back to the plain list of links
// instead of leaving a frozen or black scene that still swallows clicks
if (gl) $('#gl').addEventListener('webglcontextlost', () => {
  if (entering) return; // already flying into a mode: the navigation is on its way
  gl = false; begun = true;
  document.documentElement.classList.add('nogl', 'js-ready'); document.body.classList.add('nogl');
  $('#intro')?.remove(); document.querySelectorAll('.top, .hud').forEach(el => { el.inert = false; });
  gsap.set('.hud, .top, .picker li', { clearProps: 'opacity,transform' });
}, { once: true });

/* ---------- input on the 3D scene ---------- */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), par = { x: 0, y: 0 };
let hover = -1, downX = null, downT = 0;
const pick = e => { ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera); const h = ray.intersectObjects(cards.map(c => c.screen))[0]; return h ? h.object.userData.i : -1; };
const canvasEl = $('#gl');
addEventListener('pointermove', e => {
  par.x = (e.clientX / innerWidth) * 2 - 1; par.y = (e.clientY / innerHeight) * 2 - 1;
  if (e.pointerType === 'mouse' && gl) { hover = pick(e); canvasEl.style.cursor = hover >= 0 ? 'pointer' : ''; }
});
canvasEl.addEventListener('pointerdown', e => { if (e.button !== 0) { downX = null; return; } downX = e.clientX; downT = performance.now(); }); // right/middle clicks don't pick a card
canvasEl.addEventListener('pointercancel', () => { downX = null; }); // a scroll or system gesture took the touch
canvasEl.addEventListener('pointerup', e => {
  if (downX === null) return;
  const dx = e.clientX - downX; downX = null;
  if (Math.abs(dx) > 40) { select(sel + (dx < 0 ? 1 : -1)); return; }
  if (performance.now() - downT < 500) { const i = pick(e); if (i >= 0) enter(i); }
});
let wheelLock = 0;
addEventListener('wheel', e => { if (!begun) return; const now = performance.now(); if (now < wheelLock) return; const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX; if (Math.abs(d) < 12) return; wheelLock = now + 650; select(sel + (d > 0 ? 1 : -1)); }, { passive: true });

/* ---------- frame loop ---------- */
const clock = new THREE.Clock();
let frameN = 0;
// Quality governor (shared/perf.js): caps the frame rate and steps quality down when frames run slow,
// first the mirror floor, then bloom and pixel ratio, so a weak or busy machine is not pushed hard.
// Startup frames (shader compiles, texture uploads) don't count. A small "lite mode" badge shows it happened.
const resize = () => { renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight); };
const gate = governor([
  () => { if (mirror) { scene.remove(mirror); mirror.dispose?.(); mirror = null; } renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); resize(); },
  () => { disposeComposer(composer); composer = null; bloom = null; fx = null; renderer.setPixelRatio(1); resize(); },
], { onStep: () => { $('#lite').hidden = false; } });
function frame(now) {
  if (!gl) return; // context lost: stop the loop (and the preview redraws)
  requestAnimationFrame(frame);
  if (!gate(now)) return;
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime, k = 1 - Math.pow(reduce ? .0001 : .004, dt);
  frameN++;
  cards.forEach((c, i) => {
    const d = i - sel, ad = Math.abs(d), on = d === 0;
    const tx = d * spacing + (on ? 0 : Math.sign(d) * .45), tz = on ? 1.1 : -ad * 1.35, ty = FLOOR + CARD_H / 2 + .12 + (on ? .18 : 0) + (reduce ? 0 : Math.sin(t * .9 + i) * .04);
    const g = c.group, lift = c.rise;
    g.position.x += (tx - g.position.x) * k;
    g.position.y += (ty - 6 * (1 - lift) - g.position.y) * k;
    g.position.z += (tz - g.position.z) * k;
    const ry = -d * .32 + (on ? par.x * .16 : 0), rx = on ? par.y * .07 : 0;
    g.rotation.y += (ry - g.rotation.y) * k; g.rotation.x += (rx - g.rotation.x) * k;
    const s = on ? 1.1 : (hover === i ? .96 : .9) - ad * .06; g.scale.setScalar(g.scale.x + (s - g.scale.x) * k);
    c.dim += ((on ? 1 : hover === i ? .7 : .42 - ad * .08) - c.dim) * k;
    c.glow += ((on ? 1 : 0) - c.glow) * k;
    c.screen.material.color.setScalar(c.dim * .92);
    c.frame.material.opacity = .15 + c.glow * .85;
    c.halo.material.opacity = c.glow * .5;
    c.beam.material.opacity = c.glow * .35;
    // previews redraw at ~30 fps for the selected card, less for its neighbours; cards further away keep their
    // last frame, and with reduced motion every card gets one still frame
    const every = on ? 2 : 4;
    if (!c.drawn || (!reduce && ad <= 1 && frameN % every === i % every)) { ART[c.m.key](c.ctx2d, reduce ? 1.4 : t); c.map.needsUpdate = true; c.drawn = true; }
  });
  // dust drifts up and loops
  const p = dustGeo.attributes.position.array;
  if (!reduce) { for (let i = 0; i < N; i++) { p[i * 3 + 1] += spd[i] * dt; p[i * 3] += Math.sin(t * .3 + i) * .002; if (p[i * 3 + 1] > 9) p[i * 3 + 1] = 0; } dustGeo.attributes.position.needsUpdate = true; }
  dustMat.color.lerp(cards[sel].col, .02);
  // camera with pointer parallax
  if (!entering) {
    camera.position.x += (camHome.x + par.x * (narrow() ? .2 : .55) - camera.position.x) * k * .6;
    camera.position.y += (camHome.y - par.y * .25 - camera.position.y) * k * .6;
    camera.position.z += (camPos.z - camera.position.z) * k * .6;
    camera.lookAt(camLook);
  } else { camera.position.copy(camPos); camera.lookAt(camLook); }
  composer ? composer.render() : renderer.render(scene, camera);
}

if (gl) {
  await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
  // Only now, with the scene built, tell the CSS fail-safe the title screen is handled (if anything above threw,
  // the fail-safe still clears it). If the 6 s fail-safe already hid it (slow CDN), skip the title screen.
  const late = performance.now() > 5800;
  document.documentElement.classList.add('js-ready');
  camPos.z = camHome.z + (reduce ? 0 : 5);
  camera.position.copy(camPos); camera.lookAt(camLook);
  requestAnimationFrame(frame);
  prefetch(MODES[sel]);
  // "Press start" is a real title screen: that one press is the gesture browsers need before they allow audio.
  // Chromium browsers carry it to the next same-site page, so the chosen mode can play sound straight away.
  const begin = () => {
    if (begun) return;
    begun = true;
    removeEventListener('keydown', onKey, true);
    behind.forEach(el => { el.inert = false; });
    setSound(soundOn); audio(); tick(1.5);
    try { sessionStorage.setItem('mbf-started', '1'); } catch {}
    $('#intro').classList.add('gone');
    const tl = gsap.timeline();
    tl.to('#intro', { opacity: 0, duration: reduce ? .2 : .9, ease: 'power2.out', onComplete: () => $('#intro')?.remove() })
      .to(camPos, { z: camHome.z, duration: reduce ? 0 : 2.6, ease: 'expo.out' }, 0);
    cards.forEach((c, i) => tl.to(c, { rise: 1, duration: reduce ? 0 : 1.6, ease: 'expo.out' }, reduce ? 0 : .25 + Math.abs(i - sel) * .12));
    if (!reduce) {
      tl.fromTo('#title .ch', { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1, ease: 'expo.out', stagger: .05 }, .6)
        .fromTo(['.kicker', '#desc', '#meta', '#resume', '#enter', '.picker li', '.keys', '.top'], { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: .8, ease: 'power3.out', stagger: .05 }, .8);
    }
    $('#enter').focus({ preventScroll: true });
  };
  // any key starts, except Tab (moves between the two buttons) and Enter/Space on the sound toggle (toggles it)
  const onKey = e => {
    if (e.key === 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target === introSnd && (e.key === 'Enter' || e.key === ' ')) return;
    // the key that starts only starts: stop it here (window, capture) so the menu's own key handler doesn't also
    // act on it (an arrow would change the mode, Enter with nothing focused would fly straight into Classic)
    e.preventDefault(); e.stopPropagation(); begin();
  };
  // while the title screen is up it is modal: the header and menu behind it are out of the tab order
  const behind = [...document.querySelectorAll('.top, .hud')];
  let seen = false; try { seen = sessionStorage.getItem('mbf-started') === '1'; } catch {}
  if (seen || late) begin(); // already pressed start this visit (or the fail-safe already hid it): skip the title screen
  else {
    addEventListener('keydown', onKey, true);
    behind.forEach(el => { el.inert = true; });
    $('#intro').addEventListener('click', begin);
    $('#introStart').focus({ preventScroll: true });
  }
}
