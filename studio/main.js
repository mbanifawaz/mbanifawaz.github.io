// Munes Bani Fawaz — Studio mode
// One three.js world sits behind the whole page. Scrolling moves it through five chapters, and the same
// glossy blocks fly from one arrangement to the next: a cloud, a double helix, an orbit around a 3D carousel
// of the projects, a rolling floor (that grows into a skyline of the skills), and finally the owner's initials.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadData, esc } from '../shared/data.js';
import { governor } from '../shared/perf.js';
import { LensShader } from '../shared/fx.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { initCase } from '../shared/case.js';
import { renderArchive, renderExperience, renderEducation, renderSkills, renderTestimonials, renderContact } from '../shared/sections.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mq = matchMedia('(max-width: 899.98px)');
let mobile = mq.matches;
const touch = matchMedia('(hover: none), (pointer: coarse)').matches;
document.body.classList.add('loading');

/* ---------------- loading progress ---------------- */
let loadTarget = 0, loadShown = 0;
const setLoad = v => { loadTarget = Math.max(loadTarget, v); };

/* ---------------- content from the live data ---------------- */
let ctx;
try { ctx = await loadData(); } catch (err) {
  console.error(err);
  const small = $('#loader small');
  if (small) small.innerHTML = 'Could not load the portfolio. <a href="" style="text-decoration:underline">Reload</a> or open the <a href="../classic/" style="text-decoration:underline">classic site</a>.';
  $('#loader')?.removeAttribute('aria-hidden'); $('#loader')?.setAttribute('data-error', ''); $('#loader')?.setAttribute('role', 'alert');
  await new Promise(() => {}); // stop here; nothing below can work without the data
}
/* ---------------- the person, from data.profile ----------------
   The HTML keeps the same words as a no-JS / SEO fallback; these overwrite them with whatever data.json says now.
   Runs before the headline reveal and the statement's word split below, so both animate the live text. */
{
  const P = ctx.profile || {};
  const setText = (sel, v) => { const el = $(sel); if (el && v) el.textContent = v; };
  const setHTML = (sel, v) => { const el = $(sel); if (el && v) el.innerHTML = v; };
  if (P.name) document.title = `${P.name} — Studio`;
  setText('.logo i', (P.name || '').trim().charAt(0).toUpperCase());
  setText('.logo span', P.name);
  // the eyebrow keeps its green status dot
  if (P.status) setHTML('#hero .eyebrow', `<i></i>${esc(P.status)}`);
  // headline: the plain lead-in on its own line, the highlight split over two gradient lines, then the tail.
  // A long plain piece is halved at a word break so the nowrap lines stay inside the hero.
  const words = s => String(s || '').split(/\s+/).filter(Boolean);
  // greedy wrap into lines of at most `max` characters (a longer single word gets a line of its own)
  const chunks = (s, max) => words(s).reduce((out, w) => { const l = out.length - 1; if (l >= 0 && (out[l] + ' ' + w).length <= max) out[l] += ' ' + w; else out.push(w); return out; }, []);
  const h = P.headline || {};
  if (h.text) {
    const hw = words(h.highlight), cut = Math.max(1, Math.floor(hw.length / 2));
    let hi = hw.length > 1 ? [hw.slice(0, cut).join(' '), hw.slice(cut).join(' ')] : hw.length ? [hw[0]] : [];
    if (hi.some(l => l.length > 24)) hi = chunks(h.highlight, 24);
    const lines = [
      ...chunks(h.before, 24).map(t => esc(t)),
      ...hi.map(t => `<span class="grad">${esc(t)}</span>`),
      ...chunks(h.after, 24).map(t => esc(t)),
    ];
    if (lines.length) setHTML('#hero h1', lines.map(l => `<span class="ln split">${l}</span>`).join(''));
  }
  if (P.name || P.intro) {
    const who = P.name ? `I'm <b>${esc(P.name)}</b>${P.alias ? `, a.k.a. <b>${esc(P.alias)}</b>` : ''}.` : '';
    setHTML('#hero .lede', [who, esc(P.intro || '')].filter(Boolean).join(' '));
  }
  if (P.statement || P.since) setText('#statement', [P.since ? `Building software since ${P.since}.` : '', P.statement || ''].filter(Boolean).join(' '));
  setText('#about p.small:not(.summary)', [P.now, P.outside].filter(Boolean).join(' '));
  setText('#summary', P.summary || ctx?.raw?.resume?.summary?.description); // the profile summary from data.json
  setText('#contact .cta-sub', P.contactNote);
  setText('#footName', P.name);
}
setLoad(12);

// initCase routes at once, so a deep link (#/p/<slug>) opens the case before the world below exists.
// Listen straight away and check isOpen, so rendering and scrolling stay paused behind it.
let paused = false, lenis = null, introDone = false, vidEl = null, pin = null;
const cs = initCase(ctx);
addEventListener('case:open', () => { paused = true; lenis?.stop(); vidEl?.pause(); });
addEventListener('case:close', () => { paused = false; if (introDone) lenis?.start(); });
if (cs.isOpen) paused = true;

const featured = ctx.featured || [];
// No featured projects: the pinned carousel chapter has nothing to show, so it goes and its links point to the archive.
const hasWork = featured.length > 0;
if (!hasWork) {
  $('#work').hidden = true;
  $$('a[href="#work"]').forEach(a => { if (a.closest('#menu, .sheet')) a.closest('li')?.remove(); else a.setAttribute('href', '#archive'); });
}
// Each featured project tints the lights: its colour from the data if it has one, else one derived from its slug.
const rawItems = ctx.raw?.portfolio?.items || [];
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const projColor = featured.map(p => {
  const c = rawItems[p.index]?.color;
  return c ? new THREE.Color(c) : new THREE.Color().setHSL((hashStr(p.slug) % 360) / 360, .72, .62);
});
const hex = c => '#' + c.getHexString();

{ const cv = String(ctx.cv || '').trim(); if (/^(https?:\/\/|\.{0,2}\/)/i.test(cv)) $('#cvLink').href = cv; else $('#cvLink').hidden = true; }
$('#year').textContent = new Date().getFullYear();
$('#workCount').textContent = `${featured.length} featured of ${ctx.projects.length} projects`;
{
  const top = ctx.skills.filter(s => s && s.name && +s.level >= 85).map(s => String(s.name).replace(/ \(.*\)/, ''));
  let run = top; while (run.length && run.length < 8) run = run.concat(top); // a short list still fills a wide screen
  if (run.length) $('#marquee').innerHTML = [...run, ...run].map(s => `<span>${esc(s)}</span>`).join('');
  else $('.marquee').hidden = true;
}
$('#dots').innerHTML = featured.map((p, i) => `<button type="button" aria-label="${esc(p.title)}" data-i="${i}"></button>`).join('');
// "+" only where the number is a floor (years keep growing), not on exact counts
$('#nums').innerHTML = [
  [ctx.counts.years, `years building software, since ${ctx.profile.since}`, true],
  [ctx.counts.projects, 'projects on this portfolio'],
  [ctx.counts.testimonials, 'recommendations from people I worked with'],
  [ctx.counts.roles, 'roles, from developer to squad lead'],
].map(([n, l, plus]) => `<div class="cell"><div class="n"><span aria-hidden="true"><span data-n="${n}">${n}</span>${plus ? '<em>+</em>' : ''}</span><span class="sr">${n}${plus ? '+' : ''}</span></div><div class="l">${esc(l)}</div></div>`).join('');
renderArchive($('#archiveBox'), ctx, cs);
renderSkills($('#skillsBox'), ctx);
renderExperience($('#xpBox'), ctx);
renderEducation($('#eduBox'), ctx);
renderTestimonials($('#tmBox'), ctx);
renderContact($('#ctBox'), ctx);

/* ---------------- copy email ---------------- */
{
  const btn = $('#copyMail'), label = $('#copyMailLabel'), status = $('#copyStatus');
  if (!ctx.email) btn.closest('.ct-quick').hidden = true;
  else {
    $('#copyMailAddr').textContent = ctx.email;
    let timer = 0;
    btn.addEventListener('click', async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(ctx.email); ok = true; } catch {
        const ta = document.createElement('textarea');
        ta.value = ctx.email; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.append(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch {}
        ta.remove();
      }
      label.textContent = ok ? 'Copied' : 'Copy failed';
      btn.classList.toggle('done', ok);
      status.textContent = ok ? `Email address copied: ${ctx.email}` : `Could not copy. The address is ${ctx.email}`;
      clearTimeout(timer);
      timer = setTimeout(() => { label.textContent = 'Copy email'; btn.classList.remove('done'); status.textContent = ''; }, 1800);
    });
  }
}

/* ---------------- the work caption ---------------- */
let active = -1, settleTimer = 0, lastSaid = -1, capTl = null, activeAt = 0;
// The caption changes many times while the pinned scroll turns the carousel, so screen readers hear
// only where it settles (or the dot they clicked), from a separate live region.
function announce(k = active) {
  clearTimeout(settleTimer);
  if (k === lastSaid || !featured[k]) return;
  lastSaid = k;
  const p = featured[k];
  $('#capLive').textContent = `Project ${k + 1} of ${featured.length}: ${p.title}. ${p.desc}`;
}
function showProject(k) {
  if (k === active || !featured[k]) return;
  active = k; activeAt = performance.now();
  const p = featured[k];
  const set = () => {
    $('#capCat').textContent = `${p.catLabel} · ${k + 1} / ${featured.length}`;
    $('#capTitle').textContent = p.title;
    $('#capDesc').textContent = p.desc;
    $('#capStack').innerHTML = p.stack.slice(0, 4).map(s => `<span>${esc(s)}</span>`).join('');
  };
  $$('#dots button').forEach((d, i) => { d.classList.toggle('on', i === k); if (i === k) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
  $('#caption').style.setProperty('--pc', hex(projColor[k]));
  capTl?.kill();
  if (window.gsap && !reduce) capTl = gsap.timeline().to('#caption', { opacity: 0, y: 14, duration: .18, overwrite: true }).add(set).to('#caption', { opacity: 1, y: 0, duration: .45, ease: 'power3.out' });
  else set();
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => announce(k), 700);
}
showProject(0);
clearTimeout(settleTimer); // no announcement on load
$('#capLink').addEventListener('click', () => { if (featured[active]) cs.open(featured[active].slug, featured); });

/* ---------------- small-screen menu ---------------- */
const menuBtn = $('#menuBtn'), sheet = $('#sheet');
const sheetOpen = () => sheet.classList.contains('open');
function setSheet(open, refocus = false) {
  sheet.classList.toggle('open', open);
  sheet.inert = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  if (open) sheet.querySelector('a')?.focus({ preventScroll: true });
  else if (refocus) menuBtn.focus({ preventScroll: true });
}
menuBtn.addEventListener('click', () => setSheet(!sheetOpen()));
sheet.addEventListener('focusout', e => { if (sheetOpen() && e.relatedTarget && !sheet.contains(e.relatedTarget) && !menuBtn.contains(e.relatedTarget)) setSheet(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen()) setSheet(false, true); });
document.addEventListener('pointerdown', e => { if (sheetOpen() && !sheet.contains(e.target) && !menuBtn.contains(e.target)) setSheet(false); });

// In-page links glide with Lenis; "#" (placeholders) and "#/p/…" (case routes) are left alone.
// #work is pinned: once scrolled past, the element sits at the END of its pin, so it goes to the pin's start.
// Focus follows to the section so keyboard and screen-reader users land where the page went.
function goTo(href, smooth = true) {
  const el = document.getElementById(href.slice(1));
  if (!el) return false;
  const top = href === '#work' && pin ? pin.start : null;
  if (lenis) lenis.scrollTo(top ?? el, smooth ? { duration: 1.8, easing: t => 1 - Math.pow(1 - t, 4) } : { immediate: true });
  else if (top !== null) scrollTo({ top, behavior: 'instant' });
  else el.scrollIntoView();
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  return true;
}
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || a.closest('.cs')) return;
  const href = a.getAttribute('href');
  if (href === '#' || href.startsWith('#/')) return;
  if (sheetOpen()) setSheet(false);
  if (!lenis && !(href === '#work' && pin)) return; // reduced motion or no Lenis: the browser's own jump
  if (goTo(href)) e.preventDefault();
});

/* ---------------- renderer, scene, light ---------------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let govLevel = 0;
const pixelRatio = () => Math.min(devicePixelRatio, govLevel >= 2 ? 1 : govLevel >= 1 ? 1.15 : mobile ? 1.25 : 1.5);
renderer.setPixelRatio(pixelRatio());
renderer.setClearColor(0x05060a, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05060a, .045);
// The environment map lives only on the GPU (a PMREM render target), so a lost-and-restored context needs a new one.
let envRT = null;
function makeEnv() {
  envRT?.dispose(); // the whole render target (texture.dispose() alone leaves its framebuffer behind)
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  envRT = pmrem.fromScene(room, .04);
  scene.environment = envRT.texture;
  room.dispose?.(); pmrem.dispose();
}
makeEnv();
// Phones drop the WebGL context under memory pressure (or after a long time in the background). three.js
// re-uploads meshes and textures on restore; we stop drawing meanwhile and rebuild the GPU-only pieces.
let glLost = false;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); glLost = true; vidEl?.pause(); });
canvas.addEventListener('webglcontextrestored', () => { glLost = false; makeEnv(); resize(true); dirty = true; });

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, .1, 100);
camera.position.set(0, 0, 10);
const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

scene.add(new THREE.AmbientLight(0xffffff, .25));
const keyL = new THREE.DirectionalLight(0xffffff, 1.4); keyL.position.set(3, 5, 6); scene.add(keyL);
const baseViolet = new THREE.Color(0x8b5cf6), baseCyan = new THREE.Color(0x22d3ee);
const violetL = new THREE.PointLight(baseViolet.clone(), 60, 30); violetL.position.set(-5, 3, 4); scene.add(violetL);
const cyanL = new THREE.PointLight(baseCyan.clone(), 50, 30); cyanL.position.set(5, -2, 5); scene.add(cyanL);
const greenL = new THREE.PointLight(0x34d399, 20, 25); greenL.position.set(0, -4, 2); scene.add(greenL);

/* ---------------- the blocks ---------------- */
// Allocated for the desktop count; phones draw fewer (blocks.count), so crossing the breakpoint needs no rebuild.
const NMAX = 230, NMOB = 120;
let N = mobile ? NMOB : NMAX;
const blocks = new THREE.InstancedMesh(
  new RoundedBoxGeometry(1, 1, 1, 3, .16),
  new THREE.MeshPhysicalMaterial({ roughness: .22, metalness: .12, clearcoat: 1, clearcoatRoughness: .08, iridescence: .45, iridescenceIOR: 1.3, envMapIntensity: 1.1 }),
  NMAX
);
blocks.count = N;
// the blocks travel across the whole scene between chapters; a bounding sphere computed once would cull them all
blocks.frustumCulled = false;
blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
const palette = ['#8b5cf6', '#6366f1', '#818cf8', '#22d3ee', '#34d399', '#e9e7ff', '#161a2b', '#161a2b', '#0f1220'];
const R = [];
const rv = (a, b) => a + Math.random() * (b - a);
const tmpC = new THREE.Color();
for (let i = 0; i < NMAX; i++) {
  blocks.setColorAt(i, tmpC.set(palette[i % palette.length]));
  R.push({
    a: Math.random(),
    s: rv(.55, 1),
    rot: new THREE.Vector3(rv(0, 6.28), rv(0, 6.28), rv(0, 6.28)),
    spin: new THREE.Vector3(rv(-.5, .5), rv(-.5, .5), 0),
    lift: new THREE.Vector3(rv(-1, 1), rv(-.2, 1), rv(-1, 1)).normalize().multiplyScalar(rv(1, 2.6)),
    cloud: (() => { const v = new THREE.Vector3(rv(-1, 1), rv(-1, 1), rv(-1, 1)); while (v.length() > 1) v.set(rv(-1, 1), rv(-1, 1), rv(-1, 1)); return v.multiplyScalar(2.5); })(),
  });
}
blocks.instanceColor.needsUpdate = true;
scene.add(blocks);
// pointer scatter: each block has a springy offset that the pointer pushes and that pulls it home again
const D = new Float32Array(NMAX * 3), V = new Float32Array(NMAX * 3);
const STIFF = 18, DAMP = 5.5;

// The last chapter: positions sampled from the initials (profile.initials, "MBF") drawn on a small canvas.
// The font shrinks to fit, so 2–4 letters (or more) all land inside the same span.
const letterP = Array.from({ length: NMAX }, () => new THREE.Vector3());
let letterS = .3;
function buildLetters() {
  const W = 240, H = 90, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const mark = String(ctx.profile?.initials || 'MBF').trim() || 'MBF';
  let fs = 84;
  x.font = `800 ${fs}px Geist, Inter, sans-serif`;
  const tw = x.measureText(mark).width, fit = W * .94;
  if (tw > fit) { fs = Math.max(20, Math.floor(fs * fit / tw)); x.font = `800 ${fs}px Geist, Inter, sans-serif`; }
  x.fillText(mark, W / 2, H / 2 + 4 * fs / 84);
  const d = x.getImageData(0, 0, W, H).data;
  let pts = [], step = 7;
  for (; step >= 2; step--) {
    pts = [];
    for (let py = 0; py < H; py += step) for (let px = 0; px < W; px += step) if (d[(py * W + px) * 4 + 3] > 140) pts.push([px, py]);
    if (pts.length >= N) break;
  }
  step = Math.max(step, 2); // no break: the loop ends at 1, but the points were sampled every 2px
  const span = mobile ? 6.2 : 9, f = span / W;
  letterS = step * f * .86;
  for (let i = 0; i < N; i++) {
    const [px, py] = pts[Math.floor(i * pts.length / N)] || [W / 2, H / 2];
    letterP[i].set((px - W / 2) * f, -(py - H / 2) * f + (mobile ? 2.1 : 1.35), 0);
  }
}

/* ---------------- layout parameters (recomputed when crossing the 900px breakpoint) ---------------- */
let heroX, heroS = 1, heroY, sideX, cols, rows, cardW, cardH, ringR, carY;
const camK = Array.from({ length: 5 }, () => [new THREE.Vector3(), new THREE.Vector3()]);
let colLvl = [];
// Wide, short windows: the headline runs far to the right, so the hero cloud moves right and shrinks a little
// to stay clear of it (1.6:1 and narrower keep the original place and size).
function heroFit() {
  if (mobile) { heroX = 0; heroS = 1; return; }
  const a = innerWidth / Math.max(1, innerHeight); // the camera's aspect may not be updated yet on the first call
  const x = 3.9 + Math.max(0, a - 1.6) * 1.6, sc = 1 - Math.max(0, a - 1.6) * .5;
  heroX = Number.isFinite(x) ? Math.min(x, 5.2) : 3.9;   // never let a bad value hide every block
  heroS = Number.isFinite(sc) ? clamp(sc, .8, 1) : 1;
}
function layoutParams() {
  heroFit(); heroY = mobile ? 1.6 : .15; sideX = mobile ? 0 : 3.3;
  cols = Math.ceil(Math.sqrt(N * 1.6)); rows = Math.ceil(N / cols);
  ringR = mobile ? 3.7 : 5.1; carY = mobile ? .8 : .25;
  // up to ~9 cards keep their size; more shrink so neighbours on the ring don't overlap
  const nf = featured.length, fit = nf >= 3 ? ringR * 2 * Math.sin(Math.PI / nf) / .93 : Infinity;
  cardW = Math.min(mobile ? 2.7 : 3.5, fit); cardH = cardW * .625;
  const zM = mobile ? 1.45 : 1;
  // camera path, one stop per chapter
  camK[0][0].set(0, 0, 10 * zM); camK[0][1].set(0, 0, 0);
  camK[1][0].set(0, .4, 10.5 * zM); camK[1][1].set(0, 0, 0);
  camK[2][0].set(0, 1.1, 9.4 * zM); camK[2][1].set(0, -.15, -2);
  camK[3][0].set(0, 4.6, 8.6 * zM); camK[3][1].set(0, -2, -2);
  camK[4][0].set(0, 0, 10.5 * zM); camK[4][1].set(0, .7, 0);
  // no Work chapter: its stage doubles up with About, so it keeps About's camera
  if (!hasWork) { camK[2][0].copy(camK[1][0]); camK[2][1].copy(camK[1][1]); }
  // the floor's skyline: one skill level per column, highest in the middle, falling off to the sides
  const lv = ctx.skills.map(s => (+s.level || 0) / 100).sort((a, b) => b - a);
  const mid = (cols - 1) / 2, order = [...Array(cols).keys()].sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  colLvl = new Array(cols).fill(.5);
  if (lv.length) order.forEach((c, j) => { colLvl[c] = lv[j % lv.length]; });
}
layoutParams();
buildLetters();

// Each layout writes instance i's place at time t into o.p, its size (o.s), vertical stretch (o.sy) and tumble (o.tum).
let skillMix = 0;
const layouts = [
  (i, t, o) => { const r = R[i]; o.p.copy(r.cloud).multiplyScalar(heroS); o.p.x += heroX; o.p.y += heroY + Math.sin(t * .6 + i) * .08; o.s = (.32 + r.s * .42) * heroS; o.sy = 1; o.tum = 1; },
  (i, t, o) => { const k = i / N, a = k * Math.PI * 7 + t * .45 + (i % 2) * Math.PI; o.p.set(Math.cos(a) * 1.75 + sideX, (k - .5) * 8.4, Math.sin(a) * 1.75 - (mobile ? 3 : 0)); o.s = .34; o.sy = 1; o.tum = 0; },
  (i, t, o) => { const r = R[i], a = i / N * Math.PI * 2 + t * .06, rr = 7.4 + (r.a - .5) * 1.4; o.p.set(Math.cos(a) * rr, -2.9 + Math.sin(i * 1.7) * .3 + Math.sin(t + i) * .08, Math.sin(a) * rr - 2); o.s = .2 + r.s * .14; o.sy = 1; o.tum = .4; },
  (i, t, o) => {
    const cx = i % cols, cz = (i / cols) | 0, x = (cx - (cols - 1) / 2) * .95, z = (cz - (rows - 1) / 2) * .95 - 2;
    const wave = Math.sin(x * .7 + t * 1.3) * .35 + Math.cos(z * .9 + t) * .25;
    let sy = 1;
    if (skillMix > 0) { // the back rows stand tallest so the front ones don't hide them
      const h = colLvl[cx] * (1 - .6 * cz / Math.max(1, rows - 1)) * (1 + .04 * Math.sin(t * 1.4 + cx * .6));
      sy = 1 + skillMix * h * 3.6;
    }
    o.p.set(x, -2.4 + wave * (1 - skillMix) + .3 * (sy - 1), z); o.s = .6; o.sy = sy; o.tum = 0;
  },
  (i, t, o) => { o.p.copy(letterP[i]); o.p.y += Math.sin(t * 1.5 + i * .3) * .03; o.s = letterS; o.sy = 1; o.tum = 0; },
];
// no Work chapter: About counts twice toward the stage, so the ring stays the helix instead of showing an empty carousel
if (!hasWork) layouts[2] = layouts[1];

/* ---------------- the project carousel ---------------- */
const carousel = new THREE.Group();
carousel.position.set(0, .25, -2);
scene.add(carousel);
const roundTex = (() => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 200;
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 320, 200); x.fillStyle = '#fff';
  x.beginPath(); x.roundRect(0, 0, 320, 200, 18); x.fill();
  return new THREE.CanvasTexture(c);
})();
// cover-fit a texture of w×h onto the card (always 1.6:1)
function fitTex(tex, w, h) {
  const ia = w / h, pa = 1 / .625;
  if (ia > pa) { tex.repeat.set(pa / ia, 1); tex.offset.set((1 - pa / ia) / 2, 0); } else { tex.repeat.set(1, ia / pa); tex.offset.set(0, (1 - ia / pa) / 2); }
}
const manager = new THREE.LoadingManager();
manager.onProgress = (_, done, total) => setLoad(12 + 80 * done / total);
const loader = new THREE.TextureLoader(manager);
let dirty = true;
const cards = featured.map((p, i) => {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaMap: roundTex, side: THREE.DoubleSide, opacity: 0, color: 0xcfcfd4 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  // no title under the cards: the caption is the one title system (a second one read as a duplicate)
  m.userData = { th: 0, i, poster: null };
  if (p.poster) loader.load(p.poster, tex => {
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    fitTex(tex, tex.image.width, tex.image.height);
    m.userData.poster = tex;
    if (!mat.map) { mat.map = tex; mat.needsUpdate = true; }
    dirty = true;
  });
  carousel.add(m);
  return m;
});
function placeCards() {
  for (const c of cards) {
    const th = c.userData.i / featured.length * Math.PI * 2;
    c.userData.th = th;
    c.geometry.dispose(); c.geometry = new THREE.PlaneGeometry(cardW, cardH);
    c.position.set(Math.sin(th) * ringR, 0, Math.cos(th) * ringR);
    c.rotation.y = th;
  }
}
placeCards();

// The front card plays its project's film: one shared <video> and VideoTexture, swapped to whichever
// featured project is in front (posters for the rest). Paused whenever the carousel isn't on screen.
vidEl = document.createElement('video');
vidEl.crossOrigin = 'anonymous'; // a film on another host would otherwise taint the WebGL upload
vidEl.muted = vidEl.defaultMuted = true; vidEl.loop = true; vidEl.playsInline = true; vidEl.preload = 'none';
vidEl.setAttribute('muted', ''); vidEl.setAttribute('playsinline', '');
const vidTex = new THREE.VideoTexture(vidEl); vidTex.colorSpace = THREE.SRGBColorSpace;
let vidFor = -1, vidReady = false, vidRetryAt = 0, vidAsk = false;
const vidBad = new Set(); // films that failed to load: their cards keep the poster
vidEl.addEventListener('loadeddata', () => { fitTex(vidTex, vidEl.videoWidth || 16, vidEl.videoHeight || 9); vidReady = true; dirty = true; });
vidEl.addEventListener('error', () => { if (vidFor >= 0 && vidEl.getAttribute('src')) vidBad.add(vidFor); vidReady = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) vidEl.pause(); });
const videoOf = p => p?.video || p?.versions?.find(v => v.video)?.video || '';
const videoAllowed = () => !reduce && !(mobile && govLevel >= 1);
function syncVideo(on, now) {
  const src = videoOf(featured[active]);
  const want = on && !!src && videoAllowed() && !vidBad.has(active);
  // scrolling through the carousel passes many projects: load a film only once one has stayed in front a moment
  if (want && vidFor !== active && now - activeAt > 350) { vidFor = active; vidReady = false; vidEl.src = src; }
  const live = want && vidFor === active;
  if (live) {
    if (vidEl.paused && !vidAsk && now > vidRetryAt) { // play() resolves only once the film starts: don't ask again every frame
      vidAsk = true;
      // AbortError: the src was swapped, ask again at once
      vidEl.play().catch(err => { if (err?.name !== 'AbortError') vidRetryAt = performance.now() + 4000; }).finally(() => { vidAsk = false; });
    }
  }
  else if (!vidEl.paused) vidEl.pause();
  for (const c of cards) {
    const m = live && vidReady && c.userData.i === vidFor ? vidTex : c.userData.poster;
    if (c.material.map !== m) { c.material.map = m; c.material.needsUpdate = true; }
  }
}

/* ---------------- post-processing ---------------- */
let composer = null, lens = null, scrollVel = 0;
let vw = canvas.clientWidth || innerWidth, vh = canvas.clientHeight || innerHeight;
function makeComposer() {
  if (composer || mobile || govLevel >= 2) return;
  // renderer antialiasing doesn't reach inside the composer: at full quality give it a multisampled target instead
  const rt = govLevel === 0 ? new THREE.WebGLRenderTarget(vw, vh, { type: THREE.HalfFloatType, samples: 4 }) : undefined;
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(vw, vh), .5, .55, .82));
  composer.addPass(new OutputPass());
  lens = new ShaderPass(LensShader); composer.addPass(lens);
  composer.setSize(vw, vh);
}
function dropComposer() {
  if (!composer) return;
  for (const p of composer.passes) p.dispose?.();
  composer.dispose();
  composer = null; lens = null;
}
// The canvas is 100lvh tall, so a phone's address bar showing or hiding doesn't resize it; on touch screens
// a height-only change under 150px is ignored anyway, so scrolling never re-allocates the buffers.
function resize(force = false) {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  // browser zoom or a move to a screen with another density changes devicePixelRatio: re-allocate at the new one
  const pr = pixelRatio(), prNew = pr !== renderer.getPixelRatio();
  if (!force && !prNew && w === vw && (h === vh || (touch && Math.abs(h - vh) < 150))) return;
  vw = w; vh = h;
  if (prNew) renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  camera.aspect = w / h; camera.updateProjectionMatrix();
  heroFit();
  dirty = true;
}
resize(true);
makeComposer();
addEventListener('resize', () => resize());
// dragging the window to another monitor changes the density without a resize event
(function watchDpr() { matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { resize(); watchDpr(); }, { once: true }); })();
mq.addEventListener('change', e => {
  mobile = e.matches;
  N = mobile ? NMOB : NMAX; blocks.count = N; D.fill(0); V.fill(0);
  renderer.setPixelRatio(pixelRatio());
  if (mobile) dropComposer(); else makeComposer();
  layoutParams(); buildLetters(); placeCards();
  resize(true);
  if (!mobile) setSheet(false);
});

/* ---------------- pointer ---------------- */
const ndc = new THREE.Vector2(0, 0), ndcT = new THREE.Vector2(0, 0);
let pointerIn = false, lastPointerAt = 0, burst = 0;
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), mWorld = new THREE.Vector3(99, 99, 0), mPrev = new THREE.Vector3(99, 99, 0);
const toNdc = (e, v) => v.set(e.clientX / vw * 2 - 1, -(e.clientY / vh) * 2 + 1);
addEventListener('pointermove', e => { toNdc(e, ndcT); pointerIn = true; lastPointerAt = performance.now(); });
addEventListener('pointerdown', e => {
  toNdc(e, ndcT); if (e.pointerType !== 'mouse') ndc.copy(ndcT);
  pointerIn = true; burst = 1; lastPointerAt = performance.now();
});
// a finger lifting (or the page taking over for a scroll) lets the blocks fall back into place
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') { pointerIn = false; ndcT.set(0, 0); } });
addEventListener('pointercancel', () => { pointerIn = false; });
document.documentElement.addEventListener('pointerleave', () => { pointerIn = false; });
let lastScrollAt = 0;
addEventListener('scroll', () => { lastScrollAt = performance.now(); }, { passive: true });

/* ---------------- frame loop ---------------- */
const state = { stage: 0, stageT: 0, spin: 0, spinT: 0, intro: reduce ? 1 : 0 };
const LA = { p: new THREE.Vector3(), s: 0, sy: 1, tum: 0 }, LB = { p: new THREE.Vector3(), s: 0, sy: 1, tum: 0 };
const P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), M = new THREE.Matrix4();
const camP = new THREE.Vector3(), camL = new THREE.Vector3(), look = new THREE.Vector3();
const clock = new THREE.Clock();
const tint = projColor[0]?.clone() || baseViolet.clone(), tintT = tint.clone();
let hoverCard = null, skillOn = false, shown = -1, outroT = null, mSpeed = 0, skipC = 0;
const last = { stage: NaN, spin: NaN, nx: NaN, ny: NaN, mx: NaN, my: NaN, skill: NaN, out: NaN };
const HUD = ['Intro', 'About', 'Work', 'Track record', 'Contact'];
const hudText = $('#hudText'), hudBar = $('#hudBar');
let hudI = 0, hudP = -1;

const gate = governor([
  () => { govLevel = 1; if (composer) { dropComposer(); makeComposer(); } renderer.setPixelRatio(pixelRatio()); resize(true); }, // rebuilt without multisampling
  () => { govLevel = 2; dropComposer(); renderer.setPixelRatio(pixelRatio()); resize(true); },
]);

// with reduced motion nothing moves on its own, so a frame is drawn only when something changed
function changed() {
  const out = outroT ? Math.max(0, scrollY - outroT.end) : 0;
  const cur = { stage: state.stage, spin: state.spin, nx: ndc.x, ny: ndc.y, mx: mWorld.x, my: mWorld.y, skill: skillMix, out };
  let diff = false;
  for (const key in cur) if (!(Math.abs(cur[key] - last[key]) < 1e-4)) { diff = true; last[key] = cur[key]; }
  return diff;
}

function updateLoader() {
  if (loadShown >= 99.5) return;
  const pct = $('#pct');
  if (!pct) { loadShown = 100; return; }
  loadShown += (loadTarget - loadShown) * .12;
  pct.textContent = Math.round(loadShown);
  $('#loader .bar i').style.transform = `scaleX(${loadShown / 100})`;
}

function frame(now) {
  requestAnimationFrame(frame);
  updateLoader();
  if (paused || glLost) { clock.getDelta(); return; }
  if (!gate(now)) return;
  // Under the content sections (stage 3) the world sits mostly behind text: when scroll and pointer are idle,
  // draw every 2nd frame while the skyline is growing and every 3rd otherwise.
  if (!reduce && Math.abs(state.stageT - 3) < .02 && Math.abs(state.stage - 3) < .02 && now - lastScrollAt > 250 && now - lastPointerAt > 300) {
    const every = Math.abs((skillOn ? 1 : 0) - skillMix) > .01 ? 2 : 3;
    if (++skipC % every) return;
  } else skipC = 0;

  const dt = Math.min(clock.getDelta(), .05), t = reduce ? 0 : clock.elapsedTime;
  const k = 1 - Math.pow(.001, dt);          // frame-rate independent smoothing
  state.stage += (state.stageT - state.stage) * (reduce ? 1 : k * .9);
  state.spin += (state.spinT - state.spin) * (reduce ? 1 : k);
  ndc.lerp(ndcT, reduce ? 1 : k * 1.4);

  const s = clamp(state.stage, 0, 4), i0 = Math.min(Math.floor(s), 3), f = s - i0;
  // the floor grows into the skills skyline while #skills is on screen
  const sm = skillOn && Math.abs(s - 3) < .6 ? 1 : 0;
  skillMix += (sm - skillMix) * (reduce ? 1 : k * .35);
  if (Math.abs(sm - skillMix) < 1e-3) skillMix = sm;
  if (active !== shown) { shown = active; tintT.copy(projColor[active]); dirty = true; }
  tint.lerp(tintT, reduce ? 1 : k * .5);

  // pointer on the z = 0 plane, for the blocks to push away from
  if (pointerIn) { ray.setFromCamera(ndc, camera); if (!ray.ray.intersectPlane(plane, mWorld)) mWorld.set(99, 99, 0); } else mWorld.set(99, 99, 0);

  const vis = clamp(1 - Math.abs(s - 2) * 1.5, 0, 1);
  syncVideo(vis > .3, now);
  if (reduce && !changed() && !dirty) return;
  dirty = false;

  // the initials mark scatters harder, and more with a fast pointer or a tap, then springs back
  const mv = mWorld.x > 90 || mPrev.x > 90 ? 0 : Math.hypot(mWorld.x - mPrev.x, mWorld.y - mPrev.y) / Math.max(dt, 1e-3);
  mPrev.copy(mWorld);
  mSpeed += (Math.min(mv, 25) - mSpeed) * .3;
  const lw = clamp((s - 3.4) / .6, 0, 1);
  const rad = 1.9 + lw * .8, force = 20 + lw * (6 + mSpeed * 2.2 + burst * 70);
  burst *= Math.pow(.02, dt);

  const introMul = 1 + (1 - ease(state.intro)) * 6, introS = .2 + .8 * ease(state.intro);
  for (let i = 0; i < N; i++) {
    const r = R[i];
    layouts[i0](i, t, LA); layouts[i0 + 1](i, t, LB);
    const e = ease(clamp((f - r.a * .35) / .65, 0, 1));   // each block leaves at its own moment
    P.lerpVectors(LA.p, LB.p, e).addScaledVector(r.lift, Math.sin(e * Math.PI) * 1.2).multiplyScalar(introMul);
    const dx = P.x - mWorld.x, dy = P.y - mWorld.y, dd = Math.hypot(dx, dy) || 1e-4;
    const push = dd < rad ? Math.pow(1 - dd / rad, 2) : 0;
    let kx = 0, ky = 0;
    if (reduce) {
      if (push) { const p = push * 1.1; P.x += dx / dd * p; P.y += dy / dd * p; P.z += p * .6; }
    } else {
      const j = i * 3, fp = push * force;
      V[j] += (dx / dd * fp - STIFF * D[j] - DAMP * V[j]) * dt;
      V[j + 1] += (dy / dd * fp - STIFF * D[j + 1] - DAMP * V[j + 1]) * dt;
      V[j + 2] += (fp * .6 - STIFF * D[j + 2] - DAMP * V[j + 2]) * dt;
      D[j] += V[j] * dt; D[j + 1] += V[j + 1] * dt; D[j + 2] += V[j + 2] * dt;
      P.x += D[j]; P.y += D[j + 1]; P.z += D[j + 2];
      kx = D[j + 1] * .7; ky = D[j] * .7;   // scattered blocks tumble a little
    }
    const tum = LA.tum + (LB.tum - LA.tum) * e, fly = Math.sin(e * Math.PI);
    E.set((r.rot.x + t * r.spin.x) * tum + fly * r.rot.x * .5 + kx, (r.rot.y + t * r.spin.y) * tum + fly * r.rot.y * .5 + ky, r.rot.z * tum);
    Q.setFromEuler(E);
    const sc = (LA.s + (LB.s - LA.s) * e) * introS;
    S.set(sc, sc * (LA.sy + (LB.sy - LA.sy) * e), sc);
    M.compose(P, Q, S);
    blocks.setMatrixAt(i, M);
  }
  blocks.instanceMatrix.needsUpdate = true;

  // carousel: shows up around chapter 2 and turns with the pinned scroll
  carousel.visible = vis > .01;
  // the pinned scroll turns another card to the front (or the carousel leaves) under a still mouse
  if (hoverCard && (!carousel.visible || hoverCard !== cards[active])) { hoverCard = null; ringSync(); }
  if (carousel.visible) {
    carousel.scale.setScalar(.55 + .45 * ease(vis));
    carousel.rotation.y = -state.spin;
    carousel.position.y = carY + (1 - vis) * -1.5;
    for (const c of cards) {
      const facing = Math.max(0, Math.cos(c.userData.th - state.spin));
      c.material.opacity = vis * (.18 + .82 * Math.pow(facing, 3));
      c.position.y = Math.sin(t * .8 + c.userData.i) * .07;
      const sc = c === hoverCard ? 1.04 : 1; c.scale.x += (sc - c.scale.x) * (reduce ? 1 : k); c.scale.y = c.scale.x;
    }
  }
  // the lights lean toward the colour of the project in front while the carousel is up
  violetL.color.copy(baseViolet).lerp(tint, vis * .7);
  cyanL.color.copy(baseCyan).lerp(tint, vis * .4);

  // camera glides between chapter stops, plus a little pointer parallax
  const ce = ease(f);
  camP.lerpVectors(camK[i0][0], camK[i0 + 1][0], ce); camL.lerpVectors(camK[i0][1], camK[i0 + 1][1], ce);
  if (!reduce) { camP.x += ndc.x * .6; camP.y += ndc.y * .35; }
  // past the end of the last chapter the mark rides up with the page, so the contact form never covers it
  const outPx = outroT ? Math.max(0, scrollY - outroT.end) : 0;
  if (outPx) { const d = outPx / vh * 2 * tanHalf * camK[4][0].z * clamp(s - 3, 0, 1); camP.y -= d; camL.y -= d; }
  camera.position.lerp(camP, reduce ? 1 : k * 1.2);
  look.lerp(camL, reduce ? 1 : k * 1.2);
  camera.lookAt(look);
  violetL.position.x = -5 + Math.sin(t * .4) * 2; cyanL.position.y = -2 + Math.cos(t * .5) * 2;

  // chapter HUD
  const hi = Math.min(4, Math.round(s));
  if (hi !== hudI) { hudI = hi; hudText.textContent = `0${hi + 1} / 05 · ${HUD[hi]}`; }
  const hp = Math.round(s / 4 * 200) / 200;
  if (hp !== hudP) { hudP = hp; hudBar.style.transform = `scaleY(${hp})`; }

  if (lens) { // fringes grow with scroll speed and ease back when the page settles
    const want = reduce ? .0015 : .0015 + Math.min(Math.abs(scrollVel), 60) * .0003;
    lens.uniforms.uShift.value += (want - lens.uniforms.uShift.value) * Math.min(1, dt * 8);
    lens.uniforms.uTime.value = t;
    scrollVel *= .9;
  }
  composer ? composer.render() : renderer.render(scene, camera);
}
requestAnimationFrame(frame);

/* ---------------- click a card to open its project ---------------- */
const rayV = new THREE.Vector2();
function cardAt(e) {
  if (!carousel.visible || paused || !e.target?.closest?.('#work')) return null;
  ray.setFromCamera(toNdc(e, rayV), camera);
  const hit = ray.intersectObjects(cards, true)[0];
  return hit && hit.object.userData.i === active ? cards[active] : null;
}
const ring = $('#ring');
let btnHover = false;
const ringSync = () => ring?.classList.toggle('big', btnHover || !!hoverCard);
addEventListener('pointerover', e => { btnHover = !!e.target.closest?.('a[href], button:not(:disabled), summary, .ar-card'); ringSync(); });
addEventListener('pointermove', e => {
  if (touch) return;
  const h = cardAt(e);
  if (h !== hoverCard) { hoverCard = h; ringSync(); dirty = true; }
});
addEventListener('click', e => {
  if (e.target.closest('a, button, input, textarea, label, summary, .cs')) return;
  const c = cardAt(e);
  if (c) cs.open(featured[c.userData.i].slug, featured);
});

// skills on screen → the floor becomes a skyline
new IntersectionObserver(([en]) => { skillOn = en.isIntersecting; }, { rootMargin: '-20% 0px -20% 0px' }).observe($('#skills'));

/* ---------------- scroll choreography ---------------- */
const fontsIn = Promise.all(['800 84px Geist'].map(f => document.fonts.load(f))).then(() => document.fonts.ready).catch(() => {});
const redrawType = () => { buildLetters(); };
await Promise.race([fontsIn, new Promise(r => setTimeout(r, 3000))]);
redrawType();
fontsIn.then(redrawType); // fonts slower than the limit: draw again once they arrive

// long recommendations: shared/sections.js already makes each quote focusable, named after its author and
// data-lenis-prevent (overwriting its aria-label here dropped the author's name)
setLoad(manager.itemsLoaded >= manager.itemsTotal ? 100 : loadTarget);
await new Promise(res => { if (!manager.itemsTotal || manager.itemsLoaded >= manager.itemsTotal) res(); else { manager.onLoad = res; setTimeout(res, 6000); } });
setLoad(100);

$$('#dots button').forEach(b => b.addEventListener('click', () => {
  const i = +b.dataset.i;
  announce(i);
  if (!pin) { showProject(i); clearTimeout(settleTimer); return; }
  const st = pin.start + (pin.end - pin.start) * i / Math.max(1, featured.length - 1);
  if (lenis) lenis.scrollTo(st, { duration: 1.2 }); else scrollTo({ top: st });
}));

const revealNow = () => { $('#loader')?.remove(); document.body.classList.remove('loading'); state.intro = 1; introDone = true; };

if (!window.gsap || !window.ScrollTrigger) {
  revealNow();
} else {
  gsap.registerPlugin(ScrollTrigger);
  if (window.SplitText) gsap.registerPlugin(SplitText);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const rise = (targets, vars) => { if (!reduce) gsap.from(targets, vars); };

  // reduced motion: native scrolling, no smoothing
  if (!reduce && window.Lenis) {
    lenis = new Lenis({ lerp: .085, wheelMultiplier: .9 });
    lenis.on('scroll', ScrollTrigger.update);
    lenis.on('scroll', e => { scrollVel = e.velocity || 0; });
    gsap.ticker.add(time => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    lenis.stop();
  }

  if (reduce) revealNow();
  else {
    // headline lines slide up from behind their own edge
    $$('.ln').forEach(l => { l.innerHTML = `<span class="in" style="display:inline-block">${l.innerHTML}</span>`; });
    gsap.set('#hero .ln .in', { yPercent: 110 });
    gsap.set('#hero .rv', { y: 26, opacity: 0 });
    gsap.timeline({ delay: .25 })
      .to('#loader', { opacity: 0, duration: .7, ease: 'power2.out' })
      .to(state, { intro: 1, duration: 2.4, ease: 'expo.out' }, '<')
      .to('#hero .ln .in', { yPercent: 0, duration: 1.2, ease: 'expo.out', stagger: .09 }, '<.15')
      .to('#hero .rv', { y: 0, opacity: 1, duration: .9, ease: 'power3.out', stagger: .1 }, '<.35')
      .add(() => { $('#loader')?.remove(); document.body.classList.remove('loading'); introDone = true; if (!cs.isOpen) lenis?.start(); ScrollTrigger.refresh(); jumpToHash(); });
  }

  // chapter progress drives the world: each finished chapter adds 1 to the stage
  const chapter = (trigger, start, end) => ScrollTrigger.create({ trigger, start, end });
  const c1 = chapter('#about', 'top bottom', 'top 15%');
  const c2 = hasWork ? chapter('#work', 'top bottom', 'top top') : { get progress() { return c1.progress; } };
  if (hasWork) pin = ScrollTrigger.create({
    trigger: '#work', start: 'top top', end: () => '+=' + innerHeight * (featured.length - 1) * .55, pin: true, anticipatePin: 1,
    onUpdate: self => {
      state.spinT = self.progress * (featured.length - 1) / featured.length * Math.PI * 2;
      showProject(Math.round(self.progress * (featured.length - 1)));
    },
  });
  const c3 = chapter('#impact', 'top bottom', 'top 25%');
  // clamp() keeps the end reachable even when the page can't scroll #contact's top to the top
  const c4 = chapter('#contact', 'top bottom', 'clamp(top top)');
  outroT = c4;
  gsap.ticker.add(() => { state.stageT = c1.progress + c2.progress + c3.progress + c4.progress; });

  // hero text leaves as the world starts to move
  gsap.to('#hero .wrap', { yPercent: reduce ? 0 : -20, opacity: 0, ease: 'none', scrollTrigger: { trigger: '#hero', start: 'top top', end: 'bottom 25%', scrub: true } });

  // statement lights up word by word
  if (!reduce && window.SplitText) {
    const words = new SplitText('#statement', { type: 'words', wordsClass: 'w' });
    gsap.to(words.words, { opacity: 1, stagger: .1, ease: 'none', scrollTrigger: { trigger: '#statement', start: 'top 78%', end: 'bottom 42%', scrub: true } });
  }
  rise('#about .small, #about .kicker', { y: 30, opacity: 0, duration: 1, ease: 'power3.out', stagger: .1, scrollTrigger: { trigger: '#about', start: 'top 60%' } });

  // skills marquee speeds up and leans with scroll speed
  if (!reduce) {
    const loop = gsap.to('#marquee', { xPercent: -50, ease: 'none', duration: 34, repeat: -1, paused: true });
    ScrollTrigger.create({ trigger: '.marquee', start: 'top bottom', end: 'bottom top', onToggle: self => { self.isActive ? loop.resume() : loop.pause(); } });
    ScrollTrigger.create({ onUpdate: self => {
      const v = clamp(self.getVelocity() / 300, -6, 6);
      gsap.to(loop, { timeScale: 1 + Math.abs(v), duration: .2, overwrite: true });
      gsap.to('#marquee', { skewX: -v * 1.2, duration: .4, overwrite: 'auto' });
    } });
  }

  // work overlay arrives with the carousel
  rise('.work-top, #caption .cat, #caption h3, #caption p, #capStack, #capLink', { y: 40, opacity: 0, duration: 1, ease: 'expo.out', stagger: .08, scrollTrigger: { trigger: '#work', start: 'top 55%' } });

  // impact numbers
  rise('.cell', { y: 60, opacity: 0, duration: 1, ease: 'expo.out', stagger: .1, scrollTrigger: { trigger: '#impact .grid', start: 'top 80%' } });
  if (!reduce) $$('.cell [data-n]').forEach(el => {
    const o = { v: 0 }; el.textContent = '0';
    gsap.to(o, { v: +el.dataset.n, duration: 2.2, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 88%' }, onUpdate: () => { el.textContent = Math.round(o.v); } });
  });
  $$('#impact h2').forEach(h => rise(h, { y: 50, opacity: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 85%' } }));

  // sections rise in as they arrive
  $$('.block h2, .xp-item, .edu section, .tm, .ct-copy, .ct-form').forEach(el => rise(el, { y: 50, opacity: 0, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%' } }));
  rise('.ar-card', { y: 40, opacity: 0, duration: .8, ease: 'expo.out', stagger: .04, scrollTrigger: { trigger: '#archiveBox', start: 'top 85%' } });

  // closing lines
  if (!reduce) {
    gsap.set('#contact .ln .in', { yPercent: 110 });
    gsap.to('#contact .ln .in', { yPercent: 0, duration: 1.2, ease: 'expo.out', stagger: .1, scrollTrigger: { trigger: '#contact h2', start: 'top 82%' } });
  }

  // active menu item
  $$('#menu a').forEach(a => ScrollTrigger.create({ trigger: a.getAttribute('href'), start: 'top 50%', end: 'bottom 50%', onToggle: self => { a.classList.toggle('on', self.isActive); if (self.isActive) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); } }));

  // cursor, ring and magnetic buttons on mouse devices; the system cursor hides only once ours has moved in
  if (matchMedia('(pointer: fine)').matches && !touch) {
    const dx = gsap.quickTo('#cursor', 'x', { duration: .12 }), dy = gsap.quickTo('#cursor', 'y', { duration: .12 });
    const rx = gsap.quickTo('#ring', 'x', { duration: .5, ease: 'power3' }), ry = gsap.quickTo('#ring', 'y', { duration: .5, ease: 'power3' });
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      if (!document.documentElement.classList.contains('has-cursor')) { gsap.set(['#cursor', '#ring'], { x: e.clientX, y: e.clientY }); document.documentElement.classList.add('has-cursor'); }
      dx(e.clientX); dy(e.clientY); rx(e.clientX); ry(e.clientY);
    });
    if (!reduce) $$('.magnetic').forEach(el => {
      el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * .35, y: (e.clientY - r.top - r.height / 2) * .5, duration: .4, ease: 'power3.out' }); });
      el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: .8, ease: 'elastic.out(1,.4)' }));
    });
  }
  if (document.readyState === 'complete') ScrollTrigger.refresh();
  else addEventListener('load', () => { ScrollTrigger.refresh(); if (reduce) jumpToHash(); });
  if (reduce && document.readyState === 'complete') jumpToHash();

  // Filtering the archive, opening a role, or fonts swapping changes the page height; every trigger below
  // would be stale (chapter stages, the contact outro, the active menu item), so refresh once it settles.
  const main = $('main');
  let mainH = main.offsetHeight, roT = 0;
  new ResizeObserver(() => {
    if (Math.abs(main.offsetHeight - mainH) < 2) return;
    clearTimeout(roT);
    roT = setTimeout(() => { ScrollTrigger.refresh(); mainH = main.offsetHeight; }, 200);
  }).observe(main);
}
// a link to a section (studio/#contact) lands there once the pin and layout are final
function jumpToHash() { if (/^#[A-Za-z][\w-]*$/.test(location.hash)) goTo(location.hash, false); }
// a deep-linked case may have opened before Lenis existed
if (cs.isOpen) { paused = true; lenis?.stop(); }
