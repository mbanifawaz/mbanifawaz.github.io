// The film: the whole portfolio as a movie that plays by itself.
// Every scene is a GSAP timeline placed on one master timeline, so the film can pause, seek and jump
// between chapters. Videos inside scenes follow the playhead, and the score follows play/pause.
import { loadData, esc, asset } from '../shared/data.js';
import { initCase } from '../shared/case.js';
import { soundOn as savedSound, setSound as saveSound, onFirstGesture } from '../shared/sound.js';
// Safari before 15.4 has no Array#at; the film uses it while building
if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', { value(n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; }, configurable: true, writable: true });

const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
// phones in either orientation (a landscape phone is wide but short): shorter texts, lighter effects
const mq = matchMedia('(max-width: 760px), (max-height: 520px)');
let mobile = mq.matches; // the film is rebuilt when this changes (e.g. a phone rotating)
const FADE = 1.1;

let ctx;
try { ctx = await loadData(); }
catch (err) { // nothing to show without the data: say so on the boot screen and offer the classic site
  $('#boot .boot-in').innerHTML = `<span class="mono">The projector jammed</span><strong>The film couldn't load</strong>
    <p class="boot-err">Check your connection and reload, or <a href="../classic/">open the classic portfolio</a>.</p>`;
  throw err;
}
const cs = initCase(ctx);
// everything about the person comes from data.json (profile), so an edit there shows up in the film
const pf = ctx.profile;
document.title = `${pf.name} — Film`;
{ const logo = $('.ui-logo b'); if (logo && pf.firstName) logo.textContent = pf.firstName[0].toUpperCase(); }
const stage = $('#stage');
const master = gsap.timeline({ paused: true });
const scenes = [];
const chapters = [];
let cursor = 0, total = 0, booted = false;
// layout fixes re-run on every resize that doesn't need a full rebuild (credit roll, fitted blocks)
const relayouts = [];
const relayout = () => relayouts.forEach(f => f());
// sizes of the viewport at the last build: a big change rebuilds the film, a small one only re-measures
let builtW = innerWidth, builtH = innerHeight;

const lines = arr => arr.map(l => `<span class="ln"><span>${l}</span></span>`).join('');
const trim = (t, n = 230) => {
  t = String(t).replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n), dot = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '));
  const sp = cut.lastIndexOf(' ');
  return dot > n * .5 ? cut.slice(0, dot + 1) : (sp > 0 ? cut.slice(0, sp) : cut) + '…';
};
const pad = n => String(n).padStart(2, '0');

// category names with proper plurals ("3 Websites", "1 Script"); the portfolio filters name most plurals already
const PLURAL = { App: 'Apps', Web: 'Websites', Project: 'Projects', Script: 'Scripts', Course: 'Courses' };
const SINGULAR = { Web: 'Website' };
const filterLabels = Object.fromEntries((ctx.raw.portfolio?.filters || []).map(f => [String(f.value).replace(/^\./, ''), f.label]));
const catName = (p, n = 1) => {
  const c = p.catLabel;
  if (n === 1) return SINGULAR[c] || c;
  const f = filterLabels[p.cat];
  return f && f !== c ? f : PLURAL[c] || c + 's';
};
const LINK_NAMES = { linkedin: 'LinkedIn', github: 'GitHub', youtube: 'YouTube', whatsapp: 'WhatsApp' };
const isPlaceholder = src => !src || /(^|\/)(empty|placeholder|default|blank)\.[a-z]+$/i.test(src);
const initials = name => String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const clean = t => String(t ?? '').replace(/\s+/g, ' ').trim();
// renders `html` in an invisible scene, lets `fn` measure it, then removes it
const probe = (html, fn) => {
  const el = document.createElement('section');
  el.className = 'scene'; el.innerHTML = html; stage.append(el);
  try { return fn(el); } finally { el.remove(); }
};
const vpad = el => { const c = getComputedStyle(el); return parseFloat(c.paddingTop) + parseFloat(c.paddingBottom); };
// shrinks a block uniformly when it would not fit its frame (tiny phones, short landscape screens)
function fitBlock(box, inner) {
  const f = () => {
    inner.style.scale = '';
    const avail = box.clientHeight - vpad(box), h = inner.offsetHeight;
    if (h > avail && h > 0) inner.style.scale = String(Math.max(.5, avail / h));
  };
  f(); relayouts.push(f);
}
// splits text into sentences (keeping closing quotes), and a too-long sentence into word runs
// (only at a space after . ! ?, so "Node.js" or "3.1" stay whole, and never right after "Mr." and the like)
// (no regex lookbehind: older Safari can't parse one, and a syntax error would stop the whole film)
const sentences = t => clean(t).replace(/([.!?]["'”’)\]]*)\s+/g, '$1\u0000').split('\u0000').reduce((out, x) => {
  if (out.length && /\b(?:Mr|Mrs|Ms|Dr|Sr|Jr|St|vs|e\.g|i\.e)\.["'”’]?$/i.test(out.at(-1))) out[out.length - 1] += ' ' + x; else out.push(x);
  return out;
}, []).filter(Boolean);

// One scene: builds its DOM, gets a timeline that fades it in and out, and sits on the master after the last one.
// `bg` is a blurred backdrop image; `glow` is a soft gradient backdrop for scenes without a usable image.
// `chapter` starts a chapter (a mark on the track, a stop for prev/next); `minor` ones (each project, each quote)
// are stops for prev/next and get a small tick, so a viewer can skip one quote or one project at a time.
function scene({ chapter, minor = false, dur, cls = '', html, bg, glow = false, build, hold = false, video, duck = false }) {
  const cut = !!(bg || glow);
  const el = document.createElement('section');
  el.className = `scene ${cls}`;
  el.innerHTML = (bg ? '<div class="bg"></div>' : glow ? '<div class="bg bg-glow"></div>' : '') + html;
  // set as a property (a quote in a file name would break a url('...') inside the style attribute)
  if (bg) el.querySelector('.bg').style.backgroundImage = `url("${String(bg).replace(/["\\\n]/g, encodeURIComponent)}")`;
  stage.append(el);
  const tl = gsap.timeline();
  tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: FADE, ease: 'power1.inOut' }, 0);
  if (cut && !reduce) tl.fromTo(el.querySelector('.bg'), { scale: 1.25 }, { scale: 1.05, duration: dur, ease: 'none' }, 0);
  if (cut && !reduce && !mobile) { // the subject racks into focus as the shot opens (too heavy for phones)
    const focus = el.querySelector('.pj-media, .quote-in');
    if (focus) tl.fromTo(focus, { filter: 'blur(14px) brightness(1.6)' }, { filter: 'blur(0px) brightness(1)', duration: 1.3, ease: 'power2.out', immediateRender: false }, 0);
  }
  build?.(el, tl, dur);
  if (!hold) tl.to(el, { autoAlpha: 0, duration: FADE, ease: 'power1.inOut' }, dur - FADE);
  else tl.set({}, {}, dur);
  const start = cursor ? cursor - (cut ? FADE : FADE * .35) : 0;
  master.add(tl, start);
  if (cut && !reduce) { // a warm light leak sweeps across each cut, like film running through the gate
    const leak = $('#leak');
    master.fromTo(leak, { autoAlpha: 0, xPercent: -35 }, { autoAlpha: .75, xPercent: 5, duration: .7, ease: 'power2.in', immediateRender: false }, start)
      .fromTo(leak, { autoAlpha: .75, xPercent: 5 }, { autoAlpha: 0, xPercent: 40, duration: 1.1, ease: 'power2.out', immediateRender: false }, start + .7);
  }
  if (chapter) chapters.push({ name: chapter, t: start, minor });
  const s = { el, start, dur, duck };
  if (video) s.v = el.querySelector('.pj-media video');
  scenes.push(s);
  cursor = start + dur;
  return el;
}
// text reveals; with reduced motion they are plain crossfades
const reveal = (tl, el, at, opts = {}) => reduce
  ? tl.fromTo(el.querySelectorAll('.ln > span'), { autoAlpha: 0 }, { autoAlpha: 1, duration: .9, ease: 'power1.out', stagger: .12, ...opts }, at)
  : tl.fromTo(el.querySelectorAll('.ln > span'), { yPercent: 115 }, { yPercent: 0, duration: 1.1, ease: 'expo.out', stagger: .12, ...opts }, at);
const rise = (tl, targets, at, stagger = .08) => reduce
  ? tl.fromTo(targets, { autoAlpha: 0 }, { autoAlpha: 1, duration: .8, ease: 'power1.out', stagger }, at)
  : tl.fromTo(targets, { y: 26, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .9, ease: 'power3.out', stagger }, at);
const sub = (tl, el, at, len) => { const s = el.querySelector('.sub'); if (!s) return; tl.fromTo(s, { autoAlpha: 0 }, { autoAlpha: 1, duration: .4 }, at).to(s, { autoAlpha: 0, duration: .4 }, at + len); };

// Act title cards land on a hit: a short light flash and a scale pulse on the title, then a softer second beat.
function actCard(n, title, chapter) {
  scene({ chapter, dur: 3.6, cls: 'act', html: `<div class="center"><div><div class="eyebrow">Act ${n}</div><h2 class="huge" style="margin-top:18px">${lines([title])}</h2></div></div>`,
    build: (el, tl) => {
      rise(tl, el.querySelector('.eyebrow'), .3); reveal(tl, el, .5);
      if (reduce) return;
      const h = el.querySelector('.huge');
      tl.fromTo(h, { scale: 1.07 }, { scale: 1, duration: 1, ease: 'expo.out', immediateRender: false }, .5)
        .fromTo(h, { scale: 1 }, { scale: 1.025, duration: .08, ease: 'power2.out', immediateRender: false }, 2.1)
        .fromTo(h, { scale: 1.025 }, { scale: 1, duration: .6, ease: 'power2.out', immediateRender: false }, 2.18);
    } });
  if (reduce) return;
  const t0 = scenes.at(-1).start, f = $('#flash');
  master.fromTo(f, { autoAlpha: 0 }, { autoAlpha: .3, duration: .07, ease: 'power2.in', immediateRender: false }, t0 + .45)
    .fromTo(f, { autoAlpha: .3 }, { autoAlpha: 0, duration: .7, ease: 'power2.out', immediateRender: false }, t0 + .52)
    .fromTo(f, { autoAlpha: 0 }, { autoAlpha: .1, duration: .06, immediateRender: false }, t0 + 2.1)
    .fromTo(f, { autoAlpha: .1 }, { autoAlpha: 0, duration: .5, immediateRender: false }, t0 + 2.16);
}

function buildFilm() {
  stage.innerHTML = '';
  master.clear();
  scenes.length = 0; chapters.length = 0; relayouts.length = 0; cursor = 0;
  builtW = innerWidth; builtH = innerHeight;
  const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(11); // same layout on every build
  // title card: the first name, then the rest of the name in italics
  const nameRest = pf.name.trim().slice(pf.firstName.length).trim();
  const titleName = [esc(pf.firstName), ...(nameRest ? [`<em>${esc(nameRest)}</em>`] : [])];
  const tagline = [pf.since ? `Writing software since ${pf.since}.` : '', pf.city ? `Based in ${pf.city}.` : ''].filter(Boolean).join(' ');
  // headline: the highlighted words get the gradient, the text around them sits on its own lines
  const hl = pf.headline;
  const headLines = hl.highlight ? [hl.before && esc(hl.before), `<span class="g">${esc(hl.highlight)}</span>`, hl.after && esc(hl.after)].filter(Boolean) : [esc(hl.text)];

  /* ---------- cold open ---------- */
  scene({ chapter: 'Opening', dur: 7, html: `
    <div class="center"><div>
      <div class="eyebrow">A portfolio film</div>
      <h1 class="huge" style="margin-top:22px">${lines(titleName)}</h1>
    </div></div>
    <p class="sub">${esc(tagline)}</p>`,
    build: (el, tl) => { rise(tl, el.querySelector('.eyebrow'), .6); reveal(tl, el, 1.2, { stagger: .25, duration: 1.6 }); sub(tl, el, 3, 3.2);
      if (!reduce) tl.fromTo(el.querySelector('.huge'), { scale: .94 }, { scale: 1.04, duration: 7, ease: 'none' }, 0); } });

  scene({ dur: 6.5, html: `<div class="center"><h2 class="big">${lines(headLines)}</h2></div>`,
    build: (el, tl) => reveal(tl, el, .5, { stagger: .35 }) });

  const stat = (n, l) => `<div class="stat"><b data-n="${n}">0</b><span>${esc(l)}</span></div>`;
  scene({ dur: 8.5, cls: 'stats-scene', html: `
    <div class="center"><div>
      <div class="stats">${stat(ctx.counts.years, 'years building')}${stat(ctx.counts.projects, 'projects')}${stat(ctx.counts.testimonials, 'recommendations')}${stat(ctx.counts.roles, 'roles')}</div>
      ${pf.summary ? `<p class="summary">${esc(clean(pf.summary))}</p>` : ''}
    </div></div>`,
    build: (el, tl) => {
      rise(tl, el.querySelectorAll('.stat'), .4, .15);
      el.querySelectorAll('.stat b').forEach((b, i) => tl.fromTo(b, { textContent: 0 }, { textContent: +b.dataset.n, snap: { textContent: 1 }, duration: 2, ease: 'power2.out' }, .5 + i * .15));
      rise(tl, el.querySelector('.summary'), 2.6);
      fitBlock(el.querySelector('.center'), el.querySelector('.center > div'));
    } });

  /* ---------- act I: the work ---------- */
  const rest = ctx.projects.filter(p => !p.featured);
  if (ctx.featured.length || rest.length) actCard('I', 'The <em>work</em>', 'The work');
  ctx.featured.forEach((p, i) => {
    const hasVideo = !!p.video;
    // phones get a shorter description; the full story is one tap away in the case study
    const desc = mobile ? trim(p.desc, 110) : clean(p.desc);
    const hl0 = clean(p.highlights[0]);
    // long enough to read the description and the caption (about 32 characters a second), never under 8.5 s
    const dur = Math.max(8.5, 2.6 + (desc.length + hl0.length) / 32);
    const dx = Math.min(160, innerWidth * (innerWidth > innerHeight && innerHeight <= 520 ? .035 : .08)); // sideways drift scales with the screen so the frame never leaves it
    scene({ chapter: `The work · ${p.title}`, minor: true, dur, bg: p.poster, glow: !p.poster, video: hasVideo, html: `
      <div class="pj">
        <div class="pj-media">${hasVideo ? `<video muted playsinline loop preload="none" tabindex="-1" aria-hidden="true" data-src="${esc(p.video)}"${p.poster ? ` poster="${esc(p.poster)}"` : ''}></video>` : p.poster ? `<img src="${esc(p.poster)}" alt="">` : ''}</div>
        <div class="pj-shade"></div>
        <div class="pj-text">
          <div class="pj-num">MISSION ${pad(i + 1)} / ${pad(ctx.featured.length)} · ${esc(catName(p).toUpperCase())}</div>
          <h3 class="pj-title">${lines([esc(p.title)])}</h3>
          <p class="pj-desc">${esc(desc)}</p>
          <div class="pj-stack">${p.stack.slice(0, 5).map(s => `<span>${esc(s)}</span>`).join('')}</div>
          <button type="button" class="btn pj-open" data-slug="${esc(p.slug)}"><span>Open the case study</span><span aria-hidden="true">→</span></button>
        </div>
      </div>
      ${hl0 ? `<p class="sub top">${esc(hl0)}</p>` : ''}`,
      build: (el, tl) => {
        const m = el.querySelector('.pj-media');
        gsap.set(m, { xPercent: -50, yPercent: -50 });
        const dir = i % 2 ? -1 : 1;
        if (reduce) tl.fromTo(m, { autoAlpha: 0 }, { autoAlpha: 1, duration: 1 }, .2);
        else if (mobile) { // a flat, cheap push instead of the 3D swing
          tl.fromTo(m, { autoAlpha: 0 }, { autoAlpha: 1, duration: 1, ease: 'power1.out' }, .1)
            .fromTo(m, { scale: 1.08 }, { scale: 1, duration: dur, ease: 'sine.out' }, 0);
        } else { // the 3D swing runs the whole scene, but the frame is fully visible after the first second
          tl.fromTo(m, { scale: 1.2, rotationY: -16 * dir, rotationX: 6, x: dx * .75 * dir },
            { scale: .92, rotationY: 8 * dir, rotationX: -2, x: dx * dir, duration: dur, ease: 'sine.inOut' }, 0)
            .fromTo(m, { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.2, ease: 'power1.out' }, .1);
        }
        rise(tl, el.querySelector('.pj-num'), 1);
        reveal(tl, el, 1.2);
        rise(tl, [el.querySelector('.pj-desc'), el.querySelector('.pj-stack'), el.querySelector('.pj-open')], 1.8, .15);
        sub(tl, el, 3.6, dur - 4.9);
      } });
  });

  /* montage of everything else; video-only projects show a frame of their clip, loaded just before the montage */
  // the wall always has at least 36 tiles (a few projects repeat), so it fills the screen
  const wallItems = rest.length ? Array.from({ length: Math.max(36, rest.length) }, (_, k) => rest[k % rest.length]) : [];
  // images and clip frames load only shortly before the montage (see sync); repeat tiles on phones skip the clip
  // and keep the styled title card, so a phone fetches each clip once at most
  const tile = (p, n) => {
    const still = p.poster ? `<img data-src="${esc(p.poster)}" alt="">`
      : p.video && !(mobile && n >= rest.length) ? `<video muted playsinline preload="none" tabindex="-1" aria-hidden="true" data-src="${esc(p.video)}#t=0.5"></video>` : '';
    return `<figure${p.poster ? '' : ' class="ph"'}>${still}<figcaption>${esc(p.title)}</figcaption></figure>`;
  };
  const cats = [...new Set(rest.map(p => p.catLabel))].map(c => { const list = rest.filter(p => p.catLabel === c); return `${list.length} ${esc(catName(list[0], list.length))}`; });
  if (rest.length) {
  const wallEl = scene({ dur: 11, html: `
    <div class="wall">${wallItems.map(tile).join('')}</div>
    <div class="montage-title"><div><h3 class="huge">${lines([`And ${rest.length} <em>more.</em>`])}</h3>
    <p class="eyebrow" style="margin-top:20px">${cats.join(' · ')}</p>
    <p class="eyebrow montage-note">Every one of them rolls in the credits</p></div></div>`,
    build: (el, tl, dur) => {
      const w = el.querySelector('.wall');
      if (!reduce) {
        tl.fromTo(w, { yPercent: 6, xPercent: -3, scale: 1.15 }, { yPercent: -10, xPercent: 3, scale: 1, duration: dur, ease: 'none' }, 0);
        // tiles light up one after another
        const figs = [...w.children].sort(() => rnd() - .5).slice(0, 14);
        figs.forEach((f, k) => {
          const m = f.querySelector('img, video'); if (!m) return;
          tl.fromTo(m, { opacity: .55 }, { opacity: 1, duration: .25, immediateRender: false }, 1 + k * .55)
            .fromTo(m, { opacity: 1 }, { opacity: .55, duration: .35, immediateRender: false }, 1.5 + k * .55);
        });
      }
      reveal(tl, el, 1.5);
      rise(tl, el.querySelectorAll('.montage-title .eyebrow'), 2.3, .5);
    } });
  scenes.at(-1).stills = [...wallEl.querySelectorAll('.wall [data-src]')];
  }

  /* ---------- act II: career ---------- */
  // each role shows as many responsibilities as fit the frame; the credits list every one of them
  if (ctx.experience.length || ctx.education.length) actCard('II', 'The <em>path</em>', 'The path');
  ctx.experience.forEach((e, i) => {
    const budget = mobile ? 420 : 900, maxPts = mobile ? 3 : 5;
    let pts = []; let chars = 0;
    for (const p of e.points) {
      if (pts.length >= maxPts || (pts.length && chars + p.length > budget)) break;
      pts.push(p); chars += p.length;
    }
    const roleHtml = list => {
      const more = e.points.length - list.length;
      return `
      <div class="role-idx" aria-hidden="true">${pad(i + 1)}</div>
      <div class="role">
        <div><div class="role-when">${esc(e.when)}</div><h3>${lines([esc(e.title)])}</h3><div class="at">${esc(e.company)}</div></div>
        <div class="role-pts">${list.length ? `<ul>${list.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        ${more ? `<p class="role-more mono">+ ${more} more ${more === 1 ? 'responsibility' : 'responsibilities'} in the credits</p>` : ''}</div>
      </div>`;
    };
    // drop points until the role fits this screen (short landscape phones, small phones, tall titles)
    pts = probe('', el => {
      const list = [...pts];
      const fits = () => { el.innerHTML = roleHtml(list); const r = el.querySelector('.role'); return r.scrollHeight <= r.clientHeight + 1; };
      while (list.length > 1 && !fits()) list.pop();
      return list;
    });
    chars = pts.reduce((n, p) => n + p.length, 0);
    const more = e.points.length - pts.length;
    const dur = 4.6 + pts.length * .8 + chars / 50; // about 50 characters a second on top of the reveal
    scene({ chapter: `The path · ${e.companyShort || e.company}`, minor: true, dur, html: roleHtml(pts),
      build: (el, tl) => {
        rise(tl, el.querySelector('.role-when'), .5); reveal(tl, el, .6); rise(tl, el.querySelector('.at'), 1);
        rise(tl, el.querySelectorAll('li'), 1.4, .45);
        if (more) rise(tl, el.querySelector('.role-more'), 1.6 + pts.length * .45);
        if (!reduce) {
          tl.fromTo(el.querySelector('.role-idx'), { y: 60 }, { y: -60, duration: dur, ease: 'none' }, 0)
            .fromTo(el.querySelector('.role'), { scale: 1 }, { scale: 1.03, duration: dur, ease: 'none' }, 0); // slow push-in
        }
      } });
  });
  // education in full: years, degree, school and the grades / school list behind each
  if (ctx.education.length) scene({ chapter: 'The path · Education', minor: true, dur: 10, html: `
    <div class="center"><div class="edu-wrap">
      <div class="eyebrow">Education</div>
      <div class="edu-film">${ctx.education.map(e => `<div><span class="mono">${esc(e.year)}</span><h4>${esc(e.degree)}</h4><p>${esc(e.institution)}</p>${e.description ? `<p class="edu-d">${esc(String(e.description).trim())}</p>` : ''}</div>`).join('')}</div>
    </div></div>`,
    build: (el, tl) => {
      rise(tl, el.querySelector('.eyebrow'), .4); rise(tl, el.querySelectorAll('.edu-film > div'), .8, .3);
      fitBlock(el.querySelector('.center'), el.querySelector('.edu-wrap'));
    } });

  /* ---------- act III: skills ---------- */
  if (ctx.skills.length) {
    actCard('III', 'The <em>toolbox</em>', 'The toolbox');
    // every skill with its level: size and brightness follow the level, the number sits beside the name.
    // The words flow and wrap (no free placement, so nothing overlaps), and the whole cloud scales to fit.
    const sk = [...ctx.skills].sort((a, b) => b.level - a.level);
    const order = sk.map((_, k) => k).sort(() => rnd() - .5);
    const word = s => {
      const m = String(s.name).match(/^(.*?)\s*(\(.*\))$/);
      const name = m ? `${esc(m[1])} <small>${esc(m[2])}</small>` : esc(s.name);
      const lv = Math.max(0, Math.min(100, Number(s.level) || 0));
      const f = (.75 + Math.pow(lv / 100, 3) * 1.9).toFixed(2);
      return `<span style="--f:${f};color:rgba(255,255,255,${(.5 + lv / 200).toFixed(2)})">${name}<sup>${esc(s.level)}</sup></span>`;
    };
    scene({ dur: 12, html: `<div class="cloud"><div class="cloud-in">${order.map(k => word(sk[k])).join('')}</div></div>
      <p class="sub">${sk.length} tools, from ${esc(sk[0].name)} at ${esc(sk[0].level)} down to ${esc(sk.at(-1).name)} at ${esc(sk.at(-1).level)}.</p>`,
      build: (el, tl, dur) => {
        const box = el.querySelector('.cloud'), inner = el.querySelector('.cloud-in');
        const fit = () => {
          let k = Math.min(innerWidth * (mobile ? .06 : .032), innerHeight * .06, 44);
          inner.style.fontSize = k + 'px';
          while (k > 9 && inner.offsetHeight > box.clientHeight) { k *= .93; inner.style.fontSize = k + 'px'; }
        };
        fit(); relayouts.push(fit);
        const spans = [...el.querySelectorAll('.cloud-in > span')];
        if (reduce) tl.fromTo(spans, { autoAlpha: 0 }, { autoAlpha: 1, duration: 1, ease: 'power1.out', stagger: { each: .05, from: 'random' } }, .3);
        else {
          // the blur is desktop only: 33 blurred words at once are too heavy for a phone
          const from = mobile ? { autoAlpha: 0, scale: 1.8 } : { autoAlpha: 0, scale: 2.4, filter: 'blur(14px)' };
          const to = mobile ? { autoAlpha: 1, scale: 1 } : { autoAlpha: 1, scale: 1, filter: 'blur(0px)' };
          tl.fromTo(spans, from, { ...to, duration: 1.4, ease: 'expo.out', stagger: { each: .09, from: 'random' } }, .3);
          tl.fromTo(inner, { scale: 1.04 }, { scale: .96, duration: dur, ease: 'none' }, 0);
        }
        sub(tl, el, 5.5, 5);
      } });
  }

  /* ---------- act IV: the people (the score dips under every quote) ---------- */
  if (ctx.testimonials.length) actCard('IV', 'The <em>people</em>', 'The people');
  // Every recommendation is shown in full. A short one is a single big quote; a long one is split at sentence
  // ends into pages that each fit the screen, and the scene runs as long as it takes to read them (QUOTE_CPS).
  const QUOTE_CPS = 19;
  ctx.testimonials.forEach(t => {
    const full = clean(t.text);
    const ph = isPlaceholder(t.image); // no real photo: a gradient backdrop and an initials avatar instead
    const img = asset(t.image);
    const who = `<div class="who">${ph ? `<span class="avatar" aria-hidden="true">${esc(initials(t.name))}</span>` : `<img src="${esc(img)}" alt="">`}<span><strong>${esc(t.name)}</strong><small>${esc(t.title)}</small></span></div>`;
    const shell = (body, n, long = n > 1) => `<div class="quote${long ? ' long' : ''}"><div class="quote-in"><blockquote>${body}</blockquote>${who}${n > 1 ? `<div class="q-dots" aria-hidden="true">${'<i></i>'.repeat(n)}</div>` : ''}</div></div>`;
    // `long`: measured at the smaller type, so it must be shown at that size too (even as a single page)
    const { pages, long } = probe(shell('<p class="qp"></p>', 1), el => {
      const q = el.querySelector('.quote'), p = el.querySelector('.qp');
      const fits = txt => { p.textContent = txt; return q.scrollHeight <= q.clientHeight + 1; };
      if (full.length <= (mobile ? 240 : 340) && fits(full)) return { pages: [full], long: false };
      q.classList.add('long'); // smaller type, page dots
      el.querySelector('.quote-in').insertAdjacentHTML('beforeend', '<div class="q-dots"><i></i></div>');
      const max = mobile ? 260 : 440;
      const ok = txt => txt.length <= max && fits(txt);
      const words = s => { // a sentence too long for one page is cut between words
        const out = []; let c = '';
        for (const w of s.split(' ')) { const nx = c ? `${c} ${w}` : w; if (!c || ok(nx)) c = nx; else { out.push(c); c = w; } }
        if (c) out.push(c); return out;
      };
      const out = []; let cur = '';
      for (const u of sentences(full).flatMap(x => (ok(x) ? [x] : words(x)))) {
        const nx = cur ? `${cur} ${u}` : u;
        if (!cur || ok(nx)) cur = nx; else { out.push(cur); cur = u; }
      }
      if (cur) out.push(cur);
      return { pages: out, long: true };
    });
    const T0 = .4, pd = pages.map(x => Math.max(4, x.length / QUOTE_CPS + 1.2));
    const starts = pd.map((_, k) => T0 + pd.slice(0, k).reduce((a, b) => a + b, 0));
    const dur = Math.max(6, starts.at(-1) + pd.at(-1) + .9);
    scene({ chapter: `The people · ${clean(t.name) || 'A recommendation'}`, minor: true, dur, bg: ph ? '' : img, glow: ph, duck: true,
      html: shell(pages.map(x => `<p class="qp">${esc(x)}</p>`).join(''), pages.length, long),
      build: (el, tl) => {
        const q = el.querySelector('blockquote'), ps = el.querySelectorAll('.qp'), dots = el.querySelectorAll('.q-dots i');
        if (reduce) tl.fromTo(q, { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.2, ease: 'power1.out' }, T0);
        else if (mobile) tl.fromTo(q, { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 1.4, ease: 'power3.out' }, T0);
        else tl.fromTo(q, { autoAlpha: 0, y: 30, filter: 'blur(8px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 1.6, ease: 'power3.out' }, T0);
        rise(tl, el.querySelector('.who'), 1.4);
        if (dots.length) rise(tl, el.querySelector('.q-dots'), 1.6);
        ps.forEach((pg, k) => {
          if (dots[k]) tl.fromTo(dots[k], { opacity: .3 }, { opacity: 1, duration: .3 }, k ? starts[k] : T0);
          if (!k) return;
          const y = reduce ? 0 : 14;
          tl.to(ps[k - 1], { autoAlpha: 0, y: -y, duration: .45, ease: 'power1.in' }, starts[k] - .4)
            .fromTo(pg, { autoAlpha: 0, y }, { autoAlpha: 1, y: 0, duration: .7, ease: 'power2.out' }, starts[k] + .05);
          if (dots[k - 1]) tl.to(dots[k - 1], { opacity: .3, duration: .3 }, starts[k]);
        });
      } });
  });

  /* ---------- credits: everything, including every responsibility of every role ---------- */
  {
    // project titles open their case study; the projects without a scene of their own carry their description here
    const proj = p => `<p class="c-proj"><button type="button" class="c-open" tabindex="-1" data-slug="${esc(p.slug)}">${esc(p.title)}</button><small>${esc(catName(p))}${p.date ? ', ' + esc(p.date) : ''}</small>${!p.featured && p.desc ? `<span class="c-desc">${esc(clean(p.desc))}</span>` : ''}</p>`;
    // contact lines from the profile (not the raw résumé lines, which also carry birth date and nationality)
    const hasWaLink = ctx.links.some(l => /wa\.me|whatsapp/i.test(l.href));
    const findMe = [ctx.email, ctx.phoneDisplay, ctx.whatsapp && !hasWaLink ? 'WhatsApp ' + ctx.phoneDisplay : '', ctx.office].filter(Boolean);
    const html = `<div class="credits">
      <p class="c-title">${esc(pf.name)}</p>
      <p>Written, designed, built and shipped by <strong>${esc(pf.name)}</strong>${pf.alias ? ` <small>a.k.a. ${esc(pf.alias)}</small>` : ''}</p>
      <h4>Projects</h4><p class="c-hint mono">Tap a title to open its case study</p>${ctx.projects.map(proj).join('')}
      <h4>Roles</h4>${ctx.experience.map(e => `<div class="c-role"><p>${esc(e.title)}<small>${esc(e.company)}${e.when ? ', ' + esc(e.when) : ''}</small></p>
        ${e.points.length ? `<ul>${e.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</div>`).join('')}
      <h4>Education</h4>${ctx.education.map(e => `<div class="c-edu"><p>${esc(e.degree)}<small>${esc(e.institution)}${e.year ? ', ' + esc(e.year) : ''}</small></p>${e.description ? `<span class="c-desc">${esc(String(e.description).trim())}</span>` : ''}</div>`).join('')}
      <h4>With thanks to</h4>${ctx.testimonials.map(t => `<p>${esc(t.name)}<small>${esc(t.title)}</small></p>`).join('')}
      <h4>Tools</h4><p class="c-tools">${[...ctx.skills].sort((a, b) => b.level - a.level).map(s => `<span>${esc(s.name)} <b>${esc(s.level)}</b></span>`).join(' · ')}</p>
      <h4>Find me</h4><p class="c-find">${findMe.map(esc).join(' · ')}</p><p class="c-find">${ctx.links.map(l => esc(LINK_NAMES[String(l.name).toLowerCase()] || l.name)).join(' · ')} ${ctx.cv ? ` · Full CV at ${esc(String(ctx.cv).replace(/^https?:\/\//, ''))}` : ''}</p>
      <h4>Music</h4><p>Fearless pt.II<small>Lost Sky, feat. Chris Linton</small></p><p class="c-find">Music provided by NoCopyrightSounds · <a href="https://ncs.io/fearless2" target="_blank" rel="noopener">ncs.io/fearless2</a></p>
      <h4>Made with</h4><p>GSAP · plain HTML, CSS and JavaScript</p>
      <p style="margin-top:80px" class="serif"><em>Filmed in ${esc(pf.city || pf.location || 'one take')}</em></p></div>`;
    // The roll is timed block by block: names pass at the base pace (a screen every 10 s), and blocks with
    // running text (responsibilities, descriptions) slow it down to CREDITS_CPS so they can be read.
    const CREDITS_CPS = 36;
    const reading = c => [...c.querySelectorAll('li, .c-desc')].reduce((n, x) => n + x.textContent.length, 0) + (c.matches('.c-desc') ? c.textContent.length : 0);
    const bounds = roll => { const kids = [...roll.children], H = roll.offsetHeight; return [0, ...kids.slice(1).map(k => k.offsetTop), H]; };
    const times = probe(html, el => {
      const roll = el.querySelector('.credits'), v0 = innerHeight / 10, b = bounds(roll);
      const segs = [...roll.children].map((c, j) => Math.max((b[j + 1] - b[j]) / v0, reading(c) / CREDITS_CPS));
      return [innerHeight * .5 / v0, ...segs, innerHeight * .5 / v0];
    });
    const T = times.reduce((a, b) => a + b, 0);
    const dur = Math.max(46, Math.ceil(T + .8));
    const el = scene({ chapter: 'Credits', dur, html });
    const roll = el.querySelector('.credits');
    const s = scenes.at(-1);
    // knots: time (s) -> roll distance (px); a resize re-measures the distances and keeps the timing
    const kt = [0]; times.forEach(x => kt.push(kt.at(-1) + x));
    let kd = [];
    const measure = () => { const vh = innerHeight, b = bounds(roll); kd = [0, ...b.map(x => x + vh * .5), b.at(-1) + vh]; };
    const p = { v: 0 };
    const place = () => {
      const tt = p.v * T; let k = 0;
      while (k < kt.length - 2 && tt >= kt[k + 1]) k++;
      const f = kt[k + 1] > kt[k] ? Math.min(1, (tt - kt[k]) / (kt[k + 1] - kt[k])) : 1;
      gsap.set(roll, { y: -(kd[k] + f * (kd[k + 1] - kd[k])) });
    };
    measure();
    master.fromTo(p, { v: 0 }, { v: 1, duration: T, ease: 'none', onUpdate: place }, s.start + .3);
    relayouts.push(() => { measure(); place(); });
  }

  /* ---------- end card ---------- */
  {
    const phone = ctx.phoneDisplay, digits = pf.phoneDigits;
    const links = ctx.links.map(l => ({ ...l, name: LINK_NAMES[String(l.name).toLowerCase()] || l.name }));
    const hasWa = links.some(l => /wa\.me|whatsapp/i.test(l.href)) || !ctx.whatsapp;
    scene({ chapter: 'The end', dur: 4, hold: true, html: `
      <div class="end"><div>
        <div class="eyebrow">Fin. Or the start of something.</div>
        <h2 class="huge" style="margin-top:20px">${lines(["Let's build", '<em>something.</em>'])}</h2>
        <div class="contact">
          ${ctx.email ? `<a href="mailto:${esc(ctx.email)}">${esc(ctx.email)}</a>` : ''}
          ${phone ? `<a href="tel:+${esc(digits)}">${esc(phone)}</a>${hasWa ? '' : `<a href="${esc(ctx.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>`}` : ''}
          ${ctx.office ? `<span>${esc(ctx.office)}</span>` : ''}
          ${links.map(l => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')}
        </div>
        <div class="row">
          ${ctx.email ? `<a class="btn primary" href="mailto:${esc(ctx.email)}"><span>Email me</span><span aria-hidden="true">→</span></a>` : ''}
          ${ctx.cv ? `<a class="btn" href="${esc(ctx.cv)}" target="_blank" rel="noopener"><span>Full CV</span></a>` : ''}
          <button type="button" class="btn" id="replay"><span>↺ Watch again</span></button>
          <a class="btn" href="../"><span>Explore another way</span></a>
        </div>
      </div></div>`,
      build: (el, tl) => {
        rise(tl, el.querySelector('.eyebrow'), .3); reveal(tl, el, .5, { stagger: .3 }); rise(tl, [el.querySelector('.contact'), el.querySelector('.row')], 1.4, .2);
        fitBlock(el.querySelector('.end'), el.querySelector('.end > div'));
      } });
  }
  master.fromTo('.bar', { scaleY: 0 }, { scaleY: 1, duration: 2.2, ease: 'expo.inOut' }, 0);

  total = master.duration();
  $('#marks').innerHTML = chapters.map(c => `<span${c.minor ? ' class="minor"' : ''} style="left:${(c.t / total) * 100}%" title="${esc(c.name)}"></span>`).join('');
}

/* ---------- playback: videos, score, controls ---------- */
const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const music = new Audio(asset('assets/audio/background.mp3'));
music.loop = true; music.volume = 0;
music.preload = savedSound() ? 'auto' : 'none'; // don't download the score for a visitor who turned sound off
const VOL = .55, DUCKED = .2;
let soundOn = false, playing = false, swallowTap = false, ducked = false, gestureOff = null;
const vol = () => (ducked ? DUCKED : VOL);
const fadeMusic = (v, d, done) => gsap.to(music, { volume: v, duration: d, ease: 'sine.inOut', overwrite: true, onComplete: done });
const wantMusic = () => soundOn && playing && !document.hidden;
// a hidden tab stops the ticker, so a fade would never finish there: cut the score at once
const cutMusic = () => { gsap.killTweensOf(music); music.volume = 0; music.pause(); };
// the score follows the site-wide sound setting; if the browser blocks it until a tap, a small hint says so
const hint = $('#soundHint');
function startMusic() {
  music.play().then(() => {
    hint.classList.remove('on');
    if (wantMusic()) fadeMusic(vol(), 1.5); // paused or muted while play() was pending: stay silent
    else if (document.hidden) cutMusic(); // hidden while play() was pending: no ticker to finish a fade
    else fadeMusic(0, .3, () => { if (!wantMusic()) music.pause(); });
  }).catch(err => {
    // only a browser autoplay block waits for a tap; an interrupted play() (AbortError) or a missing or
    // broken file must not leave a "tap for sound" hint that no tap can ever satisfy
    if (err?.name !== 'NotAllowedError') return;
    if (gestureOff) return; // already waiting for a tap
    hint.classList.add('on');
    gestureOff = onFirstGesture(() => {
      gestureOff = null;
      swallowTap = true; setTimeout(() => { swallowTap = false; }, 400);
      if (wantMusic()) startMusic(); else hint.classList.remove('on');
    });
  });
}
function setSound(on, persist = true) {
  soundOn = on;
  if (persist) saveSound(on);
  if (on) music.preload = 'auto';
  else { hint.classList.remove('on'); gestureOff?.(); gestureOff = null; }
  $('#bSound').textContent = on ? 'Sound on' : 'Sound off';
  // the label states the sound as it is now; the title says what a press does
  $('#bSound').title = on ? 'Turn sound off (M)' : 'Turn sound on (M)';
  if (on && playing) startMusic();
  else fadeMusic(0, .6, () => { if (!soundOn) music.pause(); });
}
const bPlay = $('#bPlay');
const setBtn = state => {
  const [icon, label] = { playing: ['❚❚', 'Pause'], paused: ['▶', 'Play'], ended: ['↺', 'Watch again'] }[state];
  bPlay.textContent = icon; bPlay.setAttribute('aria-label', label);
};
function play() {
  if (!booted) return;
  if (master.progress() >= 1) master.restart();
  playing = true; master.play(); setBtn('playing');
  if (soundOn) startMusic();
  wake();
}
function pause(now = false) {
  playing = false; master.pause(); setBtn(master.progress() >= 1 ? 'ended' : 'paused');
  scenes.forEach(s => s.v?.pause());
  if (now) cutMusic();
  else fadeMusic(0, .4, () => { if (!playing) music.pause(); });
  wake(true);
}
function finish() { // the last frame: stop on the end card, offer a replay
  playing = false; master.pause(); setBtn('ended');
  scenes.forEach(s => s.v?.pause());
  fadeMusic(0, 2, () => { if (!playing) music.pause(); });
  wake(true);
}
const toggle = () => (playing ? pause() : play());
const seek = t => {
  t = Math.max(0, Math.min(total, t));
  master.seek(t, true);
  scenes.forEach(s => { s.synced = false; });
  sync(true);
  lastSec = -1; // a jump within the same second can still cross a chapter mark
  if (t >= total) finish(); // seeking to the end suppresses onComplete
  else if (!playing) setBtn('paused');
};
const chapterAt = t => { let k = 0; chapters.forEach((c, i) => { if (t >= c.t - .01) k = i; }); return k; };

// keep each scene's clip in step with the playhead (also while paused, so a scrub shows the right frame),
// and load clips and montage stills shortly before they are needed
function sync(force) {
  const t = master.time();
  for (const s of scenes) {
    const near = t > s.start - 14 && t < s.start + s.dur;
    // well past (or well before) a scene, its clips are unloaded again: a phone shouldn't hold a dozen decoders
    const far = t < s.start - 20 || t > s.start + s.dur + 6;
    if (s.stills && s.stillsOn && far) {
      s.stillsOn = false;
      s.stills.forEach(m => { if (m.tagName === 'VIDEO') { m.removeAttribute('src'); m.load(); } });
    }
    if (s.stills && !s.stillsOn && near) {
      s.stillsOn = true;
      s.stills.forEach(m => { if (m.tagName === 'VIDEO') m.preload = 'metadata'; m.src = m.dataset.src; });
    }
    const v = s.v;
    if (!v) continue;
    if (far) { if (v.getAttribute('src')) { v.pause(); v.removeAttribute('src'); v.load(); s.synced = false; } continue; }
    if (!v.getAttribute('src') && near) { v.preload = 'auto'; v.src = v.dataset.src; }
    const on = t >= s.start && t < s.start + s.dur;
    if (!on) { if (!v.paused) v.pause(); s.synced = false; continue; }
    if (v.readyState >= 1) {
      let want = 6 + (t - s.start);
      if (v.duration && isFinite(v.duration)) want = want % Math.max(1, v.duration - .25); // short clips loop
      // correct on a jump, on the first frame we can, and when playback drifts (e.g. after buffering)
      if (force || !s.synced || Math.abs(v.currentTime - want) > 2) { if (Math.abs(v.currentTime - want) > .3) v.currentTime = want; s.synced = true; }
    }
    // a refused play() (e.g. a phone's power saver) is retried every 2 s, not on every frame
    if (playing) { if (v.paused && performance.now() - (s.vTry || 0) > 2000) { s.vTry = performance.now(); v.play().then(() => { s.vTry = 0; }, () => {}); } }
    else if (!v.paused) v.pause();
  }
}
const track = $('#track'), prog = $('#prog'), timeEl = $('#time'), chapterEl = $('#chapter');
let lastSec = -1, lastT = -1;
gsap.ticker.add(() => {
  if (!total) return;
  sync(false);
  const t = master.time();
  if (t === lastT && lastSec !== -1) return; // paused: nothing moved (a rebuild or seek resets lastSec)
  lastT = t;
  prog.style.transform = `scaleX(${t / total})`;
  const sec = Math.floor(t);
  if (sec !== lastSec) {
    lastSec = sec;
    timeEl.textContent = `${fmt(t)} / ${fmt(total)}`;
    track.setAttribute('aria-valuenow', Math.round((t / total) * 100));
    track.setAttribute('aria-valuetext', `${fmt(t)} of ${fmt(total)}, ${chapters[chapterAt(t)]?.name || ''}`);
    chapterEl.textContent = chapters[chapterAt(t)]?.name || '';
  }
  // duck the score under the testimonials, and bring it back after
  const d = scenes.some(s => s.duck && t >= s.start + .4 && t < s.start + s.dur - .4);
  if (d !== ducked) { ducked = d; if (wantMusic() && !music.paused) fadeMusic(vol(), 1.4); }
});
master.eventCallback('onComplete', finish);

bPlay.addEventListener('click', toggle);
const prevStop = () => { const t = master.time(), k = chapterAt(t); if (!chapters.length) return; seek(t - chapters[k].t > 2 || k === 0 ? chapters[k].t : chapters[k - 1].t); };
const nextStop = () => { const k = chapterAt(master.time()); if (chapters[k + 1]) seek(chapters[k + 1].t); };
$('#bPrev').addEventListener('click', prevStop);
$('#bNext').addEventListener('click', nextStop);
$('#bSound').addEventListener('click', () => setSound(!soundOn));
const bFull = $('#bFull');
if (!document.fullscreenEnabled) bFull.hidden = true;
const toggleFull = () => { if (!document.fullscreenEnabled) return; document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : document.documentElement.requestFullscreen?.().catch(() => {}); };
bFull.addEventListener('click', toggleFull);
document.addEventListener('fullscreenchange', () => bFull.setAttribute('aria-label', document.fullscreenElement ? 'Exit full screen' : 'Full screen'));
const at = e => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total; };
let drag = false;
track.addEventListener('pointerdown', e => { if (e.button > 0) return; drag = true; track.setPointerCapture(e.pointerId); seek(at(e)); });
track.addEventListener('pointermove', e => { if (drag) seek(at(e)); });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => track.addEventListener(n, () => { drag = false; }));
addEventListener('keydown', e => {
  if (!booted || cs.isOpen || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
  const k = e.key.toLowerCase();
  // Space and Enter on a focused button or link belong to that control
  if ((k === ' ' || k === 'enter') && e.target.closest?.('button, a[href]')) return;
  if (k === ' ' || k === 'k') { e.preventDefault(); if (!e.repeat) toggle(); }
  else if (k === 'arrowright' || (k === 'arrowup' && e.target === track)) { e.preventDefault(); seek(master.time() + 5); }
  else if (k === 'arrowleft' || (k === 'arrowdown' && e.target === track)) { e.preventDefault(); seek(master.time() - 5); }
  else if (k === 'home' && e.target === track) { e.preventDefault(); seek(0); }
  else if (k === 'end' && e.target === track) { e.preventDefault(); seek(total); }
  else if (k === 'n') nextStop();
  else if (k === 'p') prevStop();
  else if (k === 'm' && !e.repeat) setSound(!soundOn);
  else if (k === 'f' && !e.repeat) toggleFull();
  else return;
  wake();
});
stage.addEventListener('click', e => {
  const b = e.target.closest('.pj-open, .c-open');
  if (b) { cs.open(b.dataset.slug, b.matches('.pj-open') ? ctx.featured : ctx.projects); return; } // case:open pauses and remembers to resume
  if (e.target.closest('#replay')) { master.restart(); play(); return; }
  if (e.target.closest('a, button') || swallowTap) return; // the tap that unlocked sound shouldn't pause the film
  if (matchMedia('(pointer: fine)').matches) toggle(); else wake();
});
let resumeAfterCase = false, resumeAfterHide = false;
addEventListener('case:open', () => { resumeAfterCase = resumeAfterCase || playing || resumeAfterHide; resumeAfterHide = false; if (playing) pause(); });
addEventListener('case:close', () => { if (resumeAfterCase) { if (document.hidden) resumeAfterHide = true; else play(); } resumeAfterCase = false; });
// a hidden tab pauses the film (and the score with it) and picks up again when the viewer comes back
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (playing) { resumeAfterHide = true; pause(true); } else if (!music.paused) cutMusic(); } // e.g. the end fade
  else if (resumeAfterHide) { resumeAfterHide = false; if (!cs.isOpen) play(); }
});

// the control bar only shows while the viewer moves, when paused, or while focus is inside it
const ui = $('#ui');
let idle;
// keyboard focus inside the bar keeps it up; focus left on a button by a click or tap does not
const kbFocus = () => {
  const a = document.activeElement;
  if (!a || !ui.contains(a)) return false;
  try { return a.matches(':focus-visible'); } catch { return true; }
};
function wake(stay) {
  ui.classList.add('show'); clearTimeout(idle);
  if (!stay) idle = setTimeout(() => { if (playing && !kbFocus()) ui.classList.remove('show'); }, 2600);
}
addEventListener('pointermove', e => { if (e.pointerType !== 'touch') wake(); });
addEventListener('touchstart', () => wake(), { passive: true });
ui.addEventListener('focusin', () => wake(kbFocus()));
ui.addEventListener('focusout', () => wake());

/* ---------- layout changes: re-measure small changes; rebuild on the phone breakpoint or a big resize (rotation) ---------- */
function rebuild() {
  if (!booted) return;
  const t = master.time(), k = chapterAt(t), off = t - (chapters[k]?.t || 0), name = chapters[k]?.name, ended = master.progress() >= 1;
  scenes.forEach(s => {
    [s.v, ...(s.stills || [])].forEach(m => { if (m?.tagName === 'VIDEO') { m.pause(); m.removeAttribute('src'); m.load(); } });
  });
  gsap.set(['#leak', '#flash'], { autoAlpha: 0 });
  buildFilm();
  // land in the same chapter, the same distance into it (chapter times move when scene lengths change).
  // Chapters come from the data only, so the same index is the same chapter; names can repeat (two roles at one company)
  const k2 = Math.max(0, chapters[k]?.name === name ? k : chapters.findIndex(c => c.name === name));
  const from = chapters[k2]?.t || 0, to = chapters[k2 + 1]?.t ?? total;
  master.seek(ended ? total : Math.max(0, Math.min(from + off, to - .05, total)), true);
  lastSec = -1;
  scenes.forEach(s => { s.synced = false; });
  sync(true);
}
mq.addEventListener('change', () => { mobile = mq.matches; rebuild(); });
let rz;
const onResize = () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    if (!booted) return;
    const big = Math.abs(innerWidth - builtW) / builtW > .15 || Math.abs(innerHeight - builtH) / builtH > .2;
    if (big) rebuild(); else relayout();
  }, 250);
};
addEventListener('resize', onResize);
addEventListener('orientationchange', onResize);

/* ---------- boot: preload the first posters (never longer than 6s), then roll (sound follows the homepage setting) ---------- */
const first = [...new Set([...ctx.featured.map(p => p.poster), ...ctx.testimonials.slice(0, 3).filter(t => !isPlaceholder(t.image)).map(t => asset(t.image))])].filter(Boolean);
let done = 0;
const loadImg = src => new Promise(r => { const i = new Image(); i.onload = i.onerror = () => { done++; $('#bootBar').style.transform = `scaleX(${done / first.length})`; r(); }; i.src = src; });
await Promise.race([Promise.all(first.map(loadImg)), new Promise(r => setTimeout(r, 6000))]);
const faces = ['400 1em Geist', '700 1em Geist', '800 1em Geist', '1em "Instrument Serif"', 'italic 1em "Instrument Serif"', '500 1em "Geist Mono"'];
await Promise.race([Promise.all(faces.map(f => document.fonts.load(f).catch(() => {}))).then(() => document.fonts.ready), new Promise(r => setTimeout(r, 1500))]);
// built once the web fonts are in, so every measured layout (role points, quote pages, credits) is final
mobile = mq.matches;
buildFilm();
booted = true;
// fonts that arrive after the 1.5 s wait change every measured layout: rebuild once they are in (keeps the position)
if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => rebuild());
gsap.to('#boot', { autoAlpha: 0, duration: 1.2, delay: .4, ease: 'power2.inOut', onComplete: () => $('#boot').remove() });
setSound(savedSound(), false); // play() below starts the score
if (cs.isOpen) { resumeAfterCase = true; setBtn('paused'); } else if (document.hidden) { resumeAfterHide = true; setBtn('paused'); } else play();
