// City mode: a scroll-driven flythrough of an original low-poly neon coastal city at dusk.
// The camera drives up one avenue toward the setting sun; each page section is a district stop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadData, esc } from '../shared/data.js';
import { governor } from '../shared/perf.js';
import { LensShader } from '../shared/fx.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { initCase } from '../shared/case.js';
import { renderArchive, renderExperience, renderEducation, renderSkills, renderTestimonials, renderContact } from '../shared/sections.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const MOBILE = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// If anything below fails (data fetch, a shader, a CDN script), never leave the visitor stuck behind the loader.
const unstick = () => { if (!document.body.classList.contains('loading')) return; $('#loader')?.remove(); document.body.classList.remove('loading'); try { if (!cs.isOpen) lenis?.start(); } catch {} }; // (lenis/cs may not exist yet)
addEventListener('error', unstick);
addEventListener('unhandledrejection', unstick);
// only http(s), mailto, tel and relative links from data.json reach an href (no javascript: URLs)
const safeUrl = u => { const s = String(u ?? '').trim(), t = s.replace(/[\u0000-\u0020\u007f]/g, ''); return !t || /^(https?:|mailto:|tel:|\/|\.|#)/i.test(t) || !/^[a-z][a-z0-9+.-]*:/i.test(t) ? s || '#' : '#'; };

/* ---------------- data + DOM sections ---------------- */
const ctx = await loadData();
const P = ctx.profile || {};
const C = ctx.counts || {};
// Static HTML is the fallback; everything the owner can change in data.json is written over it here.
const setText = (sel, v) => { const el = $(sel); if (el && v != null && String(v).trim()) el.textContent = v; };
{
  const sumEl = $('#summary'); if (sumEl && P.summary) sumEl.textContent = P.summary; // the profile summary from data.json
  if (P.name) document.title = `${P.name} — City`;
  setText('#logoName', P.name);
  setText('#logoMark', String(P.initials || P.name || '').charAt(0).toUpperCase());
  setText('#footName', P.name);
  const st = $('#heroStatus'); if (st && P.status) st.replaceChildren(...st.querySelectorAll('i'), P.status);
  const h = P.headline, h1 = $('#heroTitle');
  if (h1 && h?.text) {
    const at = h.highlight ? h.text.indexOf(h.highlight) : -1; // slice the raw text so spacing/punctuation stays as written
    h1.innerHTML = at < 0 ? esc(h.text)
      : `${esc(h.text.slice(0, at))}<span class="grad">${esc(h.highlight)}</span>${esc(h.text.slice(at + h.highlight.length))}`;
  }
  const lede = $('#heroLede');
  if (lede && P.name) lede.innerHTML = `I'm <b>${esc(P.name)}</b>${P.alias ? `, a.k.a. <b>${esc(P.alias)}</b>` : ''}.${P.intro ? ' ' + esc(P.intro) : ''}`;
  if (P.since) setText('#aboutSince', `since ${P.since}.`);
  setText('#aboutStatement', P.statement);
  const nowEl = $('#aboutNow'), nowText = [P.now, P.outside].filter(x => x && String(x).trim()).join(' ');
  if (nowEl) { if (nowText) nowEl.textContent = `${nowText} Drive on to see them.`; else nowEl.hidden = true; }
  setText('#contactNote', P.contactNote);
}
const cs = initCase(ctx);
// Mission Row has room for 14 billboards between the Promenade and the Stats Tower; the rest live in The Grid.
const MAX_BOARDS = 14;
const F = ctx.featured.slice(0, MAX_BOARDS);
const years = C.years ?? ctx.years;

$('#year').textContent = new Date().getFullYear();
{ const cv = safeUrl(P.cv || ctx.cv); if (cv === '#') $('#cvLink').hidden = true; else $('#cvLink').href = cv; } // no CV: no button that opens this page in a new tab
$('#hudXp').textContent = years;
$('#hudMissions').textContent = F.length;
$('#hudProjects').textContent = C.projects ?? ctx.projects.length;
$('#facts').innerHTML = [
  [years + '+', 'years shipping software'],
  [C.projects ?? ctx.projects.length, 'projects in the portfolio'],
  [C.companies ?? new Set(ctx.experience.map(e => e.company)).size, 'companies and teams'],
  [C.testimonials ?? ctx.testimonials.length, 'recommendations'],
].map(([b, s]) => `<li><b>${esc(b)}</b><span>${esc(s)}</span></li>`).join('');
$('#impact').innerHTML = [
  [years + '+', 'Years of XP'],
  [C.projects ?? ctx.projects.length, 'Projects built'],
  [F.length, 'Featured missions'],
  [C.skills ?? ctx.skills.length, 'Skills and tools'],
].map(([b, s]) => `<div><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');
renderSkills($('#skills'), ctx);
renderExperience($('#experience'), ctx);
renderEducation($('#education'), ctx);
renderTestimonials($('#testimonials'), ctx);
renderArchive($('#archiveBox'), ctx, cs);
renderContact($('#contactBox'), ctx);

// Mission Row is a sticky stage: one screen of scroll per featured project.
const missionsEl = $('#missions');
// no featured projects: Mission Row drops out of the tour entirely (The Grid still lists everything)
if (!F.length) { missionsEl.hidden = true; delete missionsEl.dataset.name; }
missionsEl.style.height = `calc(100svh + ${F.length * (MOBILE ? 70 : 85)}svh)`;
$('#mDots').innerHTML = F.map((p, i) => `<button type="button" aria-label="Mission ${i + 1}: ${esc(p.title)}" data-i="${i}"></button>`).join('');
// district numbers in the panel kickers follow the districts actually shown
const renumber = () => $$('main > [data-name]').filter(el => !el.hidden).forEach((el, i) => { const k = el.querySelector('.kicker'); if (k) k.textContent = k.textContent.replace(/^District \d+/, `District ${i + 1}`); });
renumber();

/* ---------------- renderer ---------------- */
const canvas = $('#gl');
// No WebGL (old device, blocked GPU, too many contexts): keep the page as a plain scrolling site and stop here.
// (the probe context is released at once: phones cap live GL contexts and it would otherwise linger until GC)
const hasGL = (() => { try { const c = document.createElement('canvas'), g = window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } })();
let renderer = null;
if (hasGL) try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance' }); } catch { renderer = null; }
if (!renderer) {
  document.body.classList.add('nogl');
  canvas.remove(); $('.map')?.remove(); $('#mapMenu')?.remove(); $('.hud')?.remove();
  missionsEl.hidden = true; renumber(); // one card at a time needs the 3D scroll; every project is in The Grid below
  $('#districtLinks').innerHTML = $$('main > [data-name]').filter(el => el.id !== 'hero' && !el.hidden)
    .map(el => `<li><button type="button" data-go="${el.id}">${esc(el.dataset.name)}</button></li>`).join('');
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]'); if (!go) return;
    const el = document.getElementById(go.dataset.go === 'missions' ? 'archive' : go.dataset.go); if (!el) return;
    e.preventDefault(); el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' }); el.focus({ preventScroll: true });
  });
  $('#loader')?.remove(); document.body.classList.remove('loading');
  await new Promise(() => {}); // halt this module quietly; the DOM sections above are already rendered
}
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.25 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const FOG_DUSK = new THREE.Color('#5a2a5e'), FOG_NIGHT = new THREE.Color('#150a26');
scene.fog = new THREE.FogExp2(FOG_DUSK.clone(), MOBILE ? 0.0040 : 0.0034);
const camera = new THREE.PerspectiveCamera(MOBILE ? 68 : 55, innerWidth / innerHeight, 0.5, 2200);

const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);

// shared uniforms for the whole world (uTime stays frozen at 0 with reduced motion)
const U = { uTime: { value: 0 }, uNight: { value: 0 }, uFog: { value: scene.fog.color }, uFogD: { value: scene.fog.density } };
const FOG_GLSL = `float fogF(float d){ return 1.0 - exp(-uFogD*uFogD*d*d); }`;
const VERT_UV = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

// Glowing materials are pushed over 1.0 so the bloom pass picks them up. If bloom is dropped for speed they are
// dimmed (dimGlow) so they do not clip into flat blobs.
const GLOW = [];
const glowMat = m => (GLOW.push(m), m);
let glowK = 1;

/* ---------------- canvas signs (neon text drawn once into small atlases) ---------------- */
const FONT_D = 'Bungee, Geist, system-ui, sans-serif', FONT_S = 'Geist, system-ui, sans-serif', FONT_M = '"Geist Mono", ui-monospace, monospace';
const fontsLoaded = document.fonts
  ? Promise.all(['400 40px Bungee', '600 20px Geist', '500 20px "Geist Mono"'].map(f => document.fonts.load(f))).catch(() => {})
  : Promise.resolve();
const fitFont = (g, text, weight, size, family, maxW) => { let s = size; for (;;) { g.font = `${weight} ${s}px ${family}`; if (g.measureText(text).width <= maxW || s <= 12) return s; s -= 2; } };
const ellipsize = (g, text, maxW) => { if (g.measureText(text).width <= maxW) return text; let t = text; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t.trimEnd() + '…'; };
function wrapLines(g, text, maxW, maxLines) {
  const lines = []; let line = '';
  for (const w of text.split(/\s+/)) {
    const next = line ? line + ' ' + w : w;
    if (g.measureText(next).width <= maxW || !line) line = next; else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  lines.forEach((l, k) => { lines[k] = ellipsize(g, l, maxW); }); // one unbroken word wider than the sign
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = ellipsize(g, lines[maxLines - 1] + '…', maxW); }
  return lines;
}
function neonText(g, text, x, y, color, blur = 14) {
  g.shadowColor = color; g.shadowBlur = blur; g.fillStyle = color; g.fillText(text, x, y);
  g.shadowBlur = blur * .35; g.globalAlpha = .55; g.fillStyle = '#fff4fa'; g.fillText(text, x, y);
  g.globalAlpha = 1; g.shadowBlur = 0;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
// n cells of cw×ch in a two-column canvas; redrawn once the display fonts arrive
function makeAtlas(n, cw, ch, draw) {
  const cols = n > 1 ? 2 : 1, rows = Math.max(1, Math.ceil(n / cols));
  const c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * ch;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const paint = () => {
    g.clearRect(0, 0, c.width, c.height);
    for (let i = 0; i < n; i++) {
      g.save(); g.translate((i % cols) * cw, Math.floor(i / cols) * ch);
      g.beginPath(); g.rect(0, 0, cw, ch); g.clip();
      draw(g, i, cw, ch); g.restore();
    }
    tex.needsUpdate = true;
  };
  paint(); fontsLoaded.then(paint);
  const uv = i => { const col = i % cols, row = Math.floor(i / cols); return [col / cols, 1 - (row + 1) / rows, (col + 1) / cols, 1 - row / rows]; };
  return { tex, uv };
}
function atlasPlane(w, h, [u0, v0, u1, v1]) {
  const geo = new THREE.PlaneGeometry(w, h), a = geo.attributes.uv;
  for (let k = 0; k < a.count; k++) a.setXY(k, u0 + a.getX(k) * (u1 - u0), v0 + a.getY(k) * (v1 - v0));
  return geo;
}
const colorize = (geo, c) => { const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(a, k * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; };
const NEON_HEX = ['#ff4f9a', '#2ee6d6', '#ffb347', '#b04dff'];
const NEON = NEON_HEX.map(c => new THREE.Color(c).multiplyScalar(MOBILE ? 1.6 : 2.6));

/* ---------------- city layout ---------------- */
// The avenue runs along -z toward the sun. Ocean and beach lie to the west (x < -26).
const ROAD_W = 16, CITY_LEN = 1250, Z0 = 60;
// billboards close up when there are many, so the last one still stands before the Stats Tower
const MISSION_Z = -230, MISSION_GAP = F.length > 1 ? clamp(390 / (F.length - 1), 30, 46) : 46;
const BW = 16, BH = 9; // billboard screen size
const BOARDS = F.map((_, i) => { const side = i % 2 ? 1 : -1; return { side, x: side * (ROAD_W / 2 + 11), z: MISSION_Z - i * MISSION_GAP, ry: -side * .55 }; });
const STATS = { x: -ROAD_W / 2 - 14, z: -735, ry: .6, gap: 3.4 };
const LIGHTHOUSE = { x: -66, z: -1252 };

/* ---------------- camera path ---------------- */
// One stop per district (Mission Row gets one per billboard). Positions and look targets are separate curves.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const stops = [
  { id: 'hero', pos: V(-2, 5, Z0 + 10), look: V(2, 16, Z0 - 140) },
  { id: 'about', pos: V(-12, 14, -90), look: V(-40, 6, -200) },
];
BOARDS.forEach(b => stops.push({ id: 'missions', pos: V(-b.side * 2.5, 9, b.z + 26), look: V(b.x * .92, 10.5, b.z) }));
const CAREER = V(0, 38, -790);
stops.push(
  { id: 'stats', pos: V(2, 16, -680), look: V(-26, 14, -745) },
  { id: 'career', pos: CAREER, look: V(18, 30, -900) },
  { id: 'voices', pos: V(-2, 95, -880), look: V(6, 50, -1080) },
  { id: 'archive', pos: V(-10, 70, -1000), look: V(-60, 10, -1160) },
  { id: 'contact', pos: V(-20, 5, -1130), look: V(-60, 9, -1270) },
);
const posCurve = new THREE.CatmullRomCurve3(stops.map(s => s.pos), false, 'centripetal');
const lookCurve = new THREE.CatmullRomCurve3(stops.map(s => s.look), false, 'centripetal');
const N = stops.length - 1;
const M0 = 2; // index of the first mission stop

/* sky: gradient, striped synthwave sun, a few stars once night falls */
const sky = new THREE.Mesh(new THREE.SphereGeometry(1600, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { ...U, uSunY: { value: 0.16 } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform float uTime, uNight, uSunY; varying vec3 vDir;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    void main(){
      vec3 d = normalize(vDir); float y = d.y;
      vec3 top = mix(vec3(.16,.05,.32), vec3(.02,.01,.07), uNight);
      vec3 mid = mix(vec3(.86,.22,.52), vec3(.18,.06,.32), uNight);
      vec3 low = mix(vec3(1.0,.55,.28), vec3(.45,.12,.35), uNight);
      vec3 c = mix(low, mid, smoothstep(-.02,.16,y)); c = mix(c, top, smoothstep(.14,.6,y));
      // sun toward -z
      vec2 sp = vec2(atan(d.x, -d.z), y - uSunY); float r = length(sp);
      float sunR = .19; float disk = smoothstep(sunR, sunR - .004, r);
      float band = step(.5, fract((sp.y) * 38.0 + uTime * .25)); float cut = smoothstep(.02, -.1, sp.y);
      disk *= 1.0 - band * cut;
      vec3 sunC = mix(vec3(1.0,.9,.35), vec3(1.0,.25,.55), smoothstep(.12,-.12,sp.y));
      c += exp(-r * 6.5) * vec3(1.0,.35,.45) * .4 * (1.0 - uNight * .6);
      c = mix(c, sunC * 1.35, disk * (1.0 - uNight * .85));
      // stars
      vec2 sg = vec2(atan(d.x,d.z), y) * 180.0; vec2 g = floor(sg); float s = step(.992, h(g)) * smoothstep(.1,.4,y) * smoothstep(.25, .0, length(fract(sg) - .5));
      c += s * uNight * (.6 + .4 * sin(uTime * 2.0 + h(g) * 40.0));
      c *= 1.0 - smoothstep(-.02,-.25,y) * .6;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
sky.renderOrder = -1;
scene.add(sky);

/* ocean with a shimmering sun path */
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(1400, 2800, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `
    uniform float uTime, uNight, uFogD; uniform vec3 uFog; varying vec3 vW; ${FOG_GLSL}
    void main(){
      vec3 base = mix(vec3(.10,.05,.22), vec3(.03,.02,.08), uNight);
      float w = sin(vW.z * .35 + uTime * 1.2) * sin(vW.x * .22 - uTime * .8) + sin(vW.z * 1.3 - uTime * 2.0) * .35;
      vec3 toCam = cameraPosition - vW; float d = length(toCam);
      float sunPath = exp(-pow((vW.x - cameraPosition.x * .0 + 60.0) / (40.0 + d * .12), 2.0));
      float glint = smoothstep(.55, 1.0, w) * sunPath;
      vec3 c = base + vec3(1.0,.4,.5) * glint * (1.4 - uNight) + vec3(.25,.06,.2) * (.5 + .5 * w) * .25;
      c = mix(c, uFog, fogF(d));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
ocean.position.set(-26 - 700, -0.6, Z0 - 1200);
scene.add(ocean);

/* ground, beach, road */
// ground starts at the road edge and the sand fills the strip to the sea, so no two planes overlap (the sand used
// to sit 5 cm under the ground and never showed)
const groundMat = new THREE.MeshBasicMaterial({ color: '#160b22' });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(666.5, 2800).rotateX(-Math.PI / 2), groundMat);
ground.position.set(340.75, -0.05, Z0 - 1200);
scene.add(ground);
const beach = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 2800).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4a2540' }));
beach.position.set(-16.75, -0.1, Z0 - 1200);
scene.add(beach);

function roadTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#1b1026'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .035})`; g.fillRect(Math.random() * 256, Math.random() * 512, 2, 2); }
  g.fillStyle = '#ff9a3c'; g.fillRect(124, 0, 3, 512); g.fillRect(130, 0, 3, 512);
  g.fillStyle = 'rgba(255,255,255,.75)';
  for (const x of [62, 192]) for (let y = 0; y < 512; y += 128) g.fillRect(x - 2, y, 4, 64);
  g.fillStyle = '#ff4f9a'; g.fillRect(6, 0, 4, 512); g.fillRect(246, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// Wet asphalt: streetlamp pools stretch into streaks and the neon sky sheens off the road at grazing angles,
// both stronger after dark. Cheap: a few exp() per pixel, no extra passes.
const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, 2800).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: { ...U, map: { value: roadTexture() } },
  vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `
    uniform sampler2D map; uniform float uNight, uFogD; uniform vec3 uFog; varying vec2 vUv; varying vec3 vW; ${FOG_GLSL}
    void main(){
      vec3 c = texture2D(map, vec2(vUv.x, vUv.y * ${(2800 / 32).toFixed(2)})).rgb;
      vec3 v = normalize(cameraPosition - vW);
      float wet = .2 + .8 * uNight;
      float lz = mod(vW.z - ${Z0.toFixed(1)}, 24.0); lz = min(lz, 24.0 - lz);
      float sx = min(abs(vW.x - 7.0), abs(vW.x + 7.0));
      c += vec3(1.0,.7,.48) * exp(-sx * sx * .9) * exp(-lz * lz * .018) * .5 * wet;
      vec3 neon = mix(vec3(1.0,.31,.6), vec3(.18,.9,.84), .5 + .5 * sin(vW.z * .043));
      c += neon * pow(1.0 - clamp(v.y, 0.0, 1.0), 4.0) * .16 * uNight;
      c = mix(c, uFog, fogF(length(cameraPosition - vW)));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
road.position.set(0, 0, Z0 - 1200);
scene.add(road);

/* buildings: one instanced box mesh, windows drawn procedurally in world space */
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const bGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const bMat = new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: `
    attribute vec3 aTint; attribute float aSeed;
    varying vec3 vW, vN, vTint; varying float vSeed, vH;
    void main(){
      vec4 w = modelMatrix * instanceMatrix * vec4(position,1.0);
      vW = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vTint = aTint; vSeed = aSeed;
      vH = position.y;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform float uTime, uNight, uFogD; uniform vec3 uFog;
    varying vec3 vW, vN, vTint; varying float vSeed, vH; ${FOG_GLSL}
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)) + vSeed * 17.0) * 43758.5453); }
    void main(){
      vec3 n = normalize(vN);
      vec3 wall = vTint * (.45 + .55 * vH);
      // warm light from the sun side (-z) and a cool bounce from the sky
      wall *= .55 + .45 * max(0.0, -n.z) + .25 * max(0.0, -n.x);
      vec3 c = wall;
      if (abs(n.y) < .5) {
        float u = abs(n.x) > .5 ? vW.z : vW.x;
        vec2 cell = vec2(u / 2.2, vW.y / 3.0);
        vec2 f = fract(cell); vec2 id = floor(cell);
        float win = step(.18, f.x) * step(f.x, .82) * step(.25, f.y) * step(f.y, .78);
        float r = h(id + floor(vW.xz * .02));
        float lit = step(r, mix(.32, .62, uNight));
        float flick = .85 + .15 * sin(uTime * (1.0 + r * 3.0) + r * 60.0);
        vec3 wc = r < .12 ? vec3(1.0,.35,.7) : (r < .2 ? vec3(.3,1.0,.95) : vec3(1.0,.72,.42));
        c = mix(c, wc * (1.6 + uNight * 1.2) * flick, win * lit * step(1.2, vW.y));
        c = mix(c, c * .35, win * (1.0 - lit));
      } else c = vTint * .35;
      c = mix(c, uFog, fogF(length(cameraPosition - vW)));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

let lots = [];
const addLot = (x, z, w, d, h) => lots.push({ x, z, w, d, h });
const step = MOBILE ? 1.35 : 1;
// east side: dense blocks, taller toward downtown (around z -520)
for (let z = Z0; z > Z0 - CITY_LEN; z -= (10 + rnd() * 8) * step) {
  const core = Math.exp(-Math.pow((z + 560) / 220, 2));
  for (let row = 0; row < (MOBILE ? 4 : 6); row++) {
    const x = ROAD_W / 2 + 9 + row * 17 + rnd() * 5;
    const w = 8 + rnd() * 7, d = 8 + rnd() * 6;
    const h = (8 + rnd() * 22 + core * (40 + rnd() * 70)) * (1 + row * .12);
    addLot(x, z - rnd() * 4, w, d, h);
  }
}
// west side: a thin row of low beachfront buildings with gaps for the view
for (let z = Z0 - 20; z > Z0 - CITY_LEN; z -= 22 + rnd() * 30) {
  if (rnd() < .35) continue;
  addLot(-ROAD_W / 2 - 12, z, 7 + rnd() * 4, 8 + rnd() * 6, 6 + rnd() * 14);
}

// Downtown: one tower per role, oldest nearest, the current role tallest and farthest. Each carries a neon sign.
const roles = [...ctx.experience].reverse().slice(-8); // oldest first; keep the newest eight
const roleLots = roles.map((r, k) => ({ x: k % 2 ? 46 : 27, z: -830 - k * 17, w: 13, d: 11, h: 34 + k * (30 / Math.max(1, roles.length - 1)), role: r }));

// Keep the flythrough clean: no building may touch the camera path, a billboard, the sight line from a mission
// stop to its billboard, the Stats Tower, a role tower, the view of the role signs, or the Night Beach view.
const rectDist = (l, x, z) => Math.hypot(Math.max(Math.abs(x - l.x) - l.w / 2, 0), Math.max(Math.abs(z - l.z) - l.d / 2, 0));
const segDist = (l, a, b) => {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z))); let m = Infinity;
  for (let k = 0; k <= n; k++) m = Math.min(m, rectDist(l, a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n));
  return m;
};
const along = (o, ry, d) => ({ x: o.x + Math.cos(ry) * d, z: o.z - Math.sin(ry) * d }); // local +x of a y-rotated object
const CLEAR = [];
BOARDS.forEach(b => {
  CLEAR.push({ a: along(b, b.ry, -BW / 2 - 1), b: along(b, b.ry, BW / 2 + 1), r: 3, h: 0 });
  CLEAR.push({ a: { x: -b.side * 2.5, z: b.z + 26 }, b, r: 2.5, h: 6 });
});
CLEAR.push({ a: along(STATS, STATS.ry, -2), b: along(STATS, STATS.ry, STATS.gap * 4 + 2), r: 3, h: 0 });
roleLots.forEach(t => {
  CLEAR.push({ a: t, b: t, r: Math.hypot(t.w, t.d) / 2 + 2.5, h: 0 });
  CLEAR.push({ a: CAREER, b: { x: t.x, z: t.z + t.d / 2 }, r: 2, h: 30 });
});
const CONTACT = stops[N]; // the finale looks out to sea past the beachfront: keep that view and the lighthouse open
CLEAR.push({ a: CONTACT.pos, b: CONTACT.look, r: 4, h: 3 }, { a: CONTACT.pos, b: LIGHTHOUSE, r: 4, h: 3 });
const PATH = posCurve.getPoints(1200);
const blocked = l => PATH.some(p => l.h > p.y - 3 && rectDist(l, p.x, p.z) < 8)
  || CLEAR.some(c => l.h > c.h && segDist(l, c.a, c.b) < c.r);
lots = lots.filter(l => !blocked(l)).concat(roleLots);

const buildings = new THREE.InstancedMesh(bGeo, bMat, lots.length);
const tint = new Float32Array(lots.length * 3), seed = new Float32Array(lots.length);
const PAL = [[.34, .14, .42], [.22, .12, .38], [.42, .16, .36], [.16, .14, .32], [.3, .2, .46]];
const m4 = new THREE.Matrix4();
lots.forEach((l, i) => {
  m4.makeScale(l.w, l.h, l.d).setPosition(l.x, 0, l.z);
  buildings.setMatrixAt(i, m4);
  const p = PAL[i % PAL.length]; tint.set(p, i * 3); seed[i] = rnd();
});
bGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
bGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
buildings.frustumCulled = false;
scene.add(buildings);

/* neon: rooftop bars and vertical signs on the tallest towers */
const neonGeo = [];
const tall = lots.filter(l => l.h > 34 && l.x > 0);
tall.forEach((l, i) => {
  const c = NEON[i % NEON.length];
  const push = g => neonGeo.push(colorize(g, c));
  // a crown line around the roof
  push(new THREE.BoxGeometry(l.w + .3, .35, .3).translate(l.x, l.h - .6, l.z + l.d / 2));
  push(new THREE.BoxGeometry(.3, .35, l.d + .3).translate(l.x - l.w / 2, l.h - .6, l.z));
  if (i % 3 === 0 && !l.role) push(new THREE.BoxGeometry(.5, Math.min(18, l.h * .4), 2.2).translate(l.x - l.w / 2 - .3, l.h * .55, l.z + l.d * .2));
});
if (neonGeo.length) scene.add(new THREE.Mesh(mergeGeometries(neonGeo), glowMat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true }))));

/* streetlights along the avenue */
const lampN = Math.floor(CITY_LEN / 24) * 2;
const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(.12, .16, 7, 5).translate(0, 3.5, 0), new THREE.MeshBasicMaterial({ color: '#2a1838' }), lampN);
const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, .25, .5).translate(0, 7, 0), glowMat(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc59a').multiplyScalar(2.2), toneMapped: false })), lampN);
for (let i = 0; i < lampN; i++) {
  const side = i % 2 ? 1 : -1; const z = Z0 - Math.floor(i / 2) * 24;
  m4.makeTranslation(side * (ROAD_W / 2 + .8), 0, z); poles.setMatrixAt(i, m4);
  m4.makeTranslation(side * (ROAD_W / 2 + .1), 0, z); heads.setMatrixAt(i, m4);
}
scene.add(poles, heads);

/* palms on the beach side and along the median of the promenade.
   One shared, vertex-coloured geometry: a gently curving trunk and a crown of arched, drooping, V-folded fronds
   that go from deep teal at the crown to a lighter, sun-caught tip, so they read as palms rather than black spikes. */
function palmGeometry() {
  const TRUNK_A = new THREE.Color('#2a1a2c'), TRUNK_B = new THREE.Color('#3a2434');
  const paint = (g, fn) => {
    g.deleteAttribute('normal'); g.deleteAttribute('uv');
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { fn(c, pos.getY(i), i); c.toArray(col, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  const parts = [];
  for (let i = 0; i < 6; i++) { // trunk: stacked, slowly bending segments with alternating ring shades
    const g = new THREE.CylinderGeometry(.2 - i * .018, .25 - i * .018, 1.62, 6);
    g.translate(Math.pow(i / 5, 2) * 1.4, 0.8 + i * 1.55, 0);
    parts.push(paint(g, c => c.copy(i % 2 ? TRUNK_B : TRUNK_A)));
  }
  const BASE = new THREE.Color('#0c2427'), MID = new THREE.Color('#15443f'), TIP = new THREE.Color('#3f7f6c');
  const CROWN = new THREE.Vector3(1.42, 9.45, 0), SEG = 7, FRONDS = 11;
  for (let k = 0; k < FRONDS; k++) {
    const len = (k % 2 ? 3.9 : 4.7) * (.92 + ((k * 37) % 10) / 60);
    const lift = k % 3 === 0 ? .62 : .42;           // some fronds rise higher before they droop
    const pos = [], idx = [], cols = [];
    for (let j = 0; j <= SEG; j++) {
      const t = j / SEG;
      const x = len * t, y = len * (lift * t - .78 * t * t);
      const w = .62 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), .7) * (1 - .25 * t) + .02;
      const fold = w * .42;                          // V-fold: edges hang below the midrib
      pos.push(x, y - fold, -w, x, y, 0, x, y - fold, w);
      const c = new THREE.Color().copy(t < .5 ? BASE : MID).lerp(t < .5 ? MID : TIP, t < .5 ? t * 2 : (t - .5) * 2);
      const edge = c.clone().lerp(TIP, .25);       // a faint rim on the leaf edges
      cols.push(...edge.toArray(), ...c.toArray(), ...edge.toArray());
      if (j < SEG) { const o = j * 3; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    g.rotateZ(-.1 + ((k * 53) % 7) / 40).rotateY(k / FRONDS * Math.PI * 2 + (k % 2) * .18);
    g.translate(CROWN.x, CROWN.y, CROWN.z);
    parts.push(g);
  }
  return mergeGeometries(parts);
}
const palmSpots = [];
for (let z = Z0; z > Z0 - CITY_LEN; z -= MOBILE ? 26 : 16) {
  const nearBoard = z < MISSION_Z + 30 && z > MISSION_Z - F.length * MISSION_GAP - 10;
  if (!nearBoard) palmSpots.push([-ROAD_W / 2 - 3 - rnd() * 2, z + rnd() * 6]);
  if (rnd() < .6) palmSpots.push([-22 - rnd() * 6, z + rnd() * 8]);
}
// the low stretches of the flight (hero to Promenade, the beach finale) pass right over the palm rows: keep their crowns clear
for (let k = palmSpots.length - 1; k >= 0; k--) { const [x, z] = palmSpots[k]; if (PATH.some(p => p.y < 17 && Math.hypot(p.x - x, p.z - z) < 9)) palmSpots.splice(k, 1); }
const palms = new THREE.InstancedMesh(palmGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), palmSpots.length);
const q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
const pc = new THREE.Color();
const Y_AXIS = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
palmSpots.forEach(([x, z], i) => {
  const s = .85 + rnd() * .45;
  q.setFromAxisAngle(Y_AXIS, rnd() * Math.PI * 2);
  palms.setMatrixAt(i, m4.compose(pv.set(x, 0, z), q, sv.set(s, s, s)));
  palms.setColorAt(i, pc.setScalar(.8 + rnd() * .4)); // a little shade variation from tree to tree
});
scene.add(palms);

/* traffic: headlights come toward the camera, taillights drive away */
const CARS = MOBILE ? 36 : 80;
const carGeo = new THREE.BoxGeometry(1.4, .35, .5);
const headMat = glowMat(new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2dc').multiplyScalar(3), toneMapped: false }));
const tailMat = glowMat(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2850').multiplyScalar(3), toneMapped: false }));
const headCars = new THREE.InstancedMesh(carGeo, headMat, CARS / 2);
const tailCars = new THREE.InstancedMesh(carGeo, tailMat, CARS / 2);
const cars = Array.from({ length: CARS }, (_, i) => ({ z: Z0 - rnd() * CITY_LEN, lane: i % 2 ? (rnd() < .5 ? 2 : 6) : (rnd() < .5 ? -2 : -6), v: 14 + rnd() * 12 }));
headCars.frustumCulled = tailCars.frustumCulled = false;
scene.add(headCars, tailCars);
function updateCars(dt) {
  let h = 0, t = 0;
  for (const c of cars) {
    const toward = c.lane < 0; // west lanes drive toward +z
    c.z += (toward ? 1 : -1) * c.v * dt;
    if (c.z > Z0 + 40) c.z = Z0 - CITY_LEN; if (c.z < Z0 - CITY_LEN) c.z = Z0 + 40;
    m4.makeTranslation(c.lane, .7, c.z);
    if (toward) headCars.setMatrixAt(h++, m4); else tailCars.setMatrixAt(t++, m4);
  }
  headCars.count = h; tailCars.count = t;
  headCars.instanceMatrix.needsUpdate = tailCars.instanceMatrix.needsUpdate = true;
}
updateCars(0);

/* billboards on Mission Row: one per featured project, facing the avenue.
   Frames, posts, neon rims and name labels are merged into one mesh each; only the poster screens stay separate. */
const boards = [];
const frameMat = new THREE.MeshBasicMaterial({ color: '#1a0f28' });
const frameGeo = [], rimGeo = [], labelGeo = [];
const num = i => String(i + 1).padStart(2, '0');
const boardLabels = makeAtlas(F.length, 512, 64, (g, i, w, h) => {
  g.fillStyle = '#120820'; g.fillRect(0, 0, w, h);
  g.fillStyle = NEON_HEX[i % 4]; g.fillRect(0, 0, w, 3);
  g.textBaseline = 'middle';
  const tag = `MISSION ${num(i)}`;
  g.font = `500 24px ${FONT_M}`; const tw = g.measureText(tag).width;
  neonText(g, tag, 16, h / 2 + 2, NEON_HEX[i % 4], 10);
  g.font = `600 26px ${FONT_S}`; g.fillStyle = '#f3e8f7';
  g.fillText(ellipsize(g, '· ' + (F[i].title || ''), w - tw - 44), tw + 26, h / 2 + 2);
});
BOARDS.forEach((b, i) => {
  const p = F[i];
  const g = new THREE.Group();
  g.position.set(b.x, 0, b.z); g.rotation.y = b.ry; g.updateMatrix();
  const mat = new THREE.MeshBasicMaterial({ color: '#2a1838', toneMapped: false, fog: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), mat);
  screen.position.y = 11; screen.userData.slug = p.slug; screen.userData.i = i;
  g.add(screen);
  scene.add(g);
  frameGeo.push(new THREE.BoxGeometry(BW + 1, BH + 1, .6).translate(0, 11, -.35).applyMatrix4(g.matrix));
  frameGeo.push(new THREE.BoxGeometry(.8, 7, .8).translate(0, 3.5, -.4).applyMatrix4(g.matrix));
  const rim = new THREE.BoxGeometry(BW + 1.4, BH + 1.4, .2).translate(0, 11, -.5).applyMatrix4(g.matrix);
  colorize(rim, NEON[i % NEON.length]);
  rim.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(rim.attributes.position.count).fill(i), 1));
  rimGeo.push(rim);
  labelGeo.push(atlasPlane(14, 1.75, boardLabels.uv(i)).translate(0, 5, .06).applyMatrix4(g.matrix));
  boards.push({ g, screen, p });
  if (p.poster) loader.load(p.poster, tex => {
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    // cover-fit the poster into the 16:9 screen
    const a = tex.image.width / tex.image.height, s = BW / BH;
    if (a > s) { tex.repeat.set(s / a, 1); tex.offset.set((1 - s / a) / 2, 0); } else { tex.repeat.set(1, a / s); tex.offset.set(0, (1 - a / s) / 2); }
    mat.map = tex; mat.color.setScalar(MOBILE ? 1 : .72); mat.needsUpdate = true; // keep posters under the bloom threshold
  });
});
// neon rims: the active board breathes slowly (a steady lift with reduced motion, since uTime is frozen)
const rimMat = new THREE.ShaderMaterial({
  toneMapped: false,
  uniforms: { uTime: U.uTime, uActive: { value: 0 }, uBoost: { value: 1 } },
  vertexShader: `attribute vec3 color; attribute float aId; uniform float uActive; varying vec3 vC; varying float vOn;
    void main(){ vC = color; vOn = 1.0 - step(.5, abs(aId - uActive)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform float uTime, uBoost; varying vec3 vC; varying float vOn;
    void main(){ gl_FragColor = vec4(vC * uBoost * (1.0 + vOn * (.3 + .25 * sin(uTime * 2.2))), 1.0);
      #include <colorspace_fragment>
    }`,
});
if (F.length) {
  scene.add(new THREE.Mesh(mergeGeometries(frameGeo), frameMat));
  scene.add(new THREE.Mesh(mergeGeometries(rimGeo), rimMat));
  scene.add(new THREE.Mesh(mergeGeometries(labelGeo), new THREE.MeshBasicMaterial({ map: boardLabels.tex, toneMapped: false })));
}
// scanlines and a slow sweep over the active poster (one mesh, moved to whichever board is active)
const scan = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  vertexShader: VERT_UV,
  fragmentShader: `uniform float uTime; varying vec2 vUv;
    void main(){
      float line = step(.5, fract(vUv.y * 64.0 + uTime * .5));
      float sweep = exp(-pow((vUv.y - 1.15 + fract(uTime * .16) * 1.3) * 8.0, 2.0));
      float edge = smoothstep(.44, .5, max(abs(vUv.x - .5), abs(vUv.y - .5)));
      gl_FragColor = vec4(vec3(1.0,.55,.8) * (line * .04 + sweep * .07 + edge * .12), 1.0);
      #include <colorspace_fragment>
    }`,
}));
scan.position.set(0, 11, .03);

/* Stats Tower: five neon bars sized by the top five skill levels, with the skill names lit up the front */
const topSkills = ctx.skills.filter(s => s && s.name).sort((a, b) => (+b.level || 0) - (+a.level || 0)).slice(0, 5);
const barH = topSkills.map(s => 6 + clamp(+s.level || 0, 0, 100) * .26);
const statsTower = new THREE.Group();
const statsMat = glowMat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
if (topSkills.length) {
  statsTower.add(new THREE.Mesh(mergeGeometries(barH.map((h, i) => colorize(new THREE.BoxGeometry(2.2, h, 2.2).translate(i * STATS.gap, h / 2, 0), NEON[i % 4]))), statsMat));
  const PW = topSkills.length * STATS.gap, PH = Math.max(...barH) + 3.2;
  // keep the canvas the plane's shape (same px per unit both ways) so one or two skills don't stretch the text
  const label = makeAtlas(1, Math.round(Math.min(512, 1024 * PW / PH)), Math.round(Math.min(1024, 512 * PH / PW)), (g, _, w, h) => {
    const col = w / topSkills.length, px = h / PH;
    topSkills.forEach((s, i) => {
      const cx = (i + .5) * col, top = h - barH[i] * px, c = NEON_HEX[i % 4];
      g.fillStyle = 'rgba(10,5,20,.82)'; roundRect(g, cx - 24, top + 1.2 * px, 48, (barH[i] - 2.4) * px, 10); g.fill();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `400 24px ${FONT_D}`; neonText(g, String(s.level ?? ''), cx, top - 1.4 * px, c, 12);
      g.save(); g.translate(cx, top + barH[i] * px / 2); g.rotate(-Math.PI / 2);
      const nm = String(s.name).toUpperCase();
      fitFont(g, nm, 400, 34, FONT_D, (barH[i] - 5) * px);
      neonText(g, ellipsize(g, nm, (barH[i] - 4) * px), 0, 2, c, 12);
      g.restore();
    });
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: label.tex, transparent: true, depthWrite: false, toneMapped: false }));
  plane.position.set((topSkills.length - 1) * STATS.gap / 2, PH / 2, 1.16);
  statsTower.add(plane);
}
statsTower.position.set(STATS.x, 0, STATS.z);
statsTower.rotation.y = STATS.ry;
scene.add(statsTower);

/* Downtown role signs: company in neon, role and dates underneath (one atlas, one mesh) */
if (roleLots.length) {
  const roleAtlas = makeAtlas(roleLots.length, 512, 176, (g, k, w, h) => {
    const r = roleLots[k].role, c = NEON_HEX[k % 4];
    g.fillStyle = '#0d0618'; g.fillRect(0, 0, w, h);
    g.strokeStyle = c; g.lineWidth = 4; g.shadowColor = c; g.shadowBlur = 12; roundRect(g, 10, 10, w - 20, h - 20, 18); g.stroke(); g.shadowBlur = 0;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const name = String(r.companyShort || r.company).toUpperCase();
    fitFont(g, name, 400, 56, FONT_D, w - 60); neonText(g, ellipsize(g, name, w - 60), w / 2, 70, c, 16);
    const title = String(r.title || '');
    if (fitFont(g, title, 500, 21, FONT_M, w - 60) < 15) g.font = `500 15px ${FONT_M}`;
    g.fillStyle = '#eadcf2'; g.fillText(ellipsize(g, title, w - 60), w / 2, 118);
    g.font = `500 17px ${FONT_M}`; g.fillStyle = '#b9a6c8'; g.fillText(ellipsize(g, String(r.when || '').replace(/\s*\(.*$/, ''), w - 60), w / 2, 146);
  });
  const geo = roleLots.map((t, k) => atlasPlane(t.w * .94, t.w * .94 * 176 / 512, roleAtlas.uv(k)).translate(t.x, t.h - 3.4, t.z + t.d / 2 + .06));
  scene.add(new THREE.Mesh(mergeGeometries(geo), new THREE.MeshBasicMaterial({ map: roleAtlas.tex, toneMapped: false })));
}

/* Skyline Roofs: rooftop signs quoting the recommendations (short excerpt + name), tilted up at the high camera */
const VOICES = stops.find(s => s.id === 'voices').pos;
// prefer a sentence about the owner: starts with their first name (from data.json) or He/His.
// Vowels after the first letter are loose so spelling variants in recommendations still match (Munes / Munis).
const reEsc = t => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const looseName = n => reEsc(n.charAt(0)) + reEsc(n.slice(1)).replace(/[aeiouy]/gi, '[aeiouy]');
const LEAD = new RegExp(`^(${[...new Set([P.firstName, P.shortName].filter(Boolean))].map(looseName).concat('He', 'His').join('|')})\\b`, 'u');
const excerpt = text => {
  const parts = String(text).replace(/\s+/g, ' ').split(/(?<=[.!;])\s+/).map(x => x.trim().replace(/[;,]$/, ''));
  const ok = parts.filter(x => x.length >= 36 && x.length <= 92);
  const best = ok.find(x => LEAD.test(x)) || ok[0] || parts[0] || '';
  return best.length > 92 ? best.slice(0, 90).replace(/\s+\S*$/, '') + '…' : best;
};
const quotes = ctx.testimonials.filter(t => t && String(t.text || '').trim()).slice(0, MOBILE ? 4 : 6).map(t => ({ text: excerpt(t.text), name: String(t.name || '') }));
const roofLots = [];
{
  const cand = lots.filter(l => !l.role && l.x > 12 && l.x < 62 && l.z < -925 && l.z > -1080 && l.h < 66);
  for (let k = 0, z = -938; k < quotes.length && z > -1090; z -= 24) {
    const pickL = cand.filter(l => !roofLots.includes(l) && roofLots.every(o => Math.abs(o.z - l.z) > 16 || Math.abs(o.x - l.x) > 20))
      .sort((a, b) => (Math.abs(a.z - z) + Math.abs(a.x - 30) * .4) - (Math.abs(b.z - z) + Math.abs(b.x - 30) * .4))[0];
    if (pickL && Math.abs(pickL.z - z) < 18) { roofLots.push(pickL); k++; }
  }
}
if (roofLots.length) {
  const SW = 12, SH = SW * 192 / 512;
  const quoteAtlas = makeAtlas(roofLots.length, 512, 192, (g, k, w, h) => {
    const qd = quotes[k], c = NEON_HEX[(k + 1) % 4];
    g.fillStyle = '#0e0719'; g.fillRect(0, 0, w, h);
    g.fillStyle = c; g.fillRect(0, 0, 6, h);
    g.textBaseline = 'alphabetic';
    g.font = `400 46px ${FONT_D}`; neonText(g, '“', 24, 58, c, 10);
    g.font = `600 25px ${FONT_S}`; g.fillStyle = '#f5ecf8';
    wrapLines(g, qd.text, w - 92, 3).forEach((line, n) => g.fillText(line, 64, 46 + n * 32));
    g.font = `500 19px ${FONT_M}`; if (qd.name) neonText(g, ellipsize(g, '— ' + qd.name, w - 84), 64, h - 22, c, 8);
  });
  const signGeo = [], backGeo = [], e = new THREE.Euler(), mm = new THREE.Matrix4();
  roofLots.forEach((l, k) => {
    e.set(-.3, Math.atan2(VOICES.x - l.x, VOICES.z - l.z), 0, 'YXZ');
    mm.compose(pv.set(l.x, l.h + 4.4, l.z), q.setFromEuler(e), ONE);
    signGeo.push(atlasPlane(SW, SH, quoteAtlas.uv(k)).applyMatrix4(mm));
    backGeo.push(new THREE.BoxGeometry(SW + .4, SH + .4, .3).translate(0, 0, -.2).applyMatrix4(mm));
    for (const sx of [-SW * .35, SW * .35]) backGeo.push(new THREE.BoxGeometry(.3, 2.6, .3).translate(sx, -SH / 2 - 1.2, -.2).applyMatrix4(mm));
  });
  scene.add(new THREE.Mesh(mergeGeometries(signGeo), new THREE.MeshBasicMaterial({ map: quoteAtlas.tex, toneMapped: false })));
  scene.add(new THREE.Mesh(mergeGeometries(backGeo), frameMat));
}

/* Night Beach: a lighthouse on a rock; its beams sweep once the tour reaches the contact stop after dark */
const lhBody = [
  colorize(new THREE.CylinderGeometry(7, 9, 2.4, 9).translate(0, .6, 0), new THREE.Color('#1c1026')),
  ...[0, 1, 2, 3].map(k => colorize(new THREE.CylinderGeometry(1.9 - (k + 1) * .14, 1.9 - k * .14, 4, 12).translate(0, 1.8 + 2 + k * 4, 0), new THREE.Color(k % 2 ? '#8a6f9c' : '#3a2150'))),
  colorize(new THREE.CylinderGeometry(1.9, 1.9, .5, 12).translate(0, 17.9, 0), new THREE.Color('#2a1838')),
  colorize(new THREE.ConeGeometry(1.5, 1.8, 12).translate(0, 20.6, 0), new THREE.Color('#2a1838')),
];
const lighthouse = new THREE.Mesh(mergeGeometries(lhBody), new THREE.MeshBasicMaterial({ vertexColors: true }));
lighthouse.position.set(LIGHTHOUSE.x, -.6, LIGHTHOUSE.z);
const lampBase = new THREE.Color('#ffe2a8').multiplyScalar(MOBILE ? 1.5 : 2.4);
const lamp = new THREE.Mesh(new THREE.SphereGeometry(.95, 12, 8), new THREE.MeshBasicMaterial({ color: lampBase.clone(), toneMapped: false }));
lamp.position.set(LIGHTHOUSE.x, 18.4, LIGHTHOUSE.z);
const beamMat = new THREE.ShaderMaterial({
  uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  vertexShader: VERT_UV,
  fragmentShader: `uniform float uA; varying vec2 vUv;
    void main(){ gl_FragColor = vec4(vec3(1.0,.88,.66) * uA * (.06 + .94 * pow(vUv.y, 1.7)) * .24, 1.0);
      #include <colorspace_fragment>
    }`,
});
const cone = a => new THREE.ConeGeometry(6, 80, 18, 1, true).translate(0, -40, 0).rotateZ(a);
const beam = new THREE.Mesh(mergeGeometries([cone(Math.PI / 2 - .05), cone(-Math.PI / 2 + .05)]), beamMat);
beam.position.copy(lamp.position); beam.visible = false;
scene.add(lighthouse, lamp, beam);

/* ---------------- scroll position of each stop ---------------- */
let keys = [];
function layout() {
  const vh = innerHeight, max = document.documentElement.scrollHeight - vh;
  const top = el => el.getBoundingClientRect().top + scrollY;
  const center = id => { const el = document.getElementById(id); return top(el) + el.offsetHeight / 2 - vh / 2; };
  const mTop = top(missionsEl), mRun = missionsEl.offsetHeight - vh;
  keys = stops.map((s, i) => {
    if (s.id === 'hero') return 0;
    if (s.id === 'missions') { const k = i - M0; return mTop + (F.length > 1 ? k / (F.length - 1) : 0) * mRun; }
    if (s.id === 'contact') return max;
    return clamp(center(s.id), 0, max);
  });
  for (let i = 1; i < keys.length; i++) keys[i] = Math.max(keys[i], keys[i - 1] + 1);
}
function uFromScroll(y) {
  if (y <= keys[0]) return 0;
  for (let i = 1; i < keys.length; i++) if (y <= keys[i]) return (i - 1 + (y - keys[i - 1]) / (keys[i] - keys[i - 1])) / N;
  return 1;
}

/* ---------------- post ---------------- */
// Light shafts, tuned for the city: 24 taps instead of 36 over the same reach (same look, a third less work),
// and the pass is switched off entirely whenever the shafts have faded out.
const RaysLite = {
  uniforms: { tDiffuse: { value: null }, uSun: { value: null }, uStrength: { value: .35 }, uOn: { value: 1 } },
  vertexShader: VERT_UV,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uStrength, uOn; varying vec2 vUv;
    void main(){
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      vec2 st = (vUv - uSun) / 24.;
      vec2 uv = vUv; float w = 1.; vec3 acc = vec3(0.);
      for (int i = 0; i < 24; i++) {
        uv -= st;
        acc += max(texture2D(tDiffuse, clamp(uv, 0., 1.)).rgb - .86, 0.) * w;
        w *= .93;
      }
      float fall = 1. - smoothstep(.0, .9, distance(vUv, uSun));
      gl_FragColor = vec4(base + acc / 24. * uStrength * 4. * fall * uOn, 1.);
    }`,
};
let composer = null, bloom = null, outPass = null, rays = null, lens = null;
const sunNdc = new THREE.Vector3();
if (!MOBILE) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .85, .55, .82);
  composer.addPass(bloom);
  outPass = new OutputPass(); composer.addPass(outPass);
  rays = new ShaderPass(RaysLite); rays.uniforms.uSun.value = new THREE.Vector2(.5, .6); rays.uniforms.uOn.value = 0; rays.enabled = false; composer.addPass(rays);
  lens = new ShaderPass(LensShader); lens.uniforms.uGrain.value = .05; composer.addPass(lens);
}

/* ---------------- HUD ---------------- */
const districts = $$('main > [data-name]').filter(el => !el.hidden).map((el, i) => ({ id: el.id, name: el.dataset.name, el, n: i + 1 }));
districts.forEach(d => d.el.setAttribute('tabindex', '-1'));
$('#districtLinks').innerHTML = districts.slice(1).map(d => `<li><button type="button" data-go="${d.id}">${esc(d.name)}</button></li>`).join('');
$('#mapMenuList').innerHTML = districts.map(d => `<li><button type="button" data-go="${d.id}"><span class="mono">${String(d.n).padStart(2, '0')}</span>${esc(d.name)}</button></li>`).join('');

// minimap: a local top-down map that follows and turns with the camera, inside a progress ring.
// Ring ticks mark the districts; clicking one drives there. Lots are one <path>, and the map only moves
// when the camera has moved enough to show.
const mapSvg = $('#mapSvg');
const pinStops = districts.map(d => stops.findIndex(s => s.id === d.id));
// the tour runs over 95% of the ring: on a full circle the first and last ticks (Neon Coast, Night Beach) sat on
// the same spot, one hiding the other
const R = 72, CIRC = 2 * Math.PI * R, ARC = .95;
const tickXY = k => { const a = (pinStops[k] / N) * ARC * Math.PI * 2 - Math.PI / 2; return [80 + Math.cos(a) * R, 80 + Math.sin(a) * R]; };
const rect = (x, z, w, d, cls) => `<rect class="${cls}" x="${(x - w / 2).toFixed(1)}" y="${(z - d / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${d.toFixed(1)}"/>`;
const routeD = posCurve.getPoints(200).map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.z.toFixed(1)).join('');
const lotsD = lots.map(l => `M${(l.x - l.w / 2).toFixed(1)} ${(l.z - l.d / 2).toFixed(1)}h${l.w.toFixed(1)}v${l.d.toFixed(1)}h${(-l.w).toFixed(1)}z`).join('');
mapSvg.innerHTML = `
  <defs><linearGradient id="mapGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset=".5" stop-color="#ff4f9a"/><stop offset="1" stop-color="#b04dff"/></linearGradient>
  <clipPath id="mapClip"><circle cx="80" cy="80" r="64"/></clipPath></defs>
  <g clip-path="url(#mapClip)"><g id="mapWorld">
    <rect class="m-sea" x="-2000" y="-2000" width="${2000 - 26}" height="4000"/>
    <rect class="m-sand" x="-26" y="-2000" width="18" height="4000"/>
    <path class="m-lot" d="${lotsD}"/>
    <rect class="m-road" x="${-ROAD_W / 2}" y="-2000" width="${ROAD_W}" height="4000"/>
    <path class="m-route" d="${routeD}"/>
    ${BOARDS.map(b => rect(b.x, b.z, 12, 4, 'm-board')).join('')}
    ${pinStops.map(si => { const p = stops[si].look; return `<circle class="m-pin" cx="${p.x.toFixed(1)}" cy="${p.z.toFixed(1)}" r="5"/>`; }).join('')}
  </g></g>
  <path class="me" d="M80 72 L86 88 L80 84 L74 88 Z"/>
  <circle class="ring" cx="80" cy="80" r="${R}"/>
  <circle class="ring-done" id="mapDone" cx="80" cy="80" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC}" transform="rotate(-90 80 80)"/>
  ${pinStops.map((_, k) => { const [x, y] = tickXY(k); return `<circle class="pin" data-k="${k}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5"><title>${esc(districts[k].name)}</title></circle>`; }).join('')}`;
const mapDone = $('#mapDone'), mapWorld = $('#mapWorld'), progFill = $('#progFill');
const MAP_S = MOBILE ? .5 : .42;
let mapX = Infinity, mapZ = 0, mapHead = 0, mapOff = '', progU = -1;
function updateMap() {
  const head = Math.atan2(camLook.x - camPos.x, -(camLook.z - camPos.z)) * 180 / Math.PI;
  if (Math.abs(camPos.x - mapX) > .5 || Math.abs(camPos.z - mapZ) > .5 || Math.abs(head - mapHead) > .5) {
    mapX = camPos.x; mapZ = camPos.z; mapHead = head;
    mapWorld.setAttribute('transform', `translate(80 80) rotate(${(-head).toFixed(1)}) scale(${MAP_S}) translate(${(-camPos.x).toFixed(1)} ${(-camPos.z).toFixed(1)})`);
  }
  const off = (CIRC * (1 - u * ARC)).toFixed(1);
  if (off !== mapOff) { mapOff = off; mapDone.setAttribute('stroke-dashoffset', off); }
  if (Math.abs(u - progU) > .0015) { progU = u; progFill.style.transform = `scaleX(${u.toFixed(4)})`; }
}

/* ---------------- scroll + travel ---------------- */
let lenis = null;
const hasLibs = window.gsap && window.Lenis;
if (hasLibs) {
  lenis = new Lenis({ lerp: REDUCED ? 1 : .09, wheelMultiplier: .9, touchMultiplier: 1.2 });
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
// Fast travel: short hops are quick, long trips cap at 1.8 s. While travelling only the destination is announced.
let travel = null;
function travelTo(stop) {
  const y = keys[stop], from = lenis ? lenis.scroll : scrollY;
  const dur = REDUCED ? 0 : clamp(.55 + Math.abs(y - from) / innerHeight * .16, .55, 1.8);
  travel = { id: stops[stop].id, stop, until: performance.now() + dur * 1000 + 2500 };
  if (lenis) lenis.scrollTo(y, { duration: dur, immediate: REDUCED, easing: t => 1 - Math.pow(1 - t, 4) });
  else scrollTo({ top: y, behavior: REDUCED ? 'auto' : 'smooth' });
}
for (const ev of ['wheel', 'touchstart']) addEventListener(ev, () => { travel = null; }, { passive: true });
const districtHeading = id => (id === 'missions' ? $('#mTitle') : document.getElementById(id)?.querySelector('h1, h2'));
function goDistrict(id, focus = false) {
  if (id === 'missions' && !F.length) id = districts[1]?.id || 'hero'; // no Mission Row: "Start the tour" goes to the next district
  const i = stops.findIndex(s => s.id === id); if (i < 0) return;
  travelTo(i);
  if (focus) { const h = districtHeading(id); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }
}
document.addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (go) { e.preventDefault(); goDistrict(go.dataset.go, true); return; }
  const pin = e.target.closest('.pin');
  if (pin) { goDistrict(districts[+pin.dataset.k].id); return; }
  const dot = e.target.closest('#mDots button');
  if (dot) goMission(+dot.dataset.i);
});
// clicking the map outside a tick opens the fast-travel list (the only district menu on small screens)
const mapEl = $('#map'), mapMenu = $('#mapMenu');
function toggleMenu(open, moveFocus = false) {
  mapMenu.hidden = !open; mapEl.setAttribute('aria-expanded', String(open));
  if (open && moveFocus) (mapMenu.querySelector('button.on') || mapMenu.querySelector('button'))?.focus();
}
mapEl.addEventListener('click', e => { if (!e.target.closest('.pin')) toggleMenu(mapMenu.hidden, true); });
mapEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleMenu(mapMenu.hidden, true); } });
document.addEventListener('click', e => { if (!mapMenu.hidden && (e.target.closest('#mapMenu button') || !e.target.closest('#mapMenu, #map'))) toggleMenu(false); });

/* mission card */
let mission = -1, announceMission = -1;
const mLive = $('#mLive');
function setMission(i) {
  const p = F[i];
  if (i === mission || !p) return; mission = i;
  $('#mNo').textContent = `Mission ${num(i)} / ${num(F.length - 1)} · ${p.catLabel}${p.date ? ' · ' + p.date : ''}`;
  $('#mTitle').textContent = p.title || '';
  $('#mDesc').textContent = p.desc; $('#mDesc').hidden = !p.desc;
  $('#mStack').innerHTML = p.stack.slice(0, MOBILE ? 4 : 7).map(s => `<span>${esc(s)}</span>`).join('');
  const l = p.links[0];
  $('#mLink').hidden = !l; if (l) { $('#mLink').href = safeUrl(l.url); $('#mLink span').textContent = l.text; }
  $$('#mDots button').forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-current', k === i ? 'true' : 'false'); });
  rimMat.uniforms.uActive.value = i;
  boards[i]?.g.add(scan);
  // only changes the visitor asked for (dots, arrow keys) are announced, not every card passed while scrolling
  if (i === announceMission) { mLive.textContent = `Mission ${i + 1} of ${F.length}: ${p.title}`; announceMission = -1; }
  if (window.gsap && !REDUCED) gsap.fromTo('#mission > *', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .45, stagger: .04, ease: 'power3.out', overwrite: true });
}
function goMission(i) { announceMission = i === mission ? -1 : i; travelTo(M0 + i); }
$('#mStart').addEventListener('click', () => { if (F[mission]) cs.open(F[mission].slug, F); });
setMission(0);

/* district banner */
let current = '';
function setDistrict(id) {
  if (id === current) return;
  const d = districts.find(x => x.id === id); if (!d) return;
  // while fast-travelling, districts passed on the way change silently; only the destination gets the banner
  if (travel && id !== travel.id && performance.now() < travel.until) return;
  current = id;
  $$('#districtLinks button').forEach(b => b.classList.toggle('on', b.dataset.go === id));
  $$('.pin').forEach((p, k) => p.classList.toggle('on', districts[k].id === id));
  $$('#mapMenuList button').forEach(b => b.classList.toggle('on', b.dataset.go === id));
  $('#mapLabel').textContent = d.name;
  if (!window.gsap) return;
  $('#bannerNo').textContent = `District ${d.n} of ${districts.length}`;
  $('#bannerName').textContent = d.name;
  gsap.killTweensOf('#banner');
  if (REDUCED) { gsap.set('#banner', { opacity: 1 }); gsap.to('#banner', { opacity: 0, delay: 1.4, duration: 0 }); return; }
  gsap.timeline().fromTo('#banner', { opacity: 0, y: 16, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .5, ease: 'power3.out' }).to('#banner', { opacity: 0, y: -10, duration: .5, delay: 1.1 });
}

/* keyboard: ← → missions, [ ] districts, M map, Esc closes the map */
addEventListener('keydown', e => {
  if (cs.isOpen || loading()) return; // the case view has its own keys (Esc, arrows); nothing moves under the loader
  if (e.key === 'Escape' && !mapMenu.hidden) { toggleMenu(false); mapEl.focus(); return; }
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable], .tm-track')) return;
  const at = travel ? travel.stop : Math.round(u * N);
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const mi = at - M0, fwd = e.key === 'ArrowRight';
    // → before Mission Row enters it, ← after it returns to the last mission; never jump the opposite way
    if (!F.length || (fwd && mi >= F.length - 1) || (!fwd && mi <= 0)) return;
    const next = fwd ? Math.max(mi + 1, 0) : Math.min(mi - 1, F.length - 1);
    e.preventDefault(); goMission(next);
  } else if (e.key === ']' || e.key === '[') {
    const k = districts.findIndex(d => d.id === (travel ? travel.id : stops[at].id));
    const next = clamp(k + (e.key === ']' ? 1 : -1), 0, districts.length - 1);
    if (next === k) return;
    e.preventDefault(); goDistrict(districts[next].id, true);
  } else if (e.key === 'm' || e.key === 'M') {
    e.preventDefault(); toggleMenu(mapMenu.hidden, true); if (mapMenu.hidden) mapEl.focus();
  }
});

/* raycast billboards */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const screens = boards.map(b => b.screen);
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(screens)[0]?.object;
}
// panels sit over the canvas, so listen on the window and ignore clicks on UI
const overUI = e => e.target.closest('#loader, .panel, nav, .map, .map-menu, button, a, input, textarea, select, summary, label, .cs');
addEventListener('click', e => { if (overUI(e) || cs.isOpen) return; const o = pick(e); if (o) cs.open(o.userData.slug, F); });
const mouse = { x: 0, y: 0 };
const tip = $('#bbTip');
if (!MOBILE) addEventListener('pointermove', e => {
  mouse.x = e.clientX / innerWidth - .5; mouse.y = e.clientY / innerHeight - .5;
  const o = !cs.isOpen && !overUI(e) ? pick(e) : null;
  document.body.style.cursor = o ? 'pointer' : '';
  if (o) {
    const i = o.userData.i;
    tip.textContent = `Mission ${num(i)} · ${F[i].title}`;
    tip.hidden = false;
    tip.style.transform = `translate(${Math.max(12, Math.min(e.clientX + 16, innerWidth - tip.offsetWidth - 12))}px, ${Math.min(e.clientY + 18, innerHeight - tip.offsetHeight - 12)}px)`;
  }
  tip.hidden = !o;
}, { passive: true });

/* case view: stop scrolling and the render loop while it is open */
let paused = false;
const loading = () => document.body.classList.contains('loading');
addEventListener('case:open', () => { lenis?.stop(); paused = true; tip.hidden = true; document.body.style.cursor = ''; });
addEventListener('case:close', () => {
  if (!loading()) lenis?.start(); paused = false;
  if (keepU !== null) { const y = scrollFromU(keepU); keepU = null; if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y); }
});
// a deep link (#/p/slug) opens the case before these listeners exist
if (cs.isOpen) { paused = true; lenis?.stop(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) clock.getDelta(); });
// GPU reset (common on phones when memory runs low): three.js rebuilds its GL state on restore; skip frames meanwhile
let glLost = false;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); glLost = true; });
canvas.addEventListener('webglcontextrestored', () => { glLost = false; clock.getDelta(); });

/* ---------------- frame loop ---------------- */
const clock = new THREE.Clock();
let u = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
const setDpr = cap => {
  const pr = Math.min(devicePixelRatio, cap);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  if (composer) { composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); }
};
const gate = governor([
  // 1: drop the light shafts and the lens pass, cap the pixel ratio
  () => {
    for (const p of [rays, lens]) if (p && composer) { composer.removePass(p); p.dispose(); }
    rays = lens = null;
    setDpr(1.15);
  },
  // 2: drop bloom (free its render targets) and calm the neon so it doesn't clip without it
  () => {
    if (!composer) return;
    composer.dispose(); bloom?.dispose(); outPass?.dispose();
    composer = bloom = outPass = null;
    glowK = .5;
    GLOW.forEach(m => m.color.multiplyScalar(glowK));
    rimMat.uniforms.uBoost.value = glowK;
  },
  // 3: native-ish resolution
  () => setDpr(1),
]);
const iNight = stops.findIndex(s => s.id === 'voices') / N;
function frame(now) {
  requestAnimationFrame(frame);
  if (!gate(now)) return;
  const raw = clock.getDelta(), dt = Math.min(raw, .05);
  if (paused || glLost) return;
  const t = clock.elapsedTime;
  if (!REDUCED) U.uTime.value = t;
  const target = uFromScroll(scrollY);
  u = REDUCED ? target : u + (target - u) * (1 - Math.exp(-Math.min(raw, .5) * 5));
  posCurve.getPoint(clamp(u, 0, 1), camPos);
  lookCurve.getPoint(clamp(u, 0, 1), camLook);
  if (!REDUCED) {
    camPos.x += Math.sin(t * .4) * .35 + mouse.x * 2.2;
    camPos.y += Math.sin(t * .55) * .25 - mouse.y * 1.2;
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  sky.position.set(camPos.x, 0, camPos.z);

  // dusk turns to night from Skyline Roofs onward
  const night = smooth(iNight, 1, u);
  U.uNight.value = night;
  sky.material.uniforms.uSunY.value = .16 - night * .24;
  scene.fog.color.copy(FOG_DUSK).lerp(FOG_NIGHT, night);
  if (rays) { // light shafts from the sun's place on screen; they fade with nightfall or when the sun leaves the view
    const sy = sky.material.uniforms.uSunY.value;
    sunNdc.set(0, sy, -1).normalize().multiplyScalar(500).add(camera.position).project(camera);
    const onScreen = sunNdc.z < 1 && Math.abs(sunNdc.x) < 1.4 && sunNdc.y > -1.2 && sunNdc.y < 1.4;
    rays.uniforms.uSun.value.set(sunNdc.x * .5 + .5, sunNdc.y * .5 + .5);
    const want = onScreen ? (1 - night) * (1 - Math.min(1, Math.max(0, Math.abs(sunNdc.x) - .6) * 1.5)) : 0;
    rays.uniforms.uOn.value += (want - rays.uniforms.uOn.value) * Math.min(1, dt * 4);
    rays.enabled = rays.uniforms.uOn.value > .01;
  }
  if (lens && !REDUCED) lens.uniforms.uTime.value = t;

  // Night Beach finale: the lamp warms up at night, the beams sweep once the contact stop is reached
  lamp.material.color.copy(lampBase).multiplyScalar((.25 + .75 * night) * glowK);
  const fin = smooth(N - 1.4, N - .1, u * N) * (.35 + .65 * night);
  beamMat.uniforms.uA.value = fin * glowK;
  beam.visible = !REDUCED && fin > .01;
  if (beam.visible) beam.rotation.y += dt * .6;

  if (!REDUCED) updateCars(dt);

  // HUD from the nearest stop
  const s = Math.round(u * N), id = stops[s].id;
  if (travel && (s === travel.stop || performance.now() > travel.until)) travel = null;
  setDistrict(id);
  if (id === 'missions') setMission(clamp(s - M0, 0, F.length - 1));
  else if (u * N < M0) setMission(0); else if (u * N > M0 + F.length) setMission(F.length - 1);
  updateMap();

  if (composer) composer.render(); else renderer.render(scene, camera);
}

// On wide screens the panels sit on the left, so shift the 3D focus into the right half.
function frameCamera() {
  camera.aspect = innerWidth / innerHeight;
  if (innerWidth > 1100) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * .14, 0, innerWidth, innerHeight);
  // on tall phones the mission card fills the lower half, so lift the scene into the top half
  else if (innerHeight > innerWidth * 1.2) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * .17, innerWidth, innerHeight);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
frameCamera();
// scroll position for a tour position u (the inverse of uFromScroll)
function scrollFromU(v) {
  const x = clamp(v, 0, 1) * N, i = Math.min(Math.floor(x), N - 1);
  return keys[i] + (x - i) * (keys[i + 1] - keys[i]);
}
let lastW = innerWidth, keepU = null; // keepU: tour position to restore when a case closed over a width change
addEventListener('resize', () => {
  frameCamera();
  renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight);
  // a width change (rotation, window resize) reflows every district, so the same scrollY now means another place:
  // keep the visitor where they were. Height-only changes (mobile URL bar) are left alone so a touch scroll is not fought.
  const keep = innerWidth !== lastW && !travel && !cs.isOpen ? u : null;
  if (innerWidth !== lastW && cs.isOpen && keepU === null) keepU = u; // rotated while a case is open: restore on close
  lastW = innerWidth;
  layout();
  lenis?.resize();
  if (travel) travelTo(travel.stop); // a fast travel in flight re-targets its stop's new scroll position
  else if (keep !== null) { const y = scrollFromU(keep); if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y); }
});
new ResizeObserver(layout).observe(document.querySelector('main'));
layout();

// Phones: panels scroll over a full-screen scene, so the outgoing panel used to linger at the top while the next
// mission card rose at the bottom. Fade each panel by its own position (out early near the top, in only once it is
// well inside the screen) so one panel owns the screen at a time, and tuck the minimap while a panel crosses it.
const NARROW = matchMedia('(max-width: 820px), (max-height: 520px) and (orientation: landscape)');
const fadePanels = $$('main .district:not(#hero) .panel');
const missionCard = $('#mission');
const footEl = $('.foot');
let fadeQueued = false;
function fadeStep() {
  fadeQueued = false;
  const h = innerHeight, narrow = NARROW.matches;
  // the map's own box without its tuck transform (scaled from the bottom-right corner): measuring the scaled box made
  // the tuck switch itself off and on again at the edges while scrolling
  const mb = mapEl.getBoundingClientRect(), mr = { right: mb.right, bottom: mb.bottom, left: mb.right - mapEl.offsetWidth, top: mb.bottom - mapEl.offsetHeight };
  const hits = r => r.bottom > mr.top + 8 && r.top < mr.bottom && r.right > mr.left && r.left < mr.right;
  // read every box first, then write, so the loop does not force a style flush per panel on slow phones
  const items = fadePanels.map(el => { const r = el.getBoundingClientRect(); return { el, r, a: narrow ? Math.min(smooth(h * .2, h * .5, r.bottom), 1 - smooth(h * .62, h * .9, r.top)) : 1 }; });
  // the mission card lives in a sticky stage: it shows only while the stage is (nearly) pinned
  if (!missionsEl.hidden) {
    const s = missionsEl.getBoundingClientRect();
    items.push({ el: missionCard, r: missionCard.getBoundingClientRect(), a: narrow ? Math.min(1 - smooth(h * .06, h * .3, s.top), smooth(h * .62, h * .92, s.bottom)) : 1 });
  }
  let overMap = false;
  for (const { el, r, a } of items) {
    el.style.opacity = a > .995 ? '' : a.toFixed(3);
    el.style.pointerEvents = a < .15 ? 'none' : '';
    if (a > .3 && hits(r)) overMap = true;
  }
  const foot = footEl?.getBoundingClientRect(); // the footer links sit in the map's corner at the very end
  if (foot && hits(foot)) overMap = true;
  // any width: wide panels reach under the corner map between ~820 and ~1300 px too
  mapEl.classList.toggle('tuck', overMap);
}
const queueFade = () => { if (!fadeQueued) { fadeQueued = true; requestAnimationFrame(fadeStep); } };
addEventListener('scroll', queueFade, { passive: true });
addEventListener('resize', queueFade);
NARROW.addEventListener?.('change', queueFade);
queueFade();

/* ---------------- loader ---------------- */
const TIPS = ['Tip: click a glowing billboard to start a mission.', 'Tip: the map in the corner jumps to any district.', 'Tip: every project lives in The Grid, with search and filters.', 'Tip: press Esc to leave a mission.'];
if (!MOBILE) TIPS.push('Tip: ← → switch missions, [ ] jump between districts, M opens the map.');
$('#tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
let shown = 0;
const setPct = v => {
  shown = Math.max(shown, v);
  const el = $('#pct'); if (el) el.textContent = Math.round(shown * 100);
  const bar = $('.ld-bar i'); if (bar) bar.style.transform = `scaleX(${shown})`;
};
const fontsReady = document.fonts?.ready ?? Promise.resolve();
const texReady = new Promise(res => {
  const total = boards.filter(b => b.p.poster).length;
  if (!total) return res();
  manager.onProgress = (_, done, all) => setPct(.15 + .85 * done / all);
  manager.onLoad = res; manager.onError = () => {};
  setTimeout(res, 9000); // never hold the city hostage to one slow image
});
setPct(.15);
renderer.compile(scene, camera);
frame();

async function reveal() {
  await Promise.all([fontsReady, texReady]);
  setPct(1);
  layout();
  // a case opened from a deep link keeps the page locked until it is closed
  const done = () => { $('#loader')?.remove(); document.body.classList.remove('loading'); if (!cs.isOpen) lenis?.start(); };
  if (REDUCED || !window.gsap) return done();
  gsap.timeline()
    .to('#loader', { opacity: 0, duration: .7, delay: .25, ease: 'power2.out' })
    .add(done)
    .from('#hero .eyebrow, #hero h1, #hero .lede, #hero .row', { y: 30, opacity: 0, duration: 1, stagger: .09, ease: 'power3.out' }, '-=.2');
}
// with reduced motion the loader is skipped, so the page must scroll right away (reveal() would otherwise wait on the posters)
if (REDUCED) { $('#loader')?.remove(); document.body.classList.remove('loading'); } else lenis?.stop();
reveal();
