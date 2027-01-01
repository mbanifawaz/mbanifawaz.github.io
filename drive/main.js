// Drive mode: a small neon-dusk island you drive around to explore the portfolio.
// Everything in data.json is also reachable without driving through "Skip the drive".
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadData, esc } from '../shared/data.js';
import { governor, disposeComposer } from '../shared/perf.js';
import { soundOn, setSound } from '../shared/sound.js';
import { initCase } from '../shared/case.js';
import { renderArchive, renderExperience, renderEducation, renderSkills, renderTestimonials, renderContact } from '../shared/sections.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const rmq = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = rmq.matches;
rmq.addEventListener?.('change', e => { reduced = e.matches; });
const touch = matchMedia('(pointer: coarse)').matches;
const phone = touch || Math.min(innerWidth, innerHeight) < 600;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/* ---------- loader progress ---------- */
const prog = { done: 0, total: 3 };
let shownPct = 0;
function tick(n = 1) { prog.done += n; }
function setLoadText(t) { const e = $('#ldText'); if (e) e.textContent = t; }
(function paintLoader() {
  const bar = $('#ldBar'), pct = $('#ldPct');
  if (!bar || !pct) return;
  const target = Math.min(100, (prog.done / prog.total) * 100);
  shownPct += (target - shownPct) * 0.2;
  pct.textContent = Math.round(shownPct);
  bar.style.transform = `scaleX(${shownPct / 100})`;
  if (document.getElementById('loader')) requestAnimationFrame(paintLoader);
})();

/* ---------- data ---------- */
let ctx;
try { ctx = await loadData(); } catch (err) {
  // without data there is nothing to build: say so instead of leaving the loader spinning forever
  console.error(err);
  const t = $('#ldText');
  if (t) t.innerHTML = 'Could not load the portfolio data. <a href="../classic/" style="text-decoration:underline">Open the classic site</a> or reload.';
  throw err;
}
const cs = initCase(ctx);
const P = ctx.profile;
// the static HTML carries fallback text; overwrite it with data.json so edits there show up here too
(function fillStatic() {
  const name = P.name, mark = (P.initials || name || '').charAt(0);
  document.querySelectorAll('.logo').forEach(a => {
    const i = a.querySelector('i'), sp = a.querySelector('span');
    if (i && mark) i.textContent = mark;
    if (sp && name) sp.textContent = name;
  });
  const h1 = $('.st-card h1');
  if (h1 && name && h1.firstChild?.nodeType === 3) h1.firstChild.textContent = name;
  if (name) document.title = `${name} — Drive`;
})();
tick();
setLoadText('Loading fonts');
prog.total = 3 + ctx.featured.length;
await Promise.race([
  Promise.all(['700 56px Geist', '600 40px Geist', '500 20px "Geist Mono"'].map(f => document.fonts.load(f))),
  new Promise(r => setTimeout(r, 3500)),
]).catch(() => {});
tick();
setLoadText('Paving the roads');

/* ---------- renderer, scene, camera ---------- */
const canvas = $('#gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, powerPreference: 'high-performance' }); } catch (err) {
  // no WebGL (blocked, old GPU, driver crash): say so instead of leaving the loader stuck on "Paving the roads"
  const t = $('#ldText');
  if (t) t.innerHTML = 'This mode needs WebGL, which this browser has turned off. <a href="../classic/" style="text-decoration:underline">Open the classic site</a> instead.';
  $('#ldPct')?.remove();
  throw err;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.25 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = phone ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const HORIZON = new THREE.Color('#ff7a8a');
scene.fog = new THREE.Fog('#4a2466', 140, 620);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.5, 2000);

// sky: gradient dome (warm day glow at the horizon, dusk above), sun, stars
const skyUniforms = {
  top: { value: new THREE.Color('#150a3a') },
  mid: { value: new THREE.Color('#6a2d8f') },
  low: { value: new THREE.Color('#ff8a6b') },
  sunDir: { value: new THREE.Vector3(-0.55, 0.09, -0.83).normalize() },
};
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({
  uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sunDir; varying vec3 vP;
    void main(){ float h = vP.y;
      vec3 c = mix(low, mid, smoothstep(-0.02, 0.22, h));
      c = mix(c, top, smoothstep(0.2, 0.75, h));
      float s = max(dot(normalize(vP), sunDir), 0.0);
      c += vec3(1.0, 0.55, 0.3) * pow(s, 40.0) * 0.9 + vec3(1.0, 0.75, 0.5) * pow(s, 900.0) * 3.0;
      if (h < 0.0) c = mix(low * 0.55, vec3(0.08, 0.04, 0.16), smoothstep(0.0, -0.2, h));
      gl_FragColor = vec4(c, 1.0); }`,
}));
scene.add(sky);
{
  const n = 700, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * Math.PI * 2, v = 0.18 + Math.random() * 0.8;
    pos.set([Math.cos(u) * Math.sqrt(1 - v * v) * 820, v * 820, Math.sin(u) * Math.sqrt(1 - v * v) * 820], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.75 })));
}
// reflections come from the sky itself, so water and the car pick up the dusk colours
{
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(sky.clone());
  scene.environment = pm.fromScene(envScene, 0.02, 1, 1000).texture;
  scene.environmentIntensity = 0.7;
  pm.dispose();
}

const hemi = new THREE.HemisphereLight('#9a7bff', '#3a2448', 1.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffb184', 2.2);
sun.position.copy(skyUniforms.sunDir.value).multiplyScalar(120).setY(60);
sun.castShadow = true;
sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 300 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

/* ---------- helpers ---------- */
let seed = 7;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);
const std = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
const glowCache = new Map(); // one material per neon colour; nothing mutates these
const glow = c => { let m = glowCache.get(c); if (!m) glowCache.set(c, m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2), toneMapped: false })); return m; };
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const hex = c => '#' + new THREE.Color(c).getHexString();

/* ---------- world layout ---------- */
const R = 110;            // ring road radius
const ROAD = 12;          // road width
const WALK = 3;           // sidewalk width
const RB = 20;            // roundabout outer radius (island in the middle is 6.5)
const ISLAND = 172;       // sand edge
const LIMIT = 164;        // how far the car may go
const ringAt = (deg, r = R) => ({ x: Math.cos(deg * Math.PI / 180) * r, z: Math.sin(deg * Math.PI / 180) * r });

const ZONES = [
  { id: 'garage', kind: 'About', title: 'The Garage', text: 'Who I am, what I build and my CV.', x: 0, z: 62, color: '#ff4fd8' },
  { id: 'missions', kind: 'Featured projects', title: 'Mission Board', text: `${ctx.counts.featured} featured projects. Their billboards line the north ring road.`, x: 0, z: -62, color: '#ffb547' },
  { id: 'skills', kind: 'Skills', title: 'Skill Yard', text: 'Languages, frameworks and tools, with levels.', x: 62, z: 0, color: '#22d3ee' },
  { id: 'career', kind: 'Experience and education', title: 'Career Tower', text: 'Where I have worked and studied.', x: -62, z: 0, color: '#a78bfa' },
  { id: 'reviews', kind: 'Testimonials', title: 'Reviews Plaza', text: 'What people I worked with say.', ...ringAt(-45), color: '#34d399' },
  { id: 'archive', kind: `All ${ctx.projects.length} projects`, title: 'The Archive', text: 'Every project, with filters and search.', ...ringAt(135), color: '#60a5fa' },
  { id: 'contact', kind: 'Contact', title: 'Radio Tower', text: 'Send a message, call, or find me online.', ...ringAt(45), color: '#f472b6' },
];
ZONES.forEach(z => { z.r = 7.5; });
const BILL_ANGLES = [-168, -157, -146, -135, -124, -113, -102, -78, -67, -56, 168, 157, 146, -22, -11, 11, 22];
const BILLS = ctx.featured.map((p, i) => {
  const a = BILL_ANGLES[i % BILL_ANGLES.length];
  return { id: 'm-' + p.slug, project: p, kind: `Mission ${String(i + 1).padStart(2, '0')} · ${p.catLabel}`, title: p.title, text: p.desc, a, ...ringAt(a), r: 5.5, color: '#ffb547', bill: true };
});
const PLACES = [...ZONES, ...BILLS];
const SPAWN = { x: 0, z: 96, h: 0 };

const onRoad = (x, z, pad = 0) => (Math.abs(x) < ROAD / 2 + pad && Math.abs(z) < LIMIT) || (Math.abs(z) < ROAD / 2 + pad && Math.abs(x) < LIMIT) || Math.abs(Math.hypot(x, z) - R) < ROAD / 2 + pad || Math.hypot(x, z) < RB + pad;

/* ---------- colliders ---------- */
const boxes = [];   // {x0,x1,z0,z1}
const circles = []; // {x,z,r}
const addBox = (x, z, w, d, h = 99) => boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h });
const obbs = [];    // rotated boxes: centre, unit axis (ax,az), half sizes along it (hw) and across it (hd)
const addObb = (x, z, ax, az, hw, hd, h = 99) => obbs.push({ x, z, ax, az, hw, hd, h });
const occupied = [];
const isFree = (x, z, r) => {
  const d = Math.hypot(x, z);
  if (d + r > 150 || d < 26 + r) return false;
  if (onRoad(x, z, r + 3)) return false;
  if (PLACES.some(p => Math.hypot(p.x - x, p.z - z) < (p.bill ? 22 : 26) + r)) return false;
  if (occupied.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 2)) return false;
  return true;
};
// keep procedural buildings away from billboards and landmarks
occupied.push(
  ...BILLS.map(b => ({ ...ringAt(b.a, R + 17), r: 9 })),
  { ...ringAt(135, R + 24), r: 18 }, { ...ringAt(45, R + 18), r: 10 }, { ...ringAt(-45, R + 20), r: 14 },
  { x: 17, z: 62, r: 10 }, { x: -62, z: -18, r: 9 }, { x: 62, z: 17, r: 13 },
);

/* ---------- island, water, roads ---------- */
const world = new THREE.Group(); scene.add(world);
{
  const water = new THREE.Mesh(new THREE.CircleGeometry(1400, 64), std({ color: '#1a0f48', roughness: 0.12, metalness: 0.85 }));
  water.rotation.x = -Math.PI / 2; water.position.y = -0.7;
  world.add(water);
  const beach = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND, ISLAND + 16, 3, 96), std({ color: '#e9b48a', roughness: 0.95 }));
  beach.position.y = -1.5; beach.receiveShadow = true; world.add(beach);
  const grassTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2f5e4c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = rnd(); g.fillStyle = v > .6 ? 'rgba(70,130,95,.35)' : v > .3 ? 'rgba(25,60,50,.35)' : 'rgba(110,90,140,.18)'; const r = 2 + rnd() * 10; g.beginPath(); g.arc(rnd() * w, rnd() * h, r, 0, 7); g.fill(); }
  });
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping; grassTex.repeat.set(14, 14);
  const grass = new THREE.Mesh(new THREE.CircleGeometry(154, 96), std({ color: '#ffffff', map: grassTex, roughness: 0.95 }));
  grass.rotation.x = -Math.PI / 2; grass.position.y = 0.01; grass.receiveShadow = true; world.add(grass);
  const foam = new THREE.Mesh(new THREE.RingGeometry(ISLAND + 14, ISLAND + 19, 96), new THREE.MeshBasicMaterial({ color: '#ffd9f0', transparent: true, opacity: 0.35, depthWrite: false }));
  foam.rotation.x = -Math.PI / 2; foam.position.y = -0.62; foam.name = 'foam'; world.add(foam);

  const asphalt = std({ color: '#1c1830', roughness: 0.7, metalness: 0.1 });
  const straight = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), asphalt); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); m.receiveShadow = true; world.add(m); };
  straight(ROAD, LIMIT * 2 + 6, 0, 0);
  straight(LIMIT * 2 + 6, ROAD, 0, 0);
  const ring = new THREE.Mesh(new THREE.RingGeometry(R - ROAD / 2, R + ROAD / 2, 160), asphalt);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025; ring.receiveShadow = true; world.add(ring);

  // neon road edges
  const pink = glow('#ff4fd8'), cyan = glow('#22d3ee');
  for (const [r, m] of [[R - ROAD / 2, cyan], [R + ROAD / 2, pink]]) {
    const e = new THREE.Mesh(new THREE.RingGeometry(r - 0.18, r + 0.18, 200), m);
    e.rotation.x = -Math.PI / 2; e.position.y = 0.05; world.add(e);
  }
  const edge = new THREE.BoxGeometry(0.22, 0.05, 1);
  for (const s of [-1, 1]) {
    for (const horiz of [false, true]) {
      // skip the segments that cross the ring so the ring edge stays continuous
      for (const [a, b] of [[-LIMIT, -R - ROAD / 2], [-R + ROAD / 2, -Math.sqrt(RB * RB - ROAD * ROAD / 4)], [Math.sqrt(RB * RB - ROAD * ROAD / 4), R - ROAD / 2], [R + ROAD / 2, LIMIT]]) {
        const m = new THREE.Mesh(edge, s < 0 ? cyan : pink);
        m.scale.z = b - a;
        if (horiz) { m.rotation.y = Math.PI / 2; m.position.set((a + b) / 2, 0.05, s * ROAD / 2); }
        else m.position.set(s * ROAD / 2, 0.05, (a + b) / 2);
        world.add(m);
      }
    }
  }
  // dashed centre lines
  const dashes = [];
  for (let t = -LIMIT + 2; t < LIMIT; t += 6) {
    if (Math.abs(t) < RB + 1 || Math.abs(Math.abs(t) - R) < ROAD / 2 + WALK + 1.5) continue; // clear of the zebra crossings
    dashes.push([0, t, 0], [t, 0, Math.PI / 2]);
  }
  for (let a = 0; a < 360; a += 2.2) { const p = ringAt(a); if (Math.abs(p.x) > 7 && Math.abs(p.z) > 7) dashes.push([p.x, p.z, -a * Math.PI / 180]); }
  const dm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.04, 2.4), std({ color: '#f4e7c8', emissive: '#f4e7c8', emissiveIntensity: 0.25 }), dashes.length);
  const o = new THREE.Object3D();
  dashes.forEach(([x, z, r], i) => { o.position.set(x, 0.06, z); o.rotation.set(0, r, 0); o.updateMatrix(); dm.setMatrixAt(i, o.matrix); });
  world.add(dm);
  // centre roundabout monument
  const disc = new THREE.Mesh(new THREE.CircleGeometry(RB, 96), asphalt);
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.035; disc.receiveShadow = true; world.add(disc);
  { // neon outer edge: four arcs, open where the four roads join
    const open = Math.asin((ROAD / 2 + 0.3) / RB);
    for (let q = 0; q < 4; q++) {
      const arc = new THREE.Mesh(new THREE.RingGeometry(RB - 0.11, RB + 0.11, 24, 1, q * Math.PI / 2 + open, Math.PI / 2 - open * 2), pink);
      arc.rotation.x = -Math.PI / 2; arc.position.y = 0.05; world.add(arc);
    }
  }
  const rbDash = [];
  for (let a = 0; a < 360; a += 9) rbDash.push(a * Math.PI / 180);
  const rd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.04, 1.6), std({ color: '#f4e7c8', emissive: '#f4e7c8', emissiveIntensity: 0.25 }), rbDash.length), ro = new THREE.Object3D();
  rbDash.forEach((a, i) => { ro.position.set(Math.cos(a) * 13.2, 0.06, Math.sin(a) * 13.2); ro.rotation.set(0, -a, 0); ro.updateMatrix(); rd.setMatrixAt(i, ro.matrix); });
  world.add(rd);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.6, 0.6, 48), std({ color: '#2b2446' }));
  base.position.y = 0.3; base.receiveShadow = true; world.add(base);
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(6.3, 0.15, 8, 64), glow('#22d3ee'));
  glowRing.rotation.x = Math.PI / 2; glowRing.position.y = 0.62; world.add(glowRing);
  const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.9, 16, 4), std({ color: '#3a2d66', metalness: 0.6, roughness: 0.3 }));
  ob.position.y = 8.6; ob.castShadow = true; world.add(ob);
  const tip = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), glow('#ff4fd8'));
  tip.position.y = 18.2; tip.name = 'tip'; world.add(tip);
  circles.push({ x: 0, z: 0, r: 6.5 });
}

/* ---------- buildings ---------- */
const windowTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#120d24'; g.fillRect(0, 0, w, h);
  for (let y = 8; y < h - 8; y += 16) for (let x = 8; x < w - 8; x += 16) {
    const lit = Math.random();
    g.fillStyle = lit > 0.62 ? (Math.random() > 0.35 ? '#ffcf8a' : '#7df3ff') : lit > 0.5 ? '#4b2f6e' : '#1d1535';
    g.fillRect(x, y, 9, 11);
  }
});
windowTex.wrapS = windowTex.wrapT = THREE.RepeatWrapping;
const roofMat = std({ color: '#231c3d' });
const wallTints = ['#3b2f63', '#2e3a66', '#4a2d5e', '#33305a', '#283d5c'];
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const roofProps = [], antennas = [], signs = [[], [], []];
const sideMats = new Map(); // walls that share a tint and window repeat share one material
function sideMat(tint, rx, ry) {
  const k = `${tint}|${rx}|${ry}`;
  let m = sideMats.get(k);
  if (!m) {
    const t = windowTex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
    sideMats.set(k, m = std({ color: tint, map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.9, roughness: 0.6 }));
  }
  return m;
}
// Buildings are drawn instanced: one InstancedMesh per wall material (towers' upper tiers included) and one per
// neon trim colour, instead of a mesh per box with six material groups each (~600 draw calls, doubled by the
// shadow pass, down to a few dozen). Same random sequence, so the layout is unchanged.
const bInst = new Map(), gInst = new Map(); // material -> [[x, y, z, w, h, d], ...]
const pushInst = (map, mat, item) => { let l = map.get(mat); if (!l) map.set(mat, l = []); l.push(item); };
function building(x, z, w, d, h) {
  const side = sideMat(wallTints[Math.floor(rnd() * wallTints.length)], Math.max(1, Math.round(w / 8)), Math.max(1, Math.round(h / 14)));
  pushInst(bInst, side, [x, h / 2, z, w, h, d]);
  let top = h;
  if (h > 22 && rnd() > 0.3) { // towers step back near the top
    const tw = w * 0.62, td = d * 0.62, th = h * 0.26;
    pushInst(bInst, side, [x, h + th / 2, z, tw, th, td]);
    top = h + th;
    if (rnd() > 0.4) pushInst(gInst, glow(rnd() > 0.5 ? '#ff4fd8' : '#22d3ee'), [x, h + 0.1, z, w + 0.3, 0.22, d + 0.3]);
  } else if (rnd() > 0.55) { // neon roof trim
    pushInst(gInst, glow(rnd() > 0.5 ? '#ff4fd8' : '#22d3ee'), [x, h + 0.1, z, w + 0.3, 0.25, d + 0.3]);
  }
  const roofW = top > h ? w * 0.62 : w, roofD = top > h ? d * 0.62 : d;
  for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) roofProps.push([x + rr(-roofW / 3, roofW / 3), top, z + rr(-roofD / 3, roofD / 3), rr(0.8, 1.4)]);
  if (h > 16 && rnd() > 0.45) antennas.push([x + rr(-roofW / 4, roofW / 4), top, z + rr(-roofD / 4, roofD / 4), rr(3, 7)]);
  if (rnd() > 0.55) { // a vertical neon sign panel on one face
    const face = Math.floor(rnd() * 4), sh = Math.min(h * 0.5, 14), sy = h * 0.55;
    const pos = [[x + w / 2 + 0.06, z + rr(-d / 4, d / 4), Math.PI / 2], [x - w / 2 - 0.06, z + rr(-d / 4, d / 4), -Math.PI / 2], [x + rr(-w / 4, w / 4), z + d / 2 + 0.06, 0], [x + rr(-w / 4, w / 4), z - d / 2 - 0.06, Math.PI]][face];
    signs[Math.floor(rnd() * signs.length)].push([pos[0], sy, pos[1], pos[2], sh]);
  }
  addBox(x, z, w, d, top);
  occupied.push({ x, z, r: Math.hypot(w, d) / 2 });
}
for (let i = 0, tries = 0; i < 70 && tries < 3000; tries++) {
  const w = rr(8, 17), d = rr(8, 17), h = rnd() > 0.85 ? rr(26, 44) : rr(7, 20);
  const x = rr(-145, 145), z = rr(-145, 145);
  if (!isFree(x, z, Math.hypot(w, d) / 2)) continue;
  building(x, z, w, d, h); i++;
}
{
  // a unit box whose four walls come first in the index and the roof and floor last, so each instanced
  // mesh draws in two groups (walls, roof) instead of BoxGeometry's six
  const wallGeo = boxGeo.clone(), idx = wallGeo.index.array, per = idx.length / 6; // groups: +x -x +y -y +z -z
  const order = [0, 1, 4, 5, 2, 3];
  wallGeo.setIndex(order.flatMap(f => Array.from(idx.slice(f * per, (f + 1) * per))));
  wallGeo.clearGroups(); wallGeo.addGroup(0, per * 4, 0); wallGeo.addGroup(per * 4, per * 2, 1);
  const o = new THREE.Object3D();
  const make = (geo, mat, list) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, w, h, d], i) => { o.position.set(x, y, z); o.scale.set(w, h, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    world.add(m); return m;
  };
  bInst.forEach((list, side) => { const m = make(wallGeo, [side, roofMat], list); m.castShadow = m.receiveShadow = true; });
  gInst.forEach((list, mat) => make(boxGeo, mat, list));
}

{ // rooftop units, antennas with beacons, neon sign panels
  const o = new THREE.Object3D();
  const ac = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 1, 1.3).translate(0, 0.5, 0), std({ color: '#4a4266', roughness: 0.6, metalness: 0.3 }), roofProps.length);
  roofProps.forEach(([x, y, z, sc], i) => { o.position.set(x, y, z); o.rotation.set(0, rr(0, 3), 0); o.scale.setScalar(sc); o.updateMatrix(); ac.setMatrixAt(i, o.matrix); });
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.1, 1, 5).translate(0, 0.5, 0), std({ color: '#2a2540', metalness: 0.7 }), antennas.length);
  const beacon = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), glow('#ff2a4f'), antennas.length);
  antennas.forEach(([x, y, z, len], i) => {
    o.position.set(x, y, z); o.rotation.set(0, 0, 0); o.scale.set(1, len, 1); o.updateMatrix(); pole.setMatrixAt(i, o.matrix);
    o.position.set(x, y + len, z); o.scale.setScalar(1); o.updateMatrix(); beacon.setMatrixAt(i, o.matrix);
  });
  world.add(ac, pole, beacon);
  ['#ff4fd8', '#22d3ee', '#ffb547'].forEach((c, k) => {
    if (!signs[k].length) return;
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glow(c), signs[k].length);
    signs[k].forEach(([x, y, z, ry, hgt], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(1.4, hgt, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    world.add(m);
  });
}
{ // sidewalks along the roads, broken where roads cross, and zebra crossings at the ring junctions
  const walk = std({ color: '#5a5070', roughness: 0.9 }), curb = std({ color: '#8d82a8', roughness: 0.7 });
  const W = WALK, g = new THREE.BoxGeometry(1, 0.1, 1), cg = new THREE.BoxGeometry(1, 0.16, 1);
  const inner = R - ROAD / 2 - W - 0.3; // stop short of the curved inner ring sidewalk so the two never overlap
  const segs = [[-LIMIT, -R - ROAD / 2 - W], [-inner, -RB - 1], [RB + 1, inner], [R + ROAD / 2 + W, LIMIT]];
  const slabs = [], curbs = [];
  for (const s of [-1, 1]) for (const horiz of [false, true]) for (const [a, b] of segs) {
    const off = s * (ROAD / 2 + W / 2), offC = s * (ROAD / 2 + 0.12), mid = (a + b) / 2, len = b - a;
    slabs.push(horiz ? [mid, off, len, W] : [off, mid, W, len]);
    curbs.push(horiz ? [mid, offC, len, 0.24] : [offC, mid, 0.24, len]);
  }
  const put = (geo, mat, list, y) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); list.forEach(([x, z, w, d], i) => { o.position.set(x, y, z); o.scale.set(w, 1, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.receiveShadow = true; world.add(m); };
  put(g, walk, slabs, 0.05); put(cg, curb, curbs, 0.08);
  const gap = (ROAD / 2 + W) / R;
  for (const [r0, r1] of [[R - ROAD / 2 - W, R - ROAD / 2], [R + ROAD / 2, R + ROAD / 2 + W]]) {
    for (let q = 0; q < 4; q++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48, 1, q * Math.PI / 2 + gap, Math.PI / 2 - gap * 2), walk);
      m.rotation.x = -Math.PI / 2; m.position.y = 0.1; m.receiveShadow = true; world.add(m);
    }
  }
  const stripes = [];
  for (const arm of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const t of [R - ROAD / 2 - W / 2, R + ROAD / 2 + W / 2]) { // centred on the ring sidewalks they continue
    for (let k = -2.5; k <= 2.5; k++) {
      const along = t, across = k * 1.9;
      stripes.push(arm[0] ? [arm[0] * along, across, 0] : [across, arm[1] * along, Math.PI / 2]);
    }
  }
  const zm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.03, 0.9), std({ color: '#f1ead8', roughness: 0.6 }), stripes.length), o = new THREE.Object3D();
  stripes.forEach(([x, z, ry], i) => { o.position.set(x, 0.055, z); o.rotation.set(0, ry, 0); o.updateMatrix(); zm.setMatrixAt(i, o.matrix); });
  world.add(zm);
}
{ // distant hills on the horizon, fading into the haze
  const hills = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6), std({ color: '#2b1948', roughness: 1, flatShading: true }), 46), o = new THREE.Object3D();
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rr(-0.05, 0.05), r = rr(420, 560), hgt = rr(25, 85), rad = rr(45, 95);
    o.position.set(Math.cos(a) * r, hgt / 2 - 4, Math.sin(a) * r); o.rotation.set(0, rr(0, 3), 0); o.scale.set(rad, hgt, rad); o.updateMatrix(); hills.setMatrixAt(i, o.matrix);
  }
  world.add(hills);
}

/* ---------- palms and streetlights (instanced) ---------- */
let palmLeaves = null, bushMesh = null; // kept so the quality governor can drop their shadows
{
  const palms = [];
  // shore palms; the ones that would land on a road end or its sidewalk stay in the list (same random sequence) but are hidden
  const clear = ROAD / 2 + WALK + 1;
  for (let a = 0; a < 360; a += rr(5, 9)) { const r = rr(157, 168), x = Math.cos(a * Math.PI / 180) * r, z = Math.sin(a * Math.PI / 180) * r; palms.push([x, z, Math.abs(x) < clear || Math.abs(z) < clear]); }
  for (let i = 0, t = 0; i < 90 && t < 2000; t++) { const x = rr(-148, 148), z = rr(-148, 148); if (isFree(x, z, 1.5)) { palms.push([x, z]); occupied.push({ x, z, r: 1 }); i++; } }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.38, 7, 6).translate(0, 3.5, 0), std({ color: '#7a5436' }), palms.length);
  const leafGeo = new THREE.ConeGeometry(0.9, 4.2, 4).rotateX(Math.PI / 2).translate(0, 0, 2).scale(1, 0.25, 1);
  const leaves = new THREE.InstancedMesh(leafGeo, std({ color: '#1f8a5a', roughness: 0.7 }), palms.length * 6);
  const o = new THREE.Object3D(), l = new THREE.Object3D();
  palms.forEach(([x, z, skip], i) => {
    const lean = rr(-0.18, 0.18), sc = rr(0.8, 1.25), yaw = rr(0, 6.28), s = skip ? 0 : sc;
    o.position.set(x, 0, z); o.rotation.set(lean, yaw, 0); o.scale.setScalar(s); o.updateMatrix();
    trunk.setMatrixAt(i, o.matrix);
    const top = new THREE.Vector3(0, 7, 0).applyMatrix4(o.matrix);
    for (let k = 0; k < 6; k++) {
      l.position.copy(top); l.rotation.set(0, 0, 0); l.rotateY(k * Math.PI / 3 + yaw); l.rotateX(0.5); l.scale.setScalar(s); l.updateMatrix();
      leaves.setMatrixAt(i * 6 + k, l.matrix);
    }
    if (!skip) circles.push({ x, z, r: 0.6 });
  });
  trunk.castShadow = leaves.castShadow = true;
  world.add(trunk, leaves);
  palmLeaves = leaves;

  const lamps = [];
  for (let k = 28; k <= 150; k += 26) for (const t of [-k, k]) { // mirrored around the roundabout
    for (const s of [-1, 1]) { lamps.push([s * (ROAD / 2 + 1.2), t, s > 0 ? -Math.PI / 2 : Math.PI / 2], [t, s * (ROAD / 2 + 1.2), s > 0 ? Math.PI : 0]); } // each arm reaches over the road
  }
  for (let a = 7; a < 360; a += 15) { const p = ringAt(a, R + ROAD / 2 + 1.2); lamps.push([p.x, p.z, -a * Math.PI / 180 - Math.PI / 2]); }
  const keep = lamps.filter(([x, z]) => !PLACES.some(p => Math.hypot(p.x - x, p.z - z) < (p.bill ? 7 : 10)) && Math.abs(Math.hypot(x, z) - R) > (Math.abs(x) < 9 || Math.abs(z) < 9 ? 9 : 0));
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 6.5, 6).translate(0, 3.25, 0), std({ color: '#2a2540', metalness: 0.6 }), keep.length);
  const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 1.8).translate(0, 6.4, 0.8), std({ color: '#2a2540' }), keep.length);
  const bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.14, 0.8).translate(0, 6.3, 1.5), glow('#ffd08a'), keep.length);
  const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(3.4, 24).rotateX(-Math.PI / 2).translate(0, 0.175, 2.8), new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,200,130,.55)'); gr.addColorStop(1, 'rgba(255,200,130,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), keep.length);
  keep.forEach(([x, z, r], i) => {
    o.position.set(x, 0, z); o.rotation.set(0, r, 0); o.scale.setScalar(1); o.updateMatrix();
    pole.setMatrixAt(i, o.matrix); arm.setMatrixAt(i, o.matrix); bulb.setMatrixAt(i, o.matrix); pools.setMatrixAt(i, o.matrix);
    circles.push({ x, z, r: 0.35 });
  });
  pole.castShadow = true;
  world.add(pole, arm, bulb, pools);

  // (a second, non-instanced ring of 16 hills used to live here; the instanced hills above cover the horizon.
  // Its random draws are still consumed so the bushes below keep their places.)
  for (let i = 0; i < 64; i++) rnd();
}

{ // low bushes scattered on the grass
  const spots = [];
  for (let t = 0; spots.length < 170 && t < 4000; t++) { const x = rr(-148, 148), z = rr(-148, 148); if (isFree(x, z, 1.2)) { spots.push([x, z]); occupied.push({ x, z, r: 0.8 }); } }
  const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), std({ color: '#ffffff', roughness: 0.85, flatShading: true }), spots.length), o = new THREE.Object3D(), c = new THREE.Color();
  const tints = ['#2f7a55', '#24654a', '#3c8a5e', '#5a3f7a'];
  spots.forEach(([x, z], i) => { const sc = rr(0.6, 1.4); o.position.set(x, sc * 0.45, z); o.rotation.set(rr(0, 3), rr(0, 3), 0); o.scale.set(sc * 1.3, sc * 0.8, sc * 1.2); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(tints[Math.floor(rnd() * tints.length)])); });
  m.castShadow = true; world.add(m);
  bushMesh = m;
}

/* ---------- zones: pads, beams, labels, landmarks ---------- */
const beamAlpha = canvasTex(4, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
function label(text, sub, color, scale = 1) {
  const t = canvasTex(1024, 256, (g, w, h) => {
    g.font = '700 84px Geist, system-ui, sans-serif';
    const tw = Math.min(w - 40, g.measureText(text).width + 120);
    const x0 = (w - tw) / 2;
    g.fillStyle = 'rgba(14,8,32,.78)'; g.beginPath(); g.roundRect(x0, 40, tw, 176, 88); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, sub ? 112 : 128, w - 100);
    if (sub) { g.font = '500 38px "Geist Mono", monospace'; g.fillStyle = color; g.fillText(sub.toUpperCase(), w / 2, 176, w - 120); }
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(14 * scale, 3.5 * scale, 1);
  return s;
}
const padMeshes = [];
function pad(p) {
  const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(p.r, 48), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.18, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.18; disc.renderOrder = 2; // above sidewalks (0.1) and curbs (0.16)
  const ring = new THREE.Mesh(new THREE.RingGeometry(p.r - 0.35, p.r, 64), glow(p.color));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.19; ring.renderOrder = 2;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.bill ? 5 : 12, 40, 1, true), new THREE.MeshBasicMaterial({ color: p.color, alphaMap: beamAlpha, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.position.y = (p.bill ? 5 : 12) / 2;
  g.add(disc, ring, beam);
  if (!p.bill) { const lb = label(p.title, p.kind, p.color); lb.position.y = 13.5; g.add(lb); p.label = lb; }
  world.add(g);
  p.group = g; p.beam = beam; p.ring = ring;
  padMeshes.push(g);
}
PLACES.forEach(pad);

// landmarks next to each pad
const Z = Object.fromEntries(ZONES.map(z => [z.id, z]));
function solid(w, h, d, x, z, mat, y = 0, collide = true) {
  const m = new THREE.Mesh(boxGeo, mat); m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; world.add(m);
  if (collide) addBox(x, z, w, d, y + h);
  return m;
}
{
  const dark = std({ color: '#2a2148', roughness: 0.5 }), metal = std({ color: '#4b4470', metalness: 0.7, roughness: 0.35 });
  // garage: workshop with a lit open bay facing the road
  const gz = Z.garage;
  solid(12, 8, 14, gz.x + 17, gz.z, dark);
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(7, 5), new THREE.MeshBasicMaterial({ color: '#ffcf8a' }));
  bay.rotation.y = -Math.PI / 2; bay.position.set(gz.x + 10.95, 2.5, gz.z); world.add(bay);
  const sign = label('GARAGE', null, gz.color, 0.7); sign.position.set(gz.x + 17, 10, gz.z); world.add(sign);
  // mission board: an arch over the road
  const mz = Z.missions;
  for (const s of [-1, 1]) solid(1.6, 11, 1.6, mz.x + s * 8.6, mz.z, metal);
  solid(19, 1.6, 1.6, mz.x, mz.z, glow(mz.color), 11, false);
  // skill yard: a bar chart of towers, one per top skill
  const sz = Z.skills;
  const lvl = k => clamp(+k.level || 0, 0, 100); // a missing or odd level must not give a NaN-sized tower
  [...ctx.skills].sort((a, b) => lvl(b) - lvl(a)).slice(0, 6).forEach((k, i) => {
    const h = 2 + lvl(k) / 9, x = sz.x - 10 + i * 4, z = sz.z + 17;
    solid(3, h, 3, x, z, dark);
    solid(3.1, 0.35, 3.1, x, z, glow(i % 2 ? '#22d3ee' : '#a78bfa'), h, false);
  });
  // career tower: stacked floors, one per job
  const cz = Z.career;
  ctx.experience.forEach((e, i) => {
    const w = Math.max(3.5, 11 - i * 0.9); // more than nine jobs would shrink the top floors to nothing
    solid(w, 4, w, cz.x, cz.z - 18, i % 2 ? dark : metal, i * 4, false);
    solid(w + 0.3, 0.25, w + 0.3, cz.x, cz.z - 18, glow(cz.color), i * 4 + 3.9, false);
  });
  addBox(cz.x, cz.z - 18, 11, 11, ctx.experience.length * 4); // one collider as tall as the whole stack, so the camera avoids it too
  // reviews plaza: a round plaza just past the outer sidewalk, one speech bubble per review in a ring above it,
  // alternating between two heights so neighbours never overlap
  const rz = Z.reviews, rOut = ringAt(-45, R + 21.5);
  {
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.8, 1, 40), dark);
    plaza.position.set(rOut.x, 0.5, rOut.z); plaza.castShadow = plaza.receiveShadow = true; world.add(plaza);
    circles.push({ x: rOut.x, z: rOut.z, r: 5.7 });
    const n = ctx.testimonials.length, sc = n > 8 ? 0.72 : n > 5 ? 0.85 : 1, rad = n > 4 ? Math.max(6.5, n * 0.42) : 4; // the ring widens for many reviews so bubbles never overlap
    const geo = new THREE.SphereGeometry(2.4, 20, 14), mat = std({ color: '#e8fff6', emissive: rz.color, emissiveIntensity: 0.6 });
    ctx.testimonials.forEach((t, i) => {
      const phi = (i / n) * Math.PI * 2 + Math.PI / 4, b = new THREE.Mesh(geo, mat);
      b.scale.set(1.5 * sc, sc, 0.5 * sc);
      b.position.set(rOut.x + Math.cos(phi) * rad, 7.5 + (i % 2) * 4.2 + ((i >> 1) % 2) * 0.4, rOut.z + Math.sin(phi) * rad);
      b.rotation.y = Math.atan2(Math.cos(phi), Math.sin(phi)); // flat face looks outwards
      b.castShadow = !phone; b.name = 'bubble'; world.add(b);
    });
  }
  // archive: warehouse turned to face the ring road, set back past the outer sidewalk, crates stacked behind it
  {
    const th = 135 * Math.PI / 180, ux = Math.cos(th), uz = Math.sin(th), tx = -uz, tz = ux; // outward and along the road
    const C = R + 24, at = (along, out) => ({ x: ux * (C + out) + tx * along, z: uz * (C + out) + tz * along });
    const ry = Math.atan2(-tz, tx);
    const ao = at(0, 0);
    const house = solid(18, 9, 11, ao.x, ao.z, metal, 0, false); house.rotation.y = ry;
    addObb(ao.x, ao.z, tx, tz, 9, 5.5, 9);
    const crateMat = std({ color: '#8a6b45' });
    for (let i = 0; i < 6; i++) { // five on the ground, one stacked on the middle front crate
      const k = i < 5 ? i : 1, c = at(-5.2 + (k % 3) * 2.6, 7.1 + Math.floor(k / 3) * 2.6);
      const m = solid(2.4, 2.4, 2.4, c.x, c.z, crateMat, i < 5 ? 0 : 2.4, false); m.rotation.y = ry + (i % 2 ? 0.08 : -0.05);
    }
    const cc = at(-2.6, 8.4); addObb(cc.x, cc.z, tx, tz, 3.9, 2.5, 4.8);
    const arSign = label('ARCHIVE', null, Z.archive.color, 0.7); arSign.position.set(ao.x, 11.5, ao.z); world.add(arSign);
  }
  // radio tower
  const co = ringAt(45, R + 18);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.6, 30, 4, 6, true), new THREE.MeshStandardMaterial({ color: '#c9c3e6', wireframe: true }));
  mast.position.set(co.x, 15, co.z); world.add(mast);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), glow('#ff3b5c')); beacon.position.set(co.x, 30.5, co.z); beacon.name = 'beacon'; world.add(beacon);
  circles.push({ x: co.x, z: co.z, r: 2 });
  solid(6, 3, 6, co.x + 6, co.z + 2, dark);
}

/* ---------- mission billboards with project screenshots ---------- */
const manager = new THREE.LoadingManager();
manager.onProgress = () => tick();
manager.onError = () => tick();
const loader = new THREE.TextureLoader(manager);
const frameMat = glow('#ffb547');
const BW = 15, BH = 9.4; // billboard face
const postGeo = new THREE.CylinderGeometry(0.25, 0.3, 6, 8), postMat = std({ color: '#2a2540', metalness: 0.6 });
const frameGeo = new THREE.BoxGeometry(BW + 0.6, BH + 0.6, 0.3), backGeo = new THREE.BoxGeometry(BW + 0.2, BH + 0.2, 0.32), backMat = std({ color: '#14102a' });
const boardGeo = new THREE.PlaneGeometry(BW, BH), postLocal = new THREE.Vector3();
BILLS.forEach((b, i) => {
  const out = ringAt(b.a, R + 17);
  const g = new THREE.Group(); g.position.set(out.x, 0, out.z);
  g.lookAt(0, 0, 0); g.updateMatrix();
  const W = BW, H = BH;
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat); post.position.set(s * W * 0.32, 3, -0.2); post.castShadow = true; g.add(post);
    postLocal.set(s * W * 0.32, 0, -0.2).applyMatrix4(g.matrix); // collide with the two posts where they really stand
    circles.push({ x: postLocal.x, z: postLocal.z, r: 0.35 });
  }
  const frame = new THREE.Mesh(frameGeo, frameMat); frame.position.y = 6 + H / 2; frame.position.z = -0.25; g.add(frame);
  const back = new THREE.Mesh(backGeo, backMat); back.position.set(0, 6 + H / 2, -0.22); g.add(back);
  const board = new THREE.Mesh(boardGeo, new THREE.MeshBasicMaterial({ color: '#b8b0c8' }));
  board.position.set(0, 6 + H / 2, 0); g.add(board);
  const src = b.project.poster || b.project.image;
  if (src) loader.load(src, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const ia = t.image.width / t.image.height, ba = W / H; if (ia > ba) { t.repeat.set(ba / ia, 1); t.offset.set((1 - ba / ia) / 2, 0); } else { t.repeat.set(1, ia / ba); t.offset.set(0, (1 - ia / ba) / 2); } board.material.map = t; board.material.color.set('#e6e1ee'); board.material.needsUpdate = true; });
  else tick();
  const tag = label(b.project.title, `Mission ${String(i + 1).padStart(2, '0')}`, '#ffb547', 0.85);
  tag.position.set(0, 18.2, 0); g.add(tag);
  world.add(g);
});
if (!BILLS.length) tick();

/* ---------- car ---------- */
const car = new THREE.Group(); scene.add(car);
const body = new THREE.Group(); car.add(body);
const wheels = [], steerPivots = [], flames = [];
let headL, headR;
{
  // body and canopy are side profiles extruded across the car's width, so it reads as a sports car, not boxes
  const paint = new THREE.MeshPhysicalMaterial({ color: '#ff2d95', metalness: 0.6, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.06, iridescence: 0.35, iridescenceIOR: 1.6, envMapIntensity: 1.6 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0c0a1c', metalness: 0.3, roughness: 0.04, clearcoat: 1, envMapIntensity: 2.2 });
  const carbon = std({ color: '#121018', roughness: 0.45, metalness: 0.4 });
  const chrome = std({ color: '#e8e6f4', metalness: 1, roughness: 0.18 });
  const profile = (pts, width, bevel) => {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    const g = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8 });
    g.translate(0, 0, -width / 2); g.rotateY(-Math.PI / 2); g.computeVertexNormals();
    return g;
  };
  // side profile, nose at -z: splitter, hood rising to the cowl, beltline, rear deck, tail
  const shell = new THREE.Mesh(profile([[-2.18, 0.36], [-2.26, 0.5], [-2.2, 0.62], [-1.9, 0.74], [-0.78, 0.9], [1.6, 0.98], [2.1, 0.94], [2.2, 0.8], [2.16, 0.5], [2.06, 0.38]], 1.82, 0.1), paint);
  shell.castShadow = true;
  const cabin = new THREE.Mesh(profile([[-0.74, 0.9], [-0.08, 1.34], [0.78, 1.36], [1.62, 0.98]], 1.42, 0.08), glass);
  cabin.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.012, 1.2), std({ color: '#ffffff', roughness: 0.35 }));
  stripe.position.set(0, 0.86, -1.45); stripe.rotation.x = 0.13;
  const wing = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.07, 0.5, 2, 0.03), carbon); wing.position.set(0, 1.32, 1.92); wing.rotation.x = -0.08;
  const posts = new THREE.Group();
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.22), carbon); p.position.set(s * 0.55, 1.12, 1.95); posts.add(p); }
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.3), carbon); diffuser.position.set(0, 0.42, 2.2);
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.3), carbon); splitter.position.set(0, 0.37, -2.15);
  const hl = glow('#f2fbff'), tl = glow('#ff2a4f'), skirtMat = glow('#22d3ee');
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.08), hl); h.position.set(s * 0.6, 0.68, -2.33); h.rotation.y = s * 0.18; body.add(h);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 3.0), skirtMat); skirt.position.set(s * 1.02, 0.42, 0.05); body.add(skirt);
    const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.12, 0.16, 2, 0.04), paint); mirror.position.set(s * 0.98, 1.02, -0.55); body.add(mirror);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.24, 14).rotateX(Math.PI / 2), chrome); pipe.position.set(s * 0.45, 0.46, 2.3); body.add(pipe);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.07, 0.05), tl); tail.position.set(0, 0.86, 2.31);
  for (const s of [-1, 1]) { const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.05), tl); lamp.position.set(s * 0.7, 0.8, 2.3); body.add(lamp); }
  // nitro flames: an outer blue cone and a hot white core per exhaust, hidden until boost
  const flameHalo = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(160,210,255,.6)'); gr.addColorStop(1, 'rgba(80,160,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const flameGeo = new THREE.ConeGeometry(0.2, 1.5, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.75);
  const coreGeo = new THREE.ConeGeometry(0.08, 0.8, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.4);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3aa8ff').multiplyScalar(2.5), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e6f4ff').multiplyScalar(3), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const f = new THREE.Group(); f.position.set(s * 0.45, 0.46, 2.42);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameHalo, color: new THREE.Color('#5ab8ff').multiplyScalar(2), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    halo.scale.set(1.3, 1.3, 1); halo.position.z = 0.15;
    f.add(new THREE.Mesh(flameGeo, flameMat), new THREE.Mesh(coreGeo, coreMat), halo);
    f.visible = false; body.add(f); flames.push(f);
  }
  body.add(shell, cabin, stripe, wing, posts, tail, diffuser, splitter);
  const glowTex = canvasTex(64, 128, (g, w, h) => { const gr = g.createRadialGradient(32, 64, 4, 32, 64, 60); gr.addColorStop(0, 'rgba(34,211,238,.9)'); gr.addColorStop(1, 'rgba(34,211,238,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); under.rotation.x = -Math.PI / 2; under.position.y = 0.06;
  car.add(under);
  const tyre = new THREE.CylinderGeometry(0.44, 0.44, 0.36, 20).rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.38, 12).rotateZ(Math.PI / 2);
  const tyreMat = std({ color: '#111018', roughness: 0.9 }), rimMat = std({ color: '#d9d6ea', metalness: 0.9, roughness: 0.25 });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const pivot = new THREE.Group(); pivot.position.set(x * 1.0, 0.44, z * 1.42);
    const wg = new THREE.Group(); const t = new THREE.Mesh(tyre, tyreMat); t.castShadow = true; wg.add(t, new THREE.Mesh(rimGeo, rimMat));
    pivot.add(wg); car.add(pivot); wheels.push(wg);
    if (z < 0) steerPivots.push(pivot);
  }
  // headlights: two spots on desktop, one on phones
  const mk = x => {
    const l = new THREE.SpotLight('#fff1d6', phone ? 160 : 110, 55, 0.5, 0.55, 1.6);
    l.position.set(x, 0.85, -2.1); l.target.position.set(x, 0, -14);
    car.add(l, l.target); return l;
  };
  if (phone) headL = mk(0); else { headL = mk(-0.6); headR = mk(0.6); }
}

/* ---------- state ---------- */
const S = { x: SPAWN.x, z: SPAWN.z, h: SPAWN.h, vx: 0, vz: 0, steer: 0, yaw: 0, roll: 0, pitch: 0, shake: 0, lastVf: 0, nos: 1, boost: 0, nosLock: false };
const input = { keys: new Set(), stickX: 0, stickY: 0, nos: 0 };
// a #/p/ deep link opens the case view inside initCase, before the case:open listener below exists
let started = false, startReady = false, panelOpen = null, quickOpen = false, caseOpen = cs.isOpen, lastCaseClose = 0;
let current = null, parkedFor = 0, autoOpened = false, route = null, spawnNoOpen = false;
const run = { on: false, i: 0, count: 0, time: 0, order: [], best: 0, shown: 0 }; // mission run (time trial)
try { run.best = +localStorage.getItem('drive-run-best') || 0; } catch {}
const paused = () => !started || panelOpen || quickOpen || caseOpen;

/* ---------- road network: the four arms and the ring, used by respawn and the GPS line ---------- */
const ARM = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // arm d leaves the centre at angle d * 90°, meets the ring at J(d)
const wrap180 = a => ((a % 360) + 540) % 360 - 180;
const angOf = (x, z) => ((Math.atan2(z, x) * 180 / Math.PI) + 360) % 360;
function snapRoad(x, z) { // nearest point on a road centreline
  const ax = clamp(x, -LIMIT, LIMIT), az = clamp(z, -LIMIT, LIMIT);
  const c = [
    { t: 'arm', d: ax >= 0 ? 0 : 2, s: Math.abs(ax), x: ax, z: 0, dist: Math.hypot(x - ax, z) },
    { t: 'arm', d: az >= 0 ? 1 : 3, s: Math.abs(az), x: 0, z: az, dist: Math.hypot(x, z - az) },
  ];
  const a = angOf(x, z), rp = ringAt(a);
  c.push({ t: 'ring', a, x: rp.x, z: rp.z, dist: Math.abs(Math.hypot(x, z) - R) });
  return c.sort((p, q) => p.dist - q.dist)[0];
}
const NODES = [{ x: 0, z: 0 }, ...ARM.map(([x, z]) => ({ x: x * R, z: z * R }))]; // 0 = centre, 1..4 = ring junctions
const EDGES = [];
for (let d = 0; d < 4; d++) EDGES.push([0, d + 1, R, 'arm'], [d + 1, (d + 1) % 4 + 1, R * Math.PI / 2, 'ring']);
function links(p) { // the graph nodes a road position connects to: [node, cost, edge type]
  if (p.t === 'arm') return p.s <= R ? [[0, p.s, 'arm'], [p.d + 1, R - p.s, 'arm']] : [[p.d + 1, p.s - R, 'arm']];
  const q = Math.floor(p.a / 90) % 4, off = (p.a - q * 90) * Math.PI / 180;
  return [[q + 1, R * off, 'ring'], [(q + 1) % 4 + 1, R * (Math.PI / 2 - off), 'ring']];
}
function hop(pts, from, to, type) { // append the road between two points on the same edge
  if (type === 'ring') {
    const a0 = angOf(from.x, from.z), da = wrap180(angOf(to.x, to.z) - a0), n = Math.max(1, Math.ceil(Math.abs(da) / 4));
    for (let i = 1; i <= n; i++) pts.push(ringAt(a0 + da * i / n));
  } else pts.push({ x: to.x, z: to.z });
}
function roadPath(x, z, tx, tz) { // polyline along the roads from (x,z) to (tx,tz)
  const A = snapRoad(x, z), B = snapRoad(tx, tz), pts = [{ x, z }, { x: A.x, z: A.z }];
  const sameArm = A.t === 'arm' && B.t === 'arm' && A.d === B.d;
  const sameArc = A.t === 'ring' && B.t === 'ring' && Math.floor(A.a / 90) === Math.floor(B.a / 90);
  if (sameArm || sameArc) { hop(pts, A, B, A.t); return pts; }
  const dist = new Array(5).fill(Infinity), prev = new Array(5).fill(null), done = new Array(5).fill(false);
  for (const [n, c, ty] of links(A)) if (c < dist[n]) { dist[n] = c; prev[n] = [-1, ty]; }
  for (let k = 0; k < 5; k++) {
    let u = -1; for (let i = 0; i < 5; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break; done[u] = true;
    for (const [i, j, len, ty] of EDGES) {
      const v = i === u ? j : j === u ? i : -1;
      if (v >= 0 && dist[u] + len < dist[v]) { dist[v] = dist[u] + len; prev[v] = [u, ty]; }
    }
  }
  let best = null, bc = Infinity;
  for (const [n, c, ty] of links(B)) if (dist[n] + c < bc) { bc = dist[n] + c; best = [n, ty]; }
  if (!best) return pts;
  const chain = []; for (let n = best[0]; n !== -1 && n != null; n = prev[n]?.[0]) chain.unshift([n, prev[n]?.[1]]);
  let at = A;
  for (const [n, ty] of chain) { hop(pts, at, NODES[n], ty); at = NODES[n]; }
  hop(pts, at, B, best[1]);
  return aroundIsland(pts);
}
// a route through the centre node goes round the roundabout (island on the left), not over the monument
function aroundIsland(pts) {
  const i = pts.findIndex((p, k) => k > 1 && k < pts.length - 1 && p.x === 0 && p.z === 0);
  if (i < 0) return pts;
  const RC = 12.5, a0 = angOf(pts[i - 1].x, pts[i - 1].z), a1 = angOf(pts[i + 1].x, pts[i + 1].z);
  const da = -(((a0 - a1) % 360 + 360) % 360 || 360), n = Math.ceil(Math.abs(da) / 10), arc = [];
  for (let k = 0; k <= n; k++) arc.push(ringAt(a0 + da * k / n, RC));
  pts.splice(i, 1, ...arc);
  return pts;
}

// R: back onto the nearest road, in the right-hand lane, facing the way you were roughly going
function respawn() {
  let p = snapRoad(S.x, S.z);
  if (p.t === 'arm') { p.s = clamp(p.s, RB + 6, LIMIT - 6); p.x = ARM[p.d][0] * p.s; p.z = ARM[p.d][1] * p.s; }
  let dx, dz;
  if (p.t === 'arm') [dx, dz] = ARM[p.d]; else { const a = p.a * Math.PI / 180; dx = -Math.sin(a); dz = Math.cos(a); }
  const fx = -Math.sin(S.h), fz = -Math.cos(S.h);
  if (dx * fx + dz * fz < 0) { dx = -dx; dz = -dz; }
  Object.assign(S, { x: p.x - dz * 3, z: p.z + dx * 3, h: Math.atan2(-dx, -dz), vx: 0, vz: 0, steer: 0, lastVf: 0 });
  snapCam = true; parkedFor = 0; autoOpened = true; spawnNoOpen = true;
}
let snapCam = true;

/* ---------- physics ---------- */
const MAX = 36, ACC = 20, BRAKE = 42, REV = 11;
const NOS_MAX = 56, NOS_ACC = 30, NOS_DRAIN = 0.3, NOS_FILL = 0.09; // full tank = ~3.3 s of boost, refills in ~11 s
function physics(dt) {
  const p = paused() || run.count > 0; // also frozen during the mission run countdown
  const k = input.keys;
  let thr = 0, st = 0, hb = false, braking = false;
  if (!p) {
    braking = k.has('KeyS') || k.has('ArrowDown') || input.stickY > 0.35; // stick pulled back brakes (and cancels nitro)
    thr = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.stickY;
    st = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - input.stickX;
    hb = k.has('Space');
    thr = clamp(thr, -1, 1); st = clamp(st, -1, 1);
  }
  // nitro: Shift or the NOS button. An empty tank latches it off until the button is let go and the tank has
  // refilled a little, so holding Shift on empty does not stutter on and off. Braking always wins over nitro.
  const nosKey = !p && (k.has('ShiftLeft') || k.has('ShiftRight') || input.nos > 0);
  if (S.nos <= 0.02) S.nosLock = true;
  else if (S.nosLock && !nosKey && S.nos > 0.25) S.nosLock = false;
  const wantNos = nosKey && !S.nosLock && !hb && !braking;
  if (wantNos) { thr = 1; S.nos = Math.max(0, S.nos - NOS_DRAIN * dt); } else S.nos = Math.min(1, S.nos + NOS_FILL * dt);
  S.boost = damp(S.boost, wantNos ? 1 : 0, wantNos ? 10 : 4, dt);
  const fx = -Math.sin(S.h), fz = -Math.cos(S.h), rx = Math.cos(S.h), rz = -Math.sin(S.h);
  let vf = S.vx * fx + S.vz * fz, vl = S.vx * rx + S.vz * rz;
  if (thr > 0) { vf += (vf < -0.5 ? BRAKE : ACC * (1 - Math.max(0, vf) / MAX * 0.6)) * thr * dt; }
  else if (thr < 0) { vf -= (vf > 0.5 ? BRAKE : REV) * -thr * dt; vf = Math.max(vf, -REV); }
  else vf -= Math.sign(vf) * Math.min(Math.abs(vf), (p ? 30 : 3) * dt);
  if (wantNos && vf > -1) vf += NOS_ACC * (1 - Math.max(0, vf) / NOS_MAX) * dt;
  vf -= vf * 0.12 * dt;
  if (vf > MAX && !wantNos) vf -= (vf - MAX) * 1.4 * dt; // above normal top speed the boost bleeds off
  vf = clamp(vf, -REV, wantNos ? NOS_MAX : Math.max(MAX, vf));
  if (hb) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 14 * dt);
  vl *= Math.exp(-(hb ? 1.4 : 9) * dt);
  S.steer = damp(S.steer, st, 10, dt);
  const sp = Math.abs(vf);
  const yaw = S.steer * 2.2 * clamp(vf / 8, -1, 1) * (1 - 0.45 * Math.min(1, sp / MAX)) * (hb ? 1.5 : 1);
  S.h += yaw * dt;
  S.yaw = yaw;
  // a drift keeps some of the old velocity sideways after a handbrake turn
  S.vx = fx * vf + rx * vl; S.vz = fz * vf + rz * vl;
  // move in short steps so nitro speed never skips through a lamp post or a thin wall
  const steps = Math.max(1, Math.ceil(Math.hypot(S.vx, S.vz) * dt / 0.6));
  for (let i = 0; i < steps; i++) { S.x += S.vx * dt / steps; S.z += S.vz * dt / steps; collide(); }
  const nf = S.vx * -Math.sin(S.h) + S.vz * -Math.cos(S.h);
  const acc = (nf - S.lastVf) / Math.max(dt, 1e-3); S.lastVf = nf;
  S.pitch = damp(S.pitch, clamp(-acc * 0.004, -0.06, 0.06), 6, dt);
  S.roll = damp(S.roll, clamp(yaw * nf * 0.004, -0.09, 0.09), 6, dt);
  return { vf: nf, thr, hb, nos: wantNos, vl };
}
const CR = 1.7;
function hit(nx, nz, depth) {
  S.x += nx * depth; S.z += nz * depth;
  const vn = S.vx * nx + S.vz * nz;
  if (vn < 0) { S.vx -= nx * vn * 1.35; S.vz -= nz * vn * 1.35; S.vx *= 0.7; S.vz *= 0.7; if (!reduced) S.shake = Math.min(1, S.shake + -vn / 25); engine.thump(-vn / 30); }
}
function collide() {
  for (const b of boxes) {
    if (S.x < b.x0 - CR || S.x > b.x1 + CR || S.z < b.z0 - CR || S.z > b.z1 + CR) continue;
    const cx = clamp(S.x, b.x0, b.x1), cz = clamp(S.z, b.z0, b.z1);
    let dx = S.x - cx, dz = S.z - cz, d = Math.hypot(dx, dz);
    if (d === 0) { // centre inside the box: push out along the shortest side
      const opts = [[S.x - b.x0, -1, 0], [b.x1 - S.x, 1, 0], [S.z - b.z0, 0, -1], [b.z1 - S.z, 0, 1]].sort((a, c) => a[0] - c[0])[0];
      hit(opts[1], opts[2], opts[0] + CR); continue;
    }
    if (d < CR) hit(dx / d, dz / d, CR - d);
  }
  for (const o of obbs) { // same test in the rotated box's own frame
    const px = S.x - o.x, pz = S.z - o.z, lx = px * o.ax + pz * o.az, lz = -px * o.az + pz * o.ax;
    if (Math.abs(lx) > o.hw + CR || Math.abs(lz) > o.hd + CR) continue;
    const cx = clamp(lx, -o.hw, o.hw), cz = clamp(lz, -o.hd, o.hd);
    let dx = lx - cx, dz = lz - cz, d = Math.hypot(dx, dz), depth;
    if (d === 0) {
      const ex = o.hw - Math.abs(lx), ez = o.hd - Math.abs(lz);
      if (ex < ez) { dx = Math.sign(lx) || 1; dz = 0; depth = ex + CR; } else { dx = 0; dz = Math.sign(lz) || 1; depth = ez + CR; }
    } else if (d < CR) { dx /= d; dz /= d; depth = CR - d; } else continue;
    hit(dx * o.ax - dz * o.az, dx * o.az + dz * o.ax, depth);
  }
  for (const c of circles) {
    const dx = S.x - c.x, dz = S.z - c.z, d = Math.hypot(dx, dz), m = c.r + CR;
    if (d < m && d > 0) hit(dx / d, dz / d, m - d);
  }
  const d = Math.hypot(S.x, S.z);
  if (d > LIMIT) hit(-S.x / d, -S.z / d, d - LIMIT);
}

/* ---------- camera ---------- */
// where a segment (ax,az)+(dx,dz)*t, t in [0,1], first enters an axis-aligned box; 1 when it misses
function segBox(ax, az, dx, dz, x0, x1, z0, z1) {
  let t0 = 0, t1 = 1;
  for (const [a, d, lo, hi] of [[ax, dx, x0, x1], [az, dz, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return 1; continue; }
    let ta = (lo - a) / d, tb = (hi - a) / d; if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return 1;
  }
  return t0;
}
function camBlock(ax, az, bx, bz, y) { // fraction of the car-to-camera line that is clear of tall buildings
  const dx = bx - ax, dz = bz - az, m = 0.5;
  const lx0 = Math.min(ax, bx) - m, lx1 = Math.max(ax, bx) + m, lz0 = Math.min(az, bz) - m, lz1 = Math.max(az, bz) + m;
  let best = 1;
  for (const b of boxes) {
    if (b.h < y || b.x1 < lx0 || b.x0 > lx1 || b.z1 < lz0 || b.z0 > lz1) continue;
    best = Math.min(best, segBox(ax, az, dx, dz, b.x0 - m, b.x1 + m, b.z0 - m, b.z1 + m));
  }
  for (const o of obbs) {
    if (o.h < y) continue;
    const px = ax - o.x, pz = az - o.z;
    best = Math.min(best, segBox(px * o.ax + pz * o.az, -px * o.az + pz * o.ax, dx * o.ax + dz * o.az, -dx * o.az + dz * o.ax, -o.hw - m, o.hw + m, -o.hd - m, o.hd + m));
  }
  return best;
}
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camWant = new THREE.Vector3(), camAim = new THREE.Vector3();
function updateCamera(dt, vf) {
  const sp = Math.abs(vf);
  const portrait = innerWidth < innerHeight;
  let dist = (portrait ? 12.5 : 9.5) + sp * 0.09 + S.boost * 0.6;
  const height = (portrait ? 5.6 : 4.2) + sp * 0.03 - S.boost * 0.3;
  const fx = -Math.sin(S.h), fz = -Math.cos(S.h);
  // pull the camera in when a building stands between it and the car
  const clear = camBlock(S.x, S.z, S.x - fx * dist, S.z - fz * dist, height * 0.8);
  const blocked = clear < 1;
  if (blocked) dist = Math.max(2.5, dist * clear - 0.4);
  const want = camWant.set(S.x - fx * dist, height, S.z - fz * dist);
  const look = camAim.set(S.x + fx * 4, 1.2, S.z + fz * 4);
  if (snapCam) { camPos.copy(want); camLook.copy(look); snapCam = false; }
  const k = blocked ? 18 : reduced ? 4 : 7;
  camPos.x = damp(camPos.x, want.x, k, dt); camPos.z = damp(camPos.z, want.z, k, dt); camPos.y = damp(camPos.y, want.y, k, dt);
  camLook.lerp(look, 1 - Math.exp(-((reduced ? 4 : 7) + 3) * dt));
  camera.position.copy(camPos);
  if (S.shake > 0.01 && !reduced) { camera.position.x += (Math.random() - 0.5) * S.shake * 0.6; camera.position.y += (Math.random() - 0.5) * S.shake * 0.4; }
  S.shake = damp(S.shake, 0, 6, dt);
  if (S.boost > 0.5 && !reduced) S.shake = Math.max(S.shake, 0.05);
  camera.lookAt(camLook);
  const base = portrait ? 72 : 58;
  const fov = base + Math.min(sp, NOS_MAX) * (reduced ? 0.12 : 0.42) + S.boost * (reduced ? 2 : 9);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = damp(camera.fov, fov, 3, dt); camera.updateProjectionMatrix(); }
}

/* ---------- post ---------- */
const bloomOn = !phone && innerWidth > 900;
let composer = null;
if (bloomOn) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.86));
  composer.addPass(new OutputPass());
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  sizeMap();
});

/* ---------- HUD ---------- */
const spArc = $('#spArc'), spNum = $('#spNum');
const nosFill = $('#nosFill'), nosBox = $('#nosBox'), nosLines = $('#nosLines');
const arcLen = spArc.getTotalLength();
spArc.style.strokeDasharray = arcLen; spArc.style.strokeDashoffset = arcLen;
const zoneTag = $('#zoneTag'), zoneCard = $('#zoneCard');
function showCard(p) {
  if (!p) { zoneCard.hidden = true; zoneTag.classList.remove('on'); return; }
  $('#zcKind').textContent = p.kind; $('#zcTitle').textContent = p.title; $('#zcText').textContent = p.text || '';
  $('#zcOpen span').textContent = p.bill ? 'Open mission' : 'Open';
  zoneCard.hidden = !!(panelOpen || quickOpen || caseOpen);
  zoneTag.textContent = p.title; zoneTag.classList.add('on');
}
$('#zcOpen').addEventListener('click', () => current && openPlace(current));

// minimap: north-up, the whole island always visible, so every place is one tap away
const map = $('#minimap'), mg = map.getContext('2d'), mapBase = document.createElement('canvas');
let MW = 180, MS = 1;
const toMap = (x, z) => [MW / 2 + x * MS, MW / 2 + z * MS];
function sizeMap() {
  MW = map.clientWidth || 180;
  const dpr = Math.min(devicePixelRatio, 2);
  map.width = mapBase.width = MW * dpr; map.height = mapBase.height = MW * dpr;
  mg.setTransform(dpr, 0, 0, dpr, 0, 0);
  MS = (MW / 2 - 4) / (ISLAND + 4);
  const g = mapBase.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, MW, MW);
  g.fillStyle = '#160d3a'; g.fillRect(0, 0, MW, MW);
  g.fillStyle = '#d9a57f'; g.beginPath(); g.arc(MW / 2, MW / 2, ISLAND * MS, 0, 7); g.fill();
  g.fillStyle = '#25493f'; g.beginPath(); g.arc(MW / 2, MW / 2, 154 * MS, 0, 7); g.fill();
  g.fillStyle = 'rgba(80,60,130,.9)';
  boxes.forEach(b => { const [x, y] = toMap(b.x0, b.z0); g.fillRect(x, y, (b.x1 - b.x0) * MS, (b.z1 - b.z0) * MS); });
  obbs.forEach(o => { const [x, y] = toMap(o.x, o.z); g.save(); g.translate(x, y); g.rotate(Math.atan2(o.az, o.ax)); g.fillRect(-o.hw * MS, -o.hd * MS, o.hw * 2 * MS, o.hd * 2 * MS); g.restore(); });
  g.strokeStyle = '#8f86b8'; g.lineWidth = Math.max(2.5, ROAD * MS);
  g.beginPath(); g.arc(MW / 2, MW / 2, R * MS, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(...toMap(0, -LIMIT)); g.lineTo(...toMap(0, LIMIT)); g.moveTo(...toMap(-LIMIT, 0)); g.lineTo(...toMap(LIMIT, 0)); g.stroke();
  PLACES.forEach(p => { const [x, y] = toMap(p.x, p.z); g.fillStyle = p.color; g.beginPath(); g.arc(x, y, p.bill ? 2.2 : 4.5, 0, 7); g.fill(); if (!p.bill) { g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke(); } });
}
sizeMap();
// the HUD is hidden (0 px wide) at load and the map's CSS size differs on touch screens and in landscape,
// so size it again whenever its box really changes, or taps would land on the wrong place
if (window.ResizeObserver) new ResizeObserver(() => { if (map.clientWidth && map.clientWidth !== MW) sizeMap(); }).observe(map);
function drawMap(t) {
  mg.clearRect(0, 0, MW, MW);
  mg.drawImage(mapBase, 0, 0, MW, MW);
  if (route) {
    const [bx, by] = toMap(route.x, route.z);
    mg.setLineDash([4, 4]); mg.strokeStyle = '#ffb547'; mg.lineWidth = 2; mg.beginPath();
    if (gps.pts.length > 1) gps.pts.forEach((p, i) => mg[i ? 'lineTo' : 'moveTo'](...toMap(p.x, p.z))); // the road route
    else { mg.moveTo(...toMap(S.x, S.z)); mg.lineTo(bx, by); }
    mg.stroke(); mg.setLineDash([]);
    mg.strokeStyle = '#ffb547'; mg.lineWidth = 2; mg.beginPath(); mg.arc(bx, by, 6 + Math.sin(t * 5) * 1.5, 0, 7); mg.stroke();
  }
  const [cx, cy] = toMap(S.x, S.z);
  mg.save(); mg.translate(cx, cy); mg.rotate(-S.h);
  mg.fillStyle = '#fff'; mg.strokeStyle = '#ff3fb4'; mg.lineWidth = 2;
  mg.beginPath(); mg.moveTo(0, -7); mg.lineTo(5, 5); mg.lineTo(0, 2.5); mg.lineTo(-5, 5); mg.closePath(); mg.stroke(); mg.fill();
  mg.restore();
}
let tipTimer;
map.addEventListener('pointerdown', e => {
  const r = map.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  let best = null, bd = 16;
  PLACES.forEach(p => { const [x, y] = toMap(p.x, p.z); const d = Math.hypot(x - mx, y - my) - (p.bill ? 0 : 3); if (d < bd) { bd = d; best = p; } });
  const tip = $('#mapTip');
  if (!best) { tip.hidden = true; return; }
  mapTip(best.title);
  setRoute(best);
});
function mapTip(text) {
  const tip = $('#mapTip');
  tip.textContent = text; tip.hidden = false;
  clearTimeout(tipTimer); tipTimer = setTimeout(() => { tip.hidden = true; }, 2200);
}
function setRoute(p) {
  route = p; gps.at = -1; // recompute the GPS line right away
  const el = $('#route');
  if (!p) { el.hidden = true; gps.pts = []; gps.mesh.visible = false; return; }
  el.hidden = false;
  el.innerHTML = `<i aria-hidden="true" id="rtArrow" style="display:inline-block;font-style:normal">↑</i><span id="rtText"></span><button type="button" aria-label="Clear route">×</button>`;
  el.querySelector('button').addEventListener('click', () => { setRoute(null); canvas.focus({ preventScroll: true }); });
}
function updateRoute() {
  if (!route) return;
  const dx = route.x - S.x, dz = route.z - S.z, d = Math.hypot(dx, dz);
  if (d < route.r) { setRoute(null); return; }
  const ang = Math.atan2(-dx, -dz) - S.h; // relative to the car's heading
  const a = $('#rtArrow'), t = $('#rtText');
  if (a) a.style.transform = `rotate(${-ang}rad)`;
  if (t) t.textContent = `${route.title} · ${Math.round(d)} m`;
}

/* ---------- toasts ---------- */
const toastEl = $('#toast');
let toastTimer;
function toast(msg, ms = 2200) {
  if (!toastEl) return;
  toastEl.textContent = msg; toastEl.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
}

/* ---------- GPS line: glowing dashes along the road to the route target ---------- */
const gps = (() => {
  const N = 70, GAP = 3.6;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb547').multiplyScalar(2), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 1.7).rotateX(-Math.PI / 2), mat, N);
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1; world.add(mesh);
  const o = new THREE.Object3D();
  const self = { mesh, pts: [], at: -1 };
  self.update = (t, dt) => {
    if (!route || !started) { mesh.visible = false; return; }
    if ((self.at -= dt) < 0) { self.at = 0.25; self.pts = roadPath(S.x, S.z, route.x, route.z); } // 4 times a second
    const pts = self.pts;
    let n = 0, walked = 0, next = 4 + (reduced ? 0 : GAP - (t * 7) % GAP); // dashes drift toward the target
    for (let i = 1; i < pts.length && n < N; i++) {
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      const ux = dx / len, uz = dz / len, last = i === pts.length - 1;
      while (next <= walked + len && n < N) {
        const s = next - walked, lane = last && len - s < 6 ? 0 : 2.6; // right-hand lane, merging to the pad at the end
        o.position.set(a.x + ux * s - uz * lane, 0.115, a.z + uz * s + ux * lane); // above sidewalks (0.1), below curbs (0.16) and pads (0.18)
        o.rotation.set(0, Math.atan2(ux, uz), 0); o.updateMatrix(); mesh.setMatrixAt(n++, o.matrix);
        next += GAP;
      }
      walked += len;
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; mesh.visible = n > 0;
  };
  return self;
})();

/* ---------- skid marks: a pooled ring of fading decals behind the rear wheels ---------- */
const skids = (() => {
  const N = 320, LIFE = 9;
  const geo = new THREE.PlaneGeometry(0.3, 1).rotateX(-Math.PI / 2);
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); geo.setAttribute('aFade', fade);
  const mat = new THREE.MeshBasicMaterial({ color: '#07050c', transparent: true, opacity: 0.6, depthWrite: false });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <opaque_fragment>', 'diffuseColor.a *= vFade;\n#include <opaque_fragment>');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, N); mesh.frustumCulled = false;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) mesh.setMatrixAt(i, zero);
  world.add(mesh);
  const born = new Float32Array(N).fill(-1e9), o = new THREE.Object3D(), last = [null, null];
  let head = 0, fadeT = 0;
  return {
    update(t, dt, on) {
      if (on) {
        const c = Math.cos(S.h), s = Math.sin(S.h);
        [-0.9, 0.9].forEach((lx, w) => { // rear wheels sit at +1.42 along the car
          const x = S.x + lx * c + 1.42 * s, z = S.z - lx * s + 1.42 * c, p = last[w];
          if (!p) { last[w] = { x, z }; return; }
          const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
          if (d < 0.55) return;
          if (d < 4) {
            o.position.set((x + p.x) / 2, 0.105, (z + p.z) / 2); // above sidewalk tops (0.1)
            o.rotation.set(0, Math.atan2(dx, dz), 0); o.scale.set(1, 1, d + 0.06); o.updateMatrix();
            mesh.setMatrixAt(head, o.matrix); born[head] = t; fade.array[head] = 1; head = (head + 1) % N;
            mesh.instanceMatrix.needsUpdate = true; fade.needsUpdate = true;
          }
          last[w] = { x, z };
        });
      } else last[0] = last[1] = null;
      if ((fadeT += dt) > 0.2) { // fade a few times a second, not every frame
        fadeT = 0;
        for (let i = 0; i < N; i++) if (fade.array[i] > 0) fade.array[i] = Math.max(0, 1 - (t - born[i]) / LIFE);
        fade.needsUpdate = true;
      }
    },
  };
})();

/* ---------- nitro refill pads on the four ring junctions ---------- */
const nosPads = (() => {
  const tag = label('NOS', 'refill', '#3aa8ff', 0.42);
  const ringGeo = new THREE.RingGeometry(3.9, 4.4, 48), discGeo = new THREE.CircleGeometry(4.4, 40), ringMat = glow('#3aa8ff');
  return ARM.map(([ax, az]) => {
    const g = new THREE.Group(); g.position.set(ax * R, 0, az * R);
    const disc = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ color: '#3aa8ff', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.2; disc.renderOrder = 2;
    const ring = new THREE.Mesh(ringGeo, ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.21; ring.renderOrder = 2;
    const lb = tag.clone(); lb.position.y = 3.2;
    g.add(disc, ring, lb); world.add(g);
    return { x: ax * R, z: az * R, cd: 0, disc, ring, lb };
  });
})();
function updateNosPads(t, dt) {
  for (const p of nosPads) {
    if (p.cd > 0) p.cd -= dt;
    const ready = p.cd <= 0;
    p.ring.visible = p.lb.visible = ready;
    p.disc.material.opacity = ready ? 0.2 + (reduced ? 0 : Math.sin(t * 4) * 0.06) : 0.06;
    if (ready && started && !paused() && S.nos < 0.97 && Math.hypot(S.x - p.x, S.z - p.z) < 4.6) {
      S.nos = 1; S.nosLock = false; p.cd = 10;
      engine.blip(880, 0.12); toast('Nitro refilled', 1400);
    }
  }
}

/* ---------- drift score: builds while you slide, shown briefly when the slide ends ---------- */
const driftEl = $('#drift');
const drift = { score: 0, idle: 0, hold: 0 };
function updateDrift(dt, vf, vl, hb) {
  const slide = !paused() && (hb || drift.score > 0) && Math.abs(vl) > 2.5 && Math.abs(vf) > 7;
  if (slide) {
    drift.score += Math.abs(vl) * Math.abs(vf) * dt * 1.5; drift.idle = 0;
    if (drift.score > 30 && driftEl) { driftEl.textContent = `Drift ${Math.round(drift.score)}`; driftEl.classList.add('on'); }
  } else if (drift.score > 0) {
    if ((drift.idle += dt) > 0.45) {
      if (drift.score > 30 && driftEl) { driftEl.textContent = `Drift +${Math.round(drift.score)}`; drift.hold = 1.3; }
      drift.score = 0;
    }
  } else if (drift.hold > 0 && (drift.hold -= dt) <= 0) driftEl?.classList.remove('on');
}

/* ---------- mission run: a time trial through the featured billboards ---------- */
const runHud = $('#runHud'), runBtn = $('#runBtn');
const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
function startRun() {
  if (!BILLS.length || paused()) return;
  const a0 = BILLS[0].a;
  run.order = [...BILLS].sort((p, q) => ((p.a - a0 + 360) % 360) - ((q.a - a0 + 360) % 360));
  const st = (a0 - 8) * Math.PI / 180; // start line just before the first billboard, heading round the ring
  Object.assign(S, { x: Math.cos(st) * (R - 3), z: Math.sin(st) * (R - 3), h: Math.PI - st, vx: 0, vz: 0, steer: 0, lastVf: 0, nos: 1, nosLock: false });
  snapCam = true;
  Object.assign(run, { on: true, i: 0, count: 3, time: 0, shown: 0 });
  setRoute(run.order[0]);
  engine.blip(520, 0.15);
  runHud.hidden = false; runBtn?.classList.add('on'); runBtn && (runBtn.querySelector('span').textContent = 'Stop run');
  paintRun();
}
function stopRun(msg) {
  if (!run.on) return;
  run.on = false; run.count = 0; autoOpened = true; // don't pop open the billboard the run ended on
  runHud.hidden = true; runBtn?.classList.remove('on'); runBtn && (runBtn.querySelector('span').textContent = 'Mission run');
  setRoute(null);
  if (msg) toast(msg);
}
function paintRun() {
  if (!runHud) return;
  const n = run.order.length;
  runHud.innerHTML = run.count > 0
    ? `<b>${Math.ceil(run.count)}</b><span>Mission run · ${n} billboards</span>`
    : `<b>${fmt(run.time)}</b><span>Checkpoint ${Math.min(run.i + 1, n)}/${n}${run.best ? ' · best ' + fmt(run.best) : ''}</span>`;
}
function updateRun(dt) {
  if (!run.on || paused()) return; // the clock and the countdown stop while a panel is open
  if (run.count > 0) {
    const before = Math.ceil(run.count);
    run.count -= dt;
    if (Math.ceil(run.count) !== before) engine.blip(run.count > 0 ? 520 : 1040, 0.15);
    if (run.count <= 0) { run.count = 0; toast('Go!', 900); }
    paintRun(); return;
  }
  run.time += dt;
  const cp = run.order[run.i];
  if (Math.hypot(S.x - cp.x, S.z - cp.z) < cp.r + 1.5) {
    run.i++; engine.blip(760, 0.1);
    if (run.i >= run.order.length) {
      const tm = run.time, best = !run.best || tm < run.best;
      if (best) { run.best = tm; try { localStorage.setItem('drive-run-best', String(tm)); } catch {} }
      stopRun(best ? `Mission run done in ${fmt(tm)}. New best!` : `Mission run done in ${fmt(tm)} (best ${fmt(run.best)})`);
      return;
    }
    setRoute(run.order[run.i]);
  } else if (route !== cp) setRoute(cp);
  if ((run.shown += dt) > 0.1) { run.shown = 0; paintRun(); }
}
if (runBtn && !BILLS.length) runBtn.hidden = true; // no featured projects, no billboards to race through
runBtn?.addEventListener('click', () => { run.on ? stopRun('Mission run cancelled') : startRun(); canvas.focus({ preventScroll: true }); });

/* ---------- section nodes, rendered once and moved between the panel and the quick view ---------- */
const nodes = {};
function node(id) {
  if (nodes[id]) return nodes[id];
  const el = document.createElement('div'); el.className = 'sec-node sec-' + id;
  ({
    about: () => {
      el.innerHTML = aboutHTML();
      el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
        const go = b.dataset.go;
        // inside the quick view, jump to that section there: a panel would open under the start screen before the drive starts
        if (quickOpen) { if (go !== 'quick') qvBody.querySelector('#qv-' + go)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); return; }
        go === 'quick' ? openQuick() : openPanel(go);
      }));
    },
    missions: () => { el.innerHTML = `<div class="ar-grid">${ctx.featured.map(missionCard).join('')}</div>`; el.addEventListener('click', e => { const c = e.target.closest('.ar-card'); if (c) cs.open(c.dataset.slug, ctx.featured); }); },
    skills: () => renderSkills(el, ctx),
    experience: () => renderExperience(el, ctx),
    education: () => renderEducation(el, ctx),
    testimonials: () => renderTestimonials(el, ctx),
    archive: () => renderArchive(el, ctx, cs),
    contact: () => renderContact(el, ctx),
  })[id]();
  return (nodes[id] = el);
}
function aboutHTML() {
  const h = P.headline, n = ctx.counts;
  // before + highlighted part + after; no space before an "after" that starts with punctuation
  const lede = h.highlight
    ? `${h.before ? esc(h.before) + ' ' : ''}<span class="grad">${esc(h.highlight)}</span>${h.after ? (/^[.,!?;:]/.test(h.after) ? '' : ' ') + esc(h.after) : ''}`
    : esc(h.text);
  const stats = [
    [`${n.years}+`, 'years building'], [n.projects, 'projects'], [n.featured, 'featured missions'], [n.skills, 'skills tracked'],
    ...P.stats.map(s => [s.value, s.label]),
  ];
  return `
    <p class="ab-lede">${lede}</p>
    <p class="ab-who mono">${esc(P.name)}${P.alias ? ` a.k.a. ${esc(P.alias)}` : ''}</p>
    ${P.intro ? `<p class="ab-text">${esc(P.intro)}</p>` : ''}
    <p class="ab-text">${esc(P.summary)}</p>
    ${[P.statement, P.now, P.outside].filter(Boolean).map(t => `<p class="ab-text">${esc(t)}</p>`).join('')}
    <div class="ab-stats">
      ${stats.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('\n      ')}
    </div>
    <div class="ab-row">
      <a class="btn primary" href="${esc(ctx.cv)}" target="_blank" rel="noopener"><span>Open my CV</span><span aria-hidden="true">↗</span></a>
      <button type="button" class="btn" data-go="contact"><span>Contact me</span></button>
      <button type="button" class="btn" data-go="quick"><span>See everything on one page</span></button>
    </div>
    <div class="ab-links">${ctx.links.map(l => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')}</div>
    ${P.services?.length ? `<h3 class="sub-h">What I do</h3><div class="ab-cards">${P.services.map(v => `<div><strong>${esc(v.title)}</strong><span>${esc(v.text)}</span></div>`).join('')}</div>` : ''}
    ${P.languages?.length ? `<h3 class="sub-h">Languages</h3><ul class="ab-langs">${P.languages.map(l => `<li><span>${esc(l.name)}</span><small>${esc(l.level)}</small><i style="--p:${l.percent}%"></i></li>`).join('')}</ul>` : ''}
    ${P.accomplishments?.length ? `<h3 class="sub-h">Accomplishments</h3><ul class="ab-list">${P.accomplishments.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`;
}
function missionCard(p, i) {
  return `<button type="button" class="ar-card" data-slug="${esc(p.slug)}">
    <span class="ar-media">${p.poster ? `<img src="${esc(p.poster)}" alt="" loading="lazy">` : ''}<b>Mission ${String(i + 1).padStart(2, '0')}</b></span>
    <span class="ar-text"><span class="ar-meta mono">${esc(p.catLabel)}${p.date ? ' · ' + esc(p.date) : ''}</span><strong>${esc(p.title)}</strong><span class="ar-desc">${esc(p.desc)}</span><span class="chips">${p.stack.slice(0, 4).map(s => `<span>${esc(s)}</span>`).join('')}</span></span>
  </button>`;
}
const PANEL = {
  garage: { kind: 'The Garage · About', title: `Hi, I am ${P.shortName}`, parts: [['about']] },
  missions: { kind: 'Mission Board', title: 'Featured projects', parts: [['missions']] },
  skills: { kind: 'Skill Yard', title: 'Skills', parts: [['skills']] },
  career: { kind: 'Career Tower', title: 'Career', parts: [['experience', 'Experience'], ['education', 'Education']] },
  reviews: { kind: 'Reviews Plaza', title: 'Recommendations', parts: [['testimonials']] },
  archive: { kind: 'The Archive', title: `All ${ctx.projects.length} projects`, parts: [['archive']] },
  contact: { kind: 'Radio Tower', title: 'Get in touch', parts: [['contact']] },
};
const panel = $('#panel'), pnBody = $('#pnBody');
let panelReturn = null;
// keep keyboard and screen reader focus inside an open dialog: everything behind it goes inert
function setInert(on, els) {
  for (const el of els) {
    if (!el) continue;
    if (on) { if (el.dataset.inertPrev === undefined) { el.dataset.inertPrev = el.inert ? '1' : '0'; el.inert = true; } }
    else if (el.dataset.inertPrev !== undefined) { el.inert = el.dataset.inertPrev === '1'; delete el.dataset.inertPrev; }
  }
}
const behindPanel = () => [$('.bar'), $('#hud')];
const behindQuick = () => [$('.bar'), $('#hud'), panel, $('#start'), canvas];
const focusable = el => el && el !== document.body && el.isConnected && el.getClientRects().length > 0 && !el.closest('[hidden],[inert]');
// drop every held key, stick and button when a dialog takes over, so nothing is stuck down when it closes
function releaseInput() {
  input.keys.clear(); input.stickX = input.stickY = input.nos = 0;
  stickReset?.(); document.querySelectorAll('.pedal.on').forEach(b => b.classList.remove('on'));
  engine.horn(false);
}
let stickReset = null;
function openPanel(id) {
  const cfg = PANEL[id]; if (!cfg) return;
  releaseInput();
  if (quickOpen) closeQuick(true);
  panelReturn = document.activeElement;
  panelOpen = id;
  $('#pnKind').textContent = cfg.kind; $('#pnTitle').textContent = cfg.title;
  pnBody.replaceChildren();
  cfg.parts.forEach(([n, h]) => { if (h) { const e = document.createElement('h3'); e.className = 'sub-h'; e.textContent = h; pnBody.append(e); } pnBody.append(node(n)); });
  pnBody.scrollTop = 0;
  panel.hidden = false; zoneCard.hidden = true;
  setInert(true, behindPanel());
  if (window.gsap && !reduced) gsap.fromTo('.pn-sheet', { xPercent: 12, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 0.45, ease: 'power3.out' });
  $('#pnClose').focus({ preventScroll: true });
}
function closePanel() {
  if (!panelOpen) return;
  panelOpen = null; panel.hidden = true;
  setInert(false, behindPanel());
  if (current) showCard(current);
  (focusable(panelReturn) ? panelReturn : started ? canvas : $('#startBtn')).focus?.({ preventScroll: true }); // a panel opened from the quick view before the drive started
}
$('#pnClose').addEventListener('click', closePanel);
panel.addEventListener('click', e => { if (e.target === panel) closePanel(); });
function openPlace(p) {
  autoOpened = true;
  if (p.bill) cs.open(p.project.slug, ctx.featured);
  else openPanel(p.id);
}

/* ---------- quick view: every section of data.json on one scrollable page ---------- */
const QV = [
  ['about', 'Garage', 'About'],
  ['missions', 'Missions', 'Featured projects'],
  ['archive', 'Archive', `All ${ctx.projects.length} projects`],
  ['skills', 'Skills', 'Skills'],
  ['experience', 'Experience', 'Experience'],
  ['education', 'Education', 'Education'],
  ['testimonials', 'Reviews', 'Recommendations'],
  ['contact', 'Contact', 'Get in touch'],
];
const HELP = [
  ['W A S D / arrows', 'drive and steer'], ['Shift', 'nitro (refill on the blue junction pads)'], ['Space', 'handbrake, slide for drift points'],
  ['H', 'horn'], ['T', 'mission run: a timed lap through the featured billboards'], ['1 to 7', `route to ${ZONES.map(z => z.title).join(', ')}`],
  ['[ and ]', 'route to the previous or next place, billboards included · 0 clears'], ['R', 'back onto the nearest road'],
  ['Enter', 'open the place you are parked on'], ['Esc', 'close, or cancel a mission run'], ['Touch', 'stick: push up to drive, pull back to brake and reverse, left and right to steer · NOS on the right · tap the map to route'],
];
const quick = $('#quick'), qvBody = $('#qvBody'), qvScroll = $('#qvScroll');
$('#qvJump').innerHTML = QV.map(([id, nav]) => `<a href="#" data-j="${id}">${nav}</a>`).join('');
$('#qvJump').addEventListener('click', e => {
  const a = e.target.closest('[data-j]'); if (!a) return; e.preventDefault();
  qvBody.querySelector('#qv-' + a.dataset.j)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
});
let quickReturn = null;
function openQuick() {
  if (panelOpen) closePanel();
  if (!quickOpen) quickReturn = document.activeElement;
  releaseInput();
  quickOpen = true;
  qvBody.replaceChildren();
  QV.forEach(([id, , title]) => {
    const s = document.createElement('section'); s.className = 'qv-sec'; s.id = 'qv-' + id;
    if (id !== 'about') s.innerHTML = `<h2>${esc(title)}</h2>`;
    s.append(node(id)); qvBody.append(s);
  });
  const help = document.createElement('section'); help.className = 'qv-sec qv-help'; help.id = 'qv-help';
  help.innerHTML = `<h2>Driving controls</h2><ul class="qv-keys">${HELP.map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join('')}</ul>`;
  qvBody.append(help);
  quick.hidden = false; zoneCard.hidden = true;
  setInert(true, behindQuick());
  qvScroll.scrollTop = 0;
  $('#qvClose').focus({ preventScroll: true });
}
function closeQuick(silent) {
  if (!quickOpen) return;
  quickOpen = false; quick.hidden = true;
  setInert(false, behindQuick());
  if (!silent && current) showCard(current);
  if (!silent) (focusable(quickReturn) ? quickReturn : $('#start').hidden ? canvas : $('#startBtn')).focus?.({ preventScroll: true });
}
$('#skipBtn').addEventListener('click', openQuick);
$('#startSkip').addEventListener('click', openQuick);
$('#qvClose').addEventListener('click', () => closeQuick());

addEventListener('case:open', () => { caseOpen = true; zoneCard.hidden = true; releaseInput(); });
addEventListener('case:close', () => { caseOpen = false; lastCaseClose = performance.now(); if (current && !panelOpen && !quickOpen) showCard(current); });

/* ---------- input ---------- */
const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']);
addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  const onButton = /^(BUTTON|A)$/.test(e.target.tagName);
  if (e.metaKey || e.key === 'Meta') { input.keys.clear(); if (e.key !== 'Meta') return; } // macOS drops keyups while Cmd is held
  if (e.key === 'Escape') {
    if (caseOpen || performance.now() - lastCaseClose < 400) return; // the case view handles its own Esc
    // Esc in a search box with text clears it first; a second Esc closes the panel
    if (panelOpen && e.target.matches?.('input[type="search"], input[type="text"]') && e.target.value) { e.target.value = ''; e.target.dispatchEvent(new Event('input', { bubbles: true })); e.preventDefault(); return; }
    if (panelOpen) { closePanel(); e.preventDefault(); } else if (quickOpen) { closeQuick(); e.preventDefault(); }
    else if (run.on) { stopRun('Mission run cancelled'); e.preventDefault(); }
    return;
  }
  if (typing || paused()) {
    if (!started && startReady && !typing && !quickOpen && (e.key === 'Enter' || e.code === 'Space') && e.target === document.body) { e.preventDefault(); start(); }
    return;
  }
  if (GAME.has(e.code) && !(onButton && (e.code === 'Space'))) { input.keys.add(e.code); e.preventDefault(); } // Space on a focused button presses it
  if (e.repeat || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyR' && !run.count) respawn(); // not during the mission run countdown
  if (e.code === 'KeyH') engine.horn(true);
  if (e.code === 'KeyT') { run.on ? stopRun('Mission run cancelled') : startRun(); }
  const dg = /^(?:Digit|Numpad)([0-7])$/.exec(e.code);
  if (dg) { // keyboard alternative to tapping the minimap
    const z = +dg[1] ? ZONES[+dg[1] - 1] : null;
    if (z && route !== z) { setRoute(z); mapTip(z.title); } else { setRoute(null); mapTip('Route cleared'); }
  }
  if (e.code === 'BracketRight' || e.code === 'BracketLeft') {
    const i = PLACES.indexOf(route), n = PLACES.length, p = PLACES[i < 0 ? (e.code === 'BracketRight' ? 0 : n - 1) : (i + (e.code === 'BracketRight' ? 1 : n - 1)) % n];
    setRoute(p); mapTip(p.title);
  }
  if (e.key === 'Enter' && current && !onButton) { e.preventDefault(); openPlace(current); }
});
addEventListener('keyup', e => { input.keys.delete(e.code); if (e.code === 'KeyH') engine.horn(false); if (e.key === 'Meta') input.keys.clear(); });
addEventListener('blur', releaseInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseInput(); });

// touch: the stick alone drives (up = throttle, back = brake then reverse, sideways = steer), NOS on the right
{
  const stick = $('#stick'), knob = $('#knob');
  let id = null, cx = 0, cy = 0;
  // dead zone, then full strength a little before the rim so full throttle is easy to hold
  const shape = v => { const a = Math.abs(v); return a < 0.15 ? 0 : Math.sign(v) * Math.min(1, (a - 0.15) / 0.75); };
  const move = e => {
    const rad = stick.clientWidth / 2 - 10;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy);
    if (d > rad) { dx *= rad / d; dy *= rad / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.stickX = shape(dx / rad);
    input.stickY = shape(dy / rad);
  };
  stickReset = () => { id = null; knob.style.transform = ''; input.stickX = input.stickY = 0; };
  stick.addEventListener('pointerdown', e => {
    if (id !== null) return; // a second finger landing on the stick must not steal it
    id = e.pointerId; stick.setPointerCapture(id); const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(e);
  });
  stick.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId === id) stickReset(); };
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end); stick.addEventListener('lostpointercapture', end);
  const nb = $('#nosBtn');
  let nid = null;
  nb.addEventListener('pointerdown', e => { if (nid !== null) return; nid = e.pointerId; nb.setPointerCapture(nid); input.nos = 1; nb.classList.add('on'); });
  const off = e => { if (e.pointerId !== nid) return; nid = null; input.nos = 0; nb.classList.remove('on'); };
  nb.addEventListener('pointerup', off); nb.addEventListener('pointercancel', off); nb.addEventListener('lostpointercapture', off);
  nb.addEventListener('contextmenu', e => e.preventDefault());
  const prevReset = stickReset;
  stickReset = () => { prevReset(); nid = null; };
}

/* ---------- engine sound: an electric motor whine, made in WebAudio ---------- */
// Clean tones suit the neon car better than a synthetic petrol engine: a sine whose pitch rises with speed,
// a soft fifth and a slightly detuned octave for shimmer, wind noise that builds with speed, and a nitro whoosh.
const engine = (() => {
  let ac = null, master, lp, voiceG, oscA, oscB, oscC, windLp, windG, skid, nosG, pitch = 0, on = soundOn();
  const btn = $('#sndBtn');
  const paint = () => { if (btn) { btn.textContent = on ? 'Sound on' : 'Sound off'; btn.setAttribute('aria-pressed', String(on)); } };
  const noiseSrc = () => {
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ac.createBufferSource(); n.buffer = buf; n.loop = true; n.start(); return n;
  };
  function init() {
    if (ac) { if (ac.state === 'suspended' && !document.hidden) ac.resume().catch(() => {}); return; }
    try { ac = new AudioContext(); } catch { return; }
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3; comp.connect(ac.destination);
    master = ac.createGain(); master.gain.value = 0; master.connect(comp);
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 1500;
    voiceG = ac.createGain(); voiceG.gain.value = 0; lp.connect(voiceG).connect(master);
    const voice = (type, level) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; g.gain.value = level; o.connect(g).connect(lp); o.start(); return o; };
    oscA = voice('sine', 1); oscB = voice('triangle', 0.22); oscC = voice('sine', 0.12);
    windLp = ac.createBiquadFilter(); windLp.type = 'lowpass'; windLp.frequency.value = 400;
    windG = ac.createGain(); windG.gain.value = 0; noiseSrc().connect(windLp).connect(windG).connect(master);
    const sbp = ac.createBiquadFilter(); sbp.type = 'bandpass'; sbp.frequency.value = 1500; sbp.Q.value = 1.6;
    skid = ac.createGain(); skid.gain.value = 0; noiseSrc().connect(sbp).connect(skid).connect(master);
    const nhp = ac.createBiquadFilter(); nhp.type = 'bandpass'; nhp.frequency.value = 900; nhp.Q.value = 0.6;
    nosG = ac.createGain(); nosG.gain.value = 0; noiseSrc().connect(nhp).connect(nosG).connect(master);
  }
  function update(dt, vf, thr, hb, nos, silent) {
    if (!ac) return;
    const t = ac.currentTime, r = Math.min(1.4, Math.abs(vf) / MAX);
    pitch += ((85 + r * 520 + Math.max(0, thr) * 35 + (nos ? 90 : 0)) - pitch) * Math.min(1, dt * 4);
    oscA.frequency.setTargetAtTime(pitch, t, 0.05);
    oscB.frequency.setTargetAtTime(pitch * 1.5, t, 0.05);
    oscC.frequency.setTargetAtTime(pitch * 2.006, t, 0.05);
    lp.frequency.setTargetAtTime(900 + r * 2600, t, 0.08);
    voiceG.gain.setTargetAtTime(0.03 + Math.min(1, r) * 0.06 + Math.max(0, thr) * 0.025, t, 0.1);
    windLp.frequency.setTargetAtTime(300 + r * 2200, t, 0.1);
    windG.gain.setTargetAtTime(r * r * 0.09, t, 0.15);
    const lateral = Math.abs(S.yaw * vf);
    skid.gain.setTargetAtTime(hb && Math.abs(vf) > 6 ? 0.08 : lateral > 45 ? Math.min(0.05, (lateral - 45) / 800) : 0, t, 0.05);
    nosG.gain.setTargetAtTime(nos ? 0.14 : 0, t, nos ? 0.05 : 0.25);
    master.gain.setTargetAtTime(on && !silent ? 0.5 : 0, t, 0.15);
  }
  function thump(power) {
    if (!ac || !on || power < 0.15) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    g.gain.setValueAtTime(Math.min(0.45, power), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.32);
  }
  function blip(freq, len = 0.12) { // short chime for checkpoints, refills and the countdown
    if (!ac || !on) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
  }
  let hornNodes = null;
  function horn(down) { // two detuned square waves through a lowpass, like a small car horn, held while H is down
    if (!ac) return;
    const t = ac.currentTime;
    if (down && on && !hornNodes) {
      const g = ac.createGain(), f = ac.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 1800; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
      const os = [392, 494].map(fr => { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = fr; o.connect(f); o.start(t); return o; });
      f.connect(g).connect(master);
      hornNodes = { g, os };
    } else if (!down && hornNodes) {
      const { g, os } = hornNodes; hornNodes = null;
      g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, 0.03);
      os.forEach(o => o.stop(t + 0.2));
    }
  }
  // no engine drone from a hidden tab
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {}); else if (on) ac.resume().catch(() => {});
  });
  btn?.addEventListener('click', () => { on = !on; setSound(on); paint(); init(); if (!on) horn(false); });
  // the setting is site-wide: follow a change made in another open tab (homepage or another mode)
  addEventListener('storage', e => { if (e.key !== null && e.key !== 'mbf-sound') return; const v = soundOn(); if (v === on) return; on = v; paint(); if (!on) horn(false); });
  addEventListener('keydown', () => { if (on) init(); });
  addEventListener('pointerdown', () => { if (on) init(); });
  addEventListener('pointerup', () => { if (on) init(); }); // on touch screens only the pointerup of a tap may start or resume audio
  paint();
  if (on) init(); // silent until the drive starts; allowed right away if the homepage's press carried over
  return { init, update, thump, blip, horn };
})();

/* ---------- start ---------- */
function start() {
  if (started) return;
  started = true;
  engine.init();
  $('#start').hidden = true;
  $('#hud').hidden = false;
  canvas.setAttribute('tabindex', '-1'); canvas.focus({ preventScroll: true });
  sizeMap(); // the map had no size while the HUD was hidden
  if (touch) $('#hint').hidden = true;
}
$('#startBtn').addEventListener('click', start);

/* ---------- frame loop ---------- */
const clock = new THREE.Clock();
const tip = world.getObjectByName('tip'), beacon = world.getObjectByName('beacon'), foam = world.getObjectByName('foam');
const bubbles = []; world.traverse(o => { if (o.name === 'bubble') bubbles.push(o); });
let mapT = 0;
// quality steps, cheapest visual loss first
const setDPR = v => { renderer.setPixelRatio(Math.min(devicePixelRatio, v)); renderer.setSize(innerWidth, innerHeight); composer?.setPixelRatio(renderer.getPixelRatio()); composer?.setSize(innerWidth, innerHeight); };
const lite = () => {
  if (bushMesh) bushMesh.castShadow = false;
  if (palmLeaves) palmLeaves.castShadow = false;
  const swap = new Map(); // clearcoat and iridescence are the costliest shaders on screen; plain PBR looks close
  car.traverse(o => {
    const m = o.material; if (!o.isMesh || !m?.isMeshPhysicalMaterial) return;
    if (!swap.has(m)) swap.set(m, new THREE.MeshStandardMaterial({ color: m.color, metalness: m.metalness, roughness: m.roughness, envMapIntensity: m.envMapIntensity }));
    o.material = swap.get(m);
  });
  if (phone) { sun.shadow.mapSize.set(512, 512); sun.shadow.map?.dispose(); sun.shadow.map = null; }
};
const noShadows = () => { sun.castShadow = false; setDPR(1.25); };
const gate = governor(phone
  ? [lite, noShadows, () => setDPR(1), () => setDPR(0.9)]
  : [lite, noShadows, () => { disposeComposer(composer); composer = null; setDPR(1); }, () => setDPR(0.9)]);
function frame(now) {
  requestAnimationFrame(frame);
  if (!gate(now)) return;
  const raw = clock.getDelta(), dt = Math.min(raw, 1 / 30), t = clock.elapsedTime;
  const { vf, thr, hb, nos, vl } = physics(dt);
  engine.update(dt, vf, thr, hb, nos, paused());
  flames.forEach((f, i) => { // flicker, stretch with boost (steady with reduced motion)
    f.visible = S.boost > 0.05;
    if (!f.visible) return;
    if (reduced) { f.scale.setScalar(S.boost); return; }
    const fl = 0.75 + Math.sin(t * 60 + i * 2) * 0.15 + Math.random() * 0.2; f.scale.set(S.boost * (0.9 + Math.random() * 0.2), S.boost * (0.9 + Math.random() * 0.2), S.boost * fl);
  });
  skids.update(t, dt, !paused() && ((hb && Math.abs(vf) > 5) || Math.abs(vl) > 3));
  updateDrift(dt, vf, vl, hb);
  updateNosPads(t, dt);
  updateRun(Math.min(raw, 0.25));
  gps.update(t, dt);
  nosLines.style.opacity = (S.boost * 0.9).toFixed(3);
  car.position.set(S.x, 0, S.z); car.rotation.y = S.h;
  body.rotation.set(S.pitch, 0, S.roll);
  wheels.forEach(w => { w.rotation.x -= vf * dt / 0.44; });
  steerPivots.forEach(p => { p.rotation.y = S.steer * 0.5; });
  updateCamera(dt, vf);
  sun.position.set(S.x + skyUniforms.sunDir.value.x * 120, 70, S.z + skyUniforms.sunDir.value.z * 120);
  sun.target.position.set(S.x, 0, S.z);
  sky.position.copy(camera.position);

  // ambient animation
  if (!reduced) {
    tip.rotation.y = t * 0.8; tip.position.y = 18.2 + Math.sin(t * 1.5) * 0.4;
    bubbles.forEach((b, i) => { b.position.y += Math.sin(t * 1.2 + i) * 0.01; });
    foam.material.opacity = 0.25 + Math.sin(t * 0.8) * 0.1;
  }
  beacon.visible = reduced || Math.sin(t * 4) > -0.2;

  // zones
  let inside = null;
  for (const p of PLACES) {
    const d = Math.hypot(p.x - S.x, p.z - S.z);
    const near = d < p.r;
    if (near) inside = p;
    p.beam.material.opacity = damp(p.beam.material.opacity, near ? 0.05 : 0.16 + (reduced ? 0 : Math.sin(t * 2 + p.x) * 0.04), 6, dt);
  }
  // spawning on a pad (?zone= without &open, or R) shows its card but does not open it
  if (inside !== current) { current = inside; parkedFor = 0; autoOpened = spawnNoOpen && !!inside; showCard(current); }
  spawnNoOpen = false;
  if (current && !paused()) {
    parkedFor = Math.abs(vf) < 2 ? parkedFor + Math.min(raw, 0.5) : 0;
    if (parkedFor > 0.7 && !autoOpened && !run.on) openPlace(current);
  }

  // HUD
  if (started) {
    const kmh = Math.round(Math.abs(vf) * 3.6);
    spNum.textContent = kmh;
    nosFill.style.transform = `scaleX(${S.nos})`; nosBox.classList.toggle('on', S.boost > 0.3); nosBox.classList.toggle('low', S.nos < 0.15);
    spArc.style.strokeDashoffset = arcLen * (1 - Math.min(1, Math.abs(vf) / MAX));
    spArc.style.stroke = kmh > 100 ? '#ff4fd8' : '';
    if ((mapT += dt) > 1 / 30) { mapT = 0; drawMap(t); updateRoute(); }
  }

  if (composer) composer.render(); else renderer.render(scene, camera);
}

/* ---------- boot ---------- */
await Promise.race([new Promise(r => { manager.onLoad = r; if (!BILLS.some(b => b.project.poster || b.project.image)) r(); }), new Promise(r => setTimeout(r, 15000))]);
prog.done = prog.total;
snapCam = true;
frame();
setTimeout(() => {
  const l = $('#loader');
  const done = () => l?.remove();
  if (window.gsap && !reduced) gsap.to(l, { opacity: 0, duration: 0.5, onComplete: done }); else done();
  const deep = /^#\/p\//.test(location.hash);
  startReady = true; // Enter/Space on the page start the drive only from here on: pressed under the loader they left
  // the game started behind a start screen whose button then did nothing
  if (params.has('autostart') || params.has('zone') || deep) start();
  else if (!started) { $('#start').hidden = false; $('#startBtn').focus({ preventScroll: true }); }
  if (params.has('quick')) openQuick();
  if (params.get('zone')) {
    const z = PLACES.find(p => p.id === params.get('zone'));
    if (z) { S.x = z.x; S.z = z.z + (z.bill ? 0 : 3); snapCam = true; if (params.has('open')) openPlace(z); spawnNoOpen = true; }
  }
}, 350);
