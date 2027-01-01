// The case-study view: a full-screen page that slides over the current mode when a project is opened.
// Video or image on top, then the story, facts, highlights and links; Luna-style versions get tabs.
// Each project has its own address (#/p/<slug>), so links can be shared and the back button closes it.
import { esc } from './data.js';
import { createPlayer } from './player.js';

export function initCase(ctx) {
  const root = document.createElement('div');
  root.className = 'cs';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'csTitle');
  root.innerHTML = `
    <div class="cs-panel">
      <header class="cs-top">
        <button type="button" class="cs-btn" data-x="close" aria-label="Back to the portfolio"><span aria-hidden="true">←</span> Back</button>
        <span class="cs-count mono" id="csCount"></span>
        <span class="cs-nav">
          <button type="button" class="cs-btn round" data-x="prev" aria-label="Previous project">‹</button>
          <button type="button" class="cs-btn round" data-x="next" aria-label="Next project">›</button>
        </span>
      </header>
      <div class="cs-scroll" data-lenis-prevent>
        <div class="cs-media" id="csMedia"></div>
        <article class="cs-body" id="csBody"></article>
        <button type="button" class="cs-next" data-x="next" id="csNext"></button>
      </div>
    </div>`;
  document.body.append(root);
  const $ = s => root.querySelector(s);
  const scroller = $('.cs-scroll');
  let list = ctx.projects, idx = 0, player = null, lastFocus = null, isOpen = false, tween = null, inerted = [];
  // Events raised by the first route() (a deep link #/p/<slug>) happen inside initCase, before the mode has
  // attached its listeners, so they are queued and sent on the next task; isOpen is correct immediately.
  let queue = [];
  const fire = (name, detail) => { const ev = () => window.dispatchEvent(new CustomEvent(name, { detail })); if (queue) queue.push(ev); else ev(); };
  const gs = window.gsap && !matchMedia('(prefers-reduced-motion: reduce)').matches ? window.gsap : null;

  function media(src) {
    player?.destroy(); player = null;
    const box = $('#csMedia'); box.innerHTML = '';
    if (src.video) {
      player = createPlayer({ src: src.video, poster: src.poster || src.image, title: src.title, narrated: src.narrated });
      box.append(player.el);
    } else if (src.image) {
      box.innerHTML = `<img src="${esc(src.image)}" alt="${esc(src.title)}">`;
    }
  }

  const chips = a => a.map(s => `<span>${esc(s)}</span>`).join('');
  function facts(p, v) {
    const rows = [['Client', p.client], ['Date', v?.date || p.date], ['Platform', chips(v?.platform?.length ? v.platform : p.platform)], ['Stack', chips(v?.stack?.length ? v.stack : p.stack)]];
    return rows.filter(([, x]) => x).map(([k, x]) => `<div><dt>${k}</dt><dd class="${k === 'Platform' || k === 'Stack' ? 'chips' : ''}">${k === 'Client' || k === 'Date' ? esc(x) : x}</dd></div>`).join('');
  }

  function versionHtml(v) {
    let h = '';
    if (v.note) h += `<p class="cs-note mono">${esc(v.note)}</p>`;
    if (v.intro) h += `<p class="cs-intro">${esc(v.intro)}</p>`;
    if (v.journey.length) h += `<h3>${esc(v.journeyTitle)}</h3><ol class="cs-journey">${v.journey.map(j => `<li><span class="mono">${esc(j.when)}</span><h4>${esc(j.title)}</h4><p>${esc(j.text)}</p></li>`).join('')}</ol>`;
    if (v.how.length) h += `<h3>How it works</h3><div class="cs-cards">${v.how.map(x => `<section><h4>${esc(x.title)}</h4><p>${esc(x.text)}</p></section>`).join('')}</div>`;
    if (v.features.length) h += `<h3>Everything it can do</h3><div class="cs-cards">${v.features.map(f => `<section><h4>${esc(f.title)}</h4><ul>${f.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('')}</div>`;
    return h;
  }

  function render() {
    const p = list[idx];
    $('#csCount').textContent = `${idx + 1} / ${list.length}`;
    const v0 = p.versions[0];
    media(v0 ? { ...v0, title: p.title, poster: v0.image || p.poster } : { video: p.video, image: p.image, poster: p.poster, title: p.title });
    $('#csBody').innerHTML = `
      <span class="cs-cat mono">${esc(p.catLabel)}${p.featured ? ' · Featured' : ''}</span>
      <h2 id="csTitle" tabindex="-1">${esc(p.title)}</h2>
      ${p.desc ? `<p class="cs-lede">${esc(p.desc)}</p>` : ''}
      ${p.links.length ? `<div class="cs-links">${p.links.map((l, i) => `<a class="btn ${i ? '' : 'primary'}" href="${esc(l.url)}" target="_blank" rel="noopener"><span>${esc(l.text)}</span><span aria-hidden="true">↗</span></a>`).join('')}</div>` : ''}
      ${p.versions.length ? `<div class="cs-tabs" role="tablist" aria-label="Versions">${p.versions.map((v, i) => `<button type="button" role="tab" id="csTab${i}" aria-controls="csVersion" data-v="${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(v.label)}<small>${esc(v.date)}</small></button>`).join('')}</div>` : ''}
      <div class="cs-grid">
        <div class="cs-story">${p.html}</div>
        <aside><dl class="cs-facts" id="csFacts">${facts(p, v0)}</dl>
          ${p.highlights.length ? `<ul class="cs-high">${p.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}</aside>
      </div>
      <div id="csVersion"${v0 ? ' role="tabpanel" aria-labelledby="csTab0"' : ''}>${v0 ? versionHtml(v0) : ''}</div>`;
    root.querySelectorAll('.cs-tabs [data-v]').forEach(b => b.addEventListener('click', () => {
      const v = p.versions[+b.dataset.v];
      if (b.getAttribute('aria-selected') === 'true') return; // already showing: don't restart its video
      root.querySelectorAll('.cs-tabs [data-v]').forEach(x => { x.setAttribute('aria-selected', String(x === b)); x.tabIndex = x === b ? 0 : -1; });
      $('#csVersion').setAttribute('aria-labelledby', b.id);
      media({ ...v, title: p.title, poster: v.image || p.poster });
      $('#csFacts').innerHTML = facts(p, v);
      $('#csVersion').innerHTML = versionHtml(v);
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    const n = list[(idx + 1) % list.length];
    $('#csNext').hidden = list.length < 2;
    $('#csNext').innerHTML = `<span class="mono">Next project</span><strong>${esc(n.title)}</strong>${n.poster ? `<img src="${esc(n.poster)}" alt="" loading="lazy">` : ''}`;
    root.querySelectorAll('[data-x=prev],[data-x=next]').forEach(b => { b.disabled = list.length < 2; });
    scroller.scrollTop = 0;
    if (gs) gs.from('#csBody > *', { y: 30, opacity: 0, duration: .8, ease: 'expo.out', stagger: .05, delay: .15 });
  }

  function show(slug, fromList) {
    const all = fromList && fromList.some(p => p.slug === slug) ? fromList : ctx.projects;
    const i = all.findIndex(p => p.slug === slug);
    if (i < 0) return;
    list = all; idx = i;
    render();
    if (!isOpen) {
      tween?.kill(); tween = null; // reopened while the close animation still runs: its done() must not hide us
      isOpen = true;
      const a = document.activeElement; if (a && a !== document.body && !root.contains(a)) lastFocus = a;
      root.hidden = false; document.documentElement.classList.add('cs-open');
      // everything behind the dialog is unreachable (focus, clicks, screen readers) while it is open
      inerted = [...document.body.children].filter(el => el !== root && !el.inert);
      inerted.forEach(el => { el.inert = true; });
      fire('case:open', { slug });
      if (gs) tween = gs.fromTo('.cs-panel', { clipPath: 'inset(100% 0% 0% 0% round 28px)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: .9, ease: 'expo.inOut' });
      $('[data-x=close]').focus({ preventScroll: true });
    }
  }
  function hide() {
    if (!isOpen) return;
    isOpen = false;
    player?.pause();
    inerted.forEach(el => { el.inert = false; }); inerted = [];
    tween?.kill(); tween = null;
    const done = () => { if (isOpen) return; tween = null; root.hidden = true; player?.destroy(); player = null; document.documentElement.classList.remove('cs-open'); lastFocus?.focus?.({ preventScroll: true }); fire('case:close'); };
    if (gs) tween = gs.to('.cs-panel', { clipPath: 'inset(0% 0% 100% 0% round 28px)', duration: .7, ease: 'expo.inOut', onComplete: done }); else done();
  }
  const go = d => { if (list.length < 2) return; const n = list[(idx + d + list.length) % list.length]; history.replaceState(null, '', `#/p/${n.slug}`); idx = (idx + d + list.length) % list.length; render(); $('#csTitle')?.focus({ preventScroll: true }); }; // focus the new title so it is announced

  root.addEventListener('click', e => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'close') closeRoute();
    if (x === 'prev') go(-1);
    if (x === 'next') go(1);
  });
  // on document, not the dialog: clicking the text moves focus to <body>, and Esc/arrows must still work then
  document.addEventListener('keydown', e => {
    if (!isOpen || e.defaultPrevented) return;
    if (e.key === 'Escape') { e.preventDefault(); closeRoute(); return; }
    if (e.key === 'Tab') { // keep focus inside the dialog (checked first, so it also works from inside the player)
      const f = [...root.querySelectorAll('button, a[href], input, textarea, select, video[controls], [tabindex]')]
        .filter(el => el.tabIndex >= 0 && !el.disabled && !el.hidden && el.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { f.at(-1).focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { f[0].focus(); e.preventDefault(); }
    }
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('.vp, input, textarea')) return; // Alt+Left is the browser's Back
    const tab = e.target.closest?.('.cs-tabs [role=tab]');
    if (tab && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { // arrows move between version tabs, not projects
      const tabs = [...root.querySelectorAll('.cs-tabs [role=tab]')], n = tabs[(tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      n.click(); n.focus(); e.preventDefault(); return;
    }
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });

  // routing
  let pendingList = null, pushed = false;
  function closeRoute() { if (pushed) history.back(); else { history.replaceState(null, '', location.pathname + location.search); hide(); } }
  // location.hash is %-encoded (non-ASCII slugs), so compare decoded; a malformed %-escape must not throw
  const hashSlug = () => { const m = location.hash.match(/^#\/p\/(.+)$/); if (!m) return null; try { return decodeURIComponent(m[1]); } catch { return m[1]; } };
  function route() {
    const slug = hashSlug();
    if (slug) show(slug, pendingList); else hide();
    pendingList = null;
  }
  addEventListener('hashchange', route);
  route();
  setTimeout(() => { const q = queue; queue = null; q.forEach(ev => ev()); });

  return {
    // only a real history entry may later be left with history.back(); re-opening the current hash pushes nothing
    open(slug, fromList) { pendingList = fromList || null; if (hashSlug() === slug) route(); else { pushed = true; location.hash = `/p/${slug}`; } },
    close: closeRoute,
    get isOpen() { return isOpen; },
  };
}
