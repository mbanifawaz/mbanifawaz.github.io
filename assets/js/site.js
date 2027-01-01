/* Munes Bani Fawaz — portfolio. Everything content-related is rendered from assets/data/data.json. */
(() => {
  'use strict';

  const DEFAULT_CV = 'https://mrgiveitaway-tpk.github.io/C.V/';
  // The page can live in any folder (it sits in /classic/ now), so data paths resolve against the site root,
  // worked out from where this script is served: assets/js/site.js -> ../../
  const ROOT = new URL('../../', document.currentScript.src).href;
  const rooted = v => {
    if (typeof v === 'string') return v.startsWith('assets/') ? ROOT + v : v.replace(/(["'(])assets\//g, `$1${ROOT}assets/`);
    if (Array.isArray(v)) return v.map(rooted);
    if (v && typeof v === 'object') { for (const k in v) v[k] = rooted(v[k]); return v; }
    return v;
  };
  const PREVIEW_RATE = 4; // card previews play fast, like the old site
  // Rotating titles for the hero typewriter: replaced by profile.roles from data.json once it loads.
  let ROLES = [
    'Senior Full Stack Software Engineer',
    'Backend & API Engineer',
    'Mobile Developer · Flutter & Kotlin',
    'DevOps Engineer',
    'AI & Automation Builder',
    'Game Developer · Unity',
    'Team Lead & Mentor'
  ];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;

  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    });
    [].concat(children).forEach(c => c && node.append(c));
    return node;
  };
  const splitList = str => String(str || '').split('|').map(s => s.trim()).filter(Boolean);
  // Links from data.json go into href: only web, mail, phone and in-page links (no javascript: or data: URLs).
  // Same rule as shared/data.js safeUrl, but a rejected link comes back empty so it can be left out.
  const safeUrl = u => { const v = String(u ?? '').trim(); return /^(https?:|mailto:|tel:)/i.test(v) || !/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : ''; };
  const pct = n => Math.max(0, Math.min(100, Number(n) || 0));

  /* ---------- Preloader ---------- */
  const preloader = $('#preloader');
  let loaded = false;
  const hidePreloader = () => {
    if (loaded) return;
    loaded = true;
    preloader.classList.add('done');
    document.body.classList.remove('is-loading');
  };
  setTimeout(hidePreloader, 2500); // never block the page for long
  // Let the eat(); sleep(); code(); repeat(); line finish typing, but only on the first visit of a session.
  let firstVisit = true;
  try {
    firstVisit = !sessionStorage.getItem('mbf-seen');
    sessionStorage.setItem('mbf-seen', '1');
  } catch { /* storage blocked: treat as first visit */ }
  const preloaderReady = new Promise(r => setTimeout(r, firstVisit && !reduceMotion ? 900 : 0));

  /* ---------- Static bits ---------- */
  // Name, years, age, counters, facts and contact details come from data.json (profile): see applyProfile.
  $('#year').textContent = new Date().getFullYear();
  $$('[data-cv]').forEach(a => { a.href = DEFAULT_CV; }); // data.json's config.cv_url replaces it in render()

  /* ---------- Nav ---------- */
  const nav = $('#nav');
  const links = $('#navLinks');
  const toggle = $('#navToggle');
  const toTop = $('#toTop');
  const setMenu = open => {
    links.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setMenu(!links.classList.contains('open')));
  links.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', e => {
    if (links.classList.contains('open') && !links.contains(e.target) && !toggle.contains(e.target)) setMenu(false);
  });

  const heroCopy = $('#heroCopy');
  const heroVisual = $('#heroVisual');
  const onScroll = () => {
    const y = window.scrollY;
    nav.classList.toggle('scrolled', y > 24);
    toTop.classList.toggle('show', y > 600);
    // Gentle parallax on the hero
    if (!reduceMotion && y < window.innerHeight) {
      heroCopy.style.transform = `translateY(${y * 0.18}px)`;
      heroVisual.style.transform = `translateY(${y * -0.08}px)`;
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const spy = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      $$('a', links).forEach(a => a.classList.toggle('active', a.getAttribute('href') === `#${entry.target.id}`));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach(s => spy.observe(s));

  /* ---------- Cursor glow + card spotlight ---------- */
  if (finePointer && !reduceMotion) {
    const glow = $('#cursorGlow');
    let raf = 0, gx = 0, gy = 0;
    document.addEventListener('pointermove', e => {
      gx = e.clientX; gy = e.clientY;
      glow.classList.add('on');
      if (!raf) raf = requestAnimationFrame(() => {
        glow.style.transform = `translate(${gx}px, ${gy}px)`;
        raf = 0;
      });
      const card = e.target.closest('.spot');
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      }
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => glow.classList.remove('on'));
  }

  /* ---------- Typewriter ---------- */
  const typer = $('#typer');
  if (!reduceMotion) {
    let role = 0, chars = ROLES[0].length, deleting = true;
    const tick = () => {
      role %= ROLES.length; // the list can change when data.json arrives
      const text = ROLES[role];
      chars = Math.min(chars, text.length) + (deleting ? -1 : 1); // a new (shorter) role list can arrive mid-word
      typer.textContent = text.slice(0, chars);
      let delay = deleting ? 35 : 65;
      if (!deleting && chars === text.length) { deleting = true; delay = 1800; }
      else if (deleting && chars === 0) { deleting = false; role = (role + 1) % ROLES.length; delay = 300; }
      setTimeout(tick, delay);
    };
    setTimeout(tick, 2200);
  }

  /* ---------- Canvas helpers ---------- */
  // Runs `draw` every frame only while the canvas is on screen.
  function animateWhileVisible(canvas, setup, draw) {
    const ctx = canvas.getContext('2d');
    let visible = false, frame = 0, size = '';
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // a phone's URL bar showing or hiding fires resize without changing the canvas: keep the scene as it is
      const now = `${canvas.clientWidth}x${canvas.clientHeight}x${dpr}`;
      if (now === size) return;
      size = now;
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      setup(ctx, canvas.clientWidth, canvas.clientHeight);
    };
    const loop = () => {
      if (!visible) { frame = 0; return; }
      draw(ctx, canvas.clientWidth, canvas.clientHeight);
      frame = requestAnimationFrame(loop);
    };
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !frame) frame = requestAnimationFrame(loop);
    }).observe(canvas);
    window.addEventListener('resize', resize);
    resize();
  }

  if (!reduceMotion) {
    // Particle network in the hero, nudged away by the cursor
    let dots = [];
    const mouse = { x: -9999, y: -9999 };
    const hero = $('#hero');
    hero.addEventListener('pointermove', e => {
      const r = hero.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    });
    hero.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });

    animateWhileVisible($('#particles'), (ctx, w, h) => {
      const count = Math.min(90, Math.floor((w * h) / 16000));
      dots = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35
      }));
    }, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.x += d.vx; d.y += d.vy;
        if (d.x < 0 || d.x > w) d.vx *= -1;
        if (d.y < 0 || d.y > h) d.vy *= -1;
        const mdx = d.x - mouse.x, mdy = d.y - mouse.y, md = Math.hypot(mdx, mdy);
        if (md > 0 && md < 120) { d.x += mdx / md; d.y += mdy / md; }
      }
      for (let i = 0; i < dots.length; i++) {
        const a = dots[i];
        for (let j = i + 1; j < dots.length; j++) {
          const b = dots[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < 130) {
            ctx.strokeStyle = `rgba(139, 92, 246, ${0.22 * (1 - dist / 130)})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
        ctx.fillStyle = 'rgba(165, 180, 252, 0.7)';
        ctx.beginPath(); ctx.arc(a.x, a.y, 1.4, 0, Math.PI * 2); ctx.fill();
      }
    });

    // Matrix rain behind the contact card
    const glyphs = '01アイウエオカキクケコサシスセソ{}[]<>/=+*#$';
    let drops = [], last = 0;
    animateWhileVisible($('#matrix'), (ctx, w) => {
      drops = Array.from({ length: Math.ceil(w / 16) }, () => Math.random() * -40);
    }, (ctx, w, h) => {
      const t = performance.now();
      if (t - last < 55) return;
      last = t;
      ctx.fillStyle = 'rgba(10, 12, 20, 0.12)';
      ctx.fillRect(0, 0, w, h);
      ctx.font = '14px "Geist Mono", monospace';
      drops.forEach((y, i) => {
        ctx.fillStyle = i % 3 ? '#22d3ee' : '#a78bfa';
        ctx.fillText(glyphs[(Math.random() * glyphs.length) | 0], i * 16, y * 16);
        drops[i] = y * 16 > h && Math.random() > 0.975 ? 0 : y + 1;
      });
    });
  }

  /* ---------- Reveal, counters ---------- */
  const revealer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('in');
      revealer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  const reveal = nodes => nodes.forEach(n => { n.classList.add('reveal'); revealer.observe(n); });

  const counterWatcher = new IntersectionObserver(entries => {
    entries.forEach(({ target, isIntersecting }) => {
      if (!isIntersecting) return;
      counterWatcher.unobserve(target);
      const end = Number(target.dataset.count) || 0;
      if (reduceMotion) { target.textContent = end; return; }
      const start = performance.now(), dur = 1400;
      const step = t => {
        const p = Math.min((t - start) / dur, 1);
        target.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }, { threshold: 0.6 });
  $$('[data-count]').forEach(c => counterWatcher.observe(c));

  /* Card videos are heavy: attach the source only when a card nears the screen,
     and only play while it is visible (and no project is open on top of them).
     With reduced motion they show a still frame and play only while the card is hovered or focused. */
  const nearVideos = new Set();
  const playPreview = v => {
    v.playbackRate = v._rate;
    v.play().catch(() => {});
  };
  const previewsPaused = () => document.getElementById('modal')?.open;
  const videoWatcher = new IntersectionObserver(entries => {
    entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting) {
        nearVideos.add(target);
        if (!target.getAttribute('src')) target.src = target.dataset.src + (reduceMotion ? '#t=0.1' : '');
        if (!reduceMotion && !previewsPaused()) playPreview(target);
      } else {
        nearVideos.delete(target);
        if (target.getAttribute('src')) target.pause();
      }
    });
  }, { rootMargin: '200px 0px' });
  const pausePreviews = () => nearVideos.forEach(v => v.pause());
  const resumePreviews = () => { if (!reduceMotion) nearVideos.forEach(playPreview); };
  // back/forward cache: the browser paused the previews when it stored the page, and the observer won't fire again
  addEventListener('pageshow', e => { if (e.persisted && !previewsPaused()) resumePreviews(); });

  const previewVideo = (src, rate = PREVIEW_RATE) => {
    const v = el('video', { 'data-src': src, muted: '', loop: '', playsinline: '', preload: reduceMotion ? 'metadata' : 'none', 'aria-hidden': 'true' });
    v.muted = true;
    v._rate = rate;
    v.addEventListener('loadedmetadata', () => { v.playbackRate = rate; });
    videoWatcher.observe(v);
    return v;
  };
  // reduced motion: a preview plays only on purpose (hover or keyboard focus on its card)
  const hoverPreview = (card, v) => {
    if (!reduceMotion || !v) return;
    const on = () => { if (v.getAttribute('src') && !previewsPaused()) playPreview(v); };
    const off = () => v.pause();
    card.addEventListener('pointerenter', on); card.addEventListener('focus', on);
    card.addEventListener('pointerleave', off); card.addEventListener('blur', off);
  };

  /* ---------- Data ---------- */
  // shared/data.js builds the profile (name, roles, facts, contact...) the same way for every mode
  Promise.all([
    fetch(ROOT + 'assets/data/data.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then(rooted),
    import(ROOT + 'shared/data.js').catch(err => { console.error('Could not load shared/data.js', err); return null; })
  ])
    .then(([data, shared]) => render(data, shared))
    .catch(err => {
      console.error('Could not load data.json', err);
      hidePreloader();
    });

  function render(data, shared) {
    const config = data.config || {};
    if (Number(config.maintenance_mode) === 1) {
      document.body.innerHTML = '';
      document.body.style.overflow = 'hidden';
      // a simple notice (there is no separate coming-soon page)
      document.body.append(el('main', { style: 'position:fixed;inset:0;display:grid;place-items:center;text-align:center;padding:24px;background:#05060a;color:#e9ebf2;font:500 18px/1.5 system-ui,sans-serif' }, [
        el('div', {}, [
          el('h1', { text: 'Back soon', style: 'font-size:clamp(32px,6vw,56px);margin:0 0 12px' }),
          el('p', { text: 'The site is being updated. Meanwhile, the other versions are still open.', style: 'margin:0 0 20px;color:#a1a8ba' }),
          el('a', { href: ROOT, text: 'Choose another mode', style: 'color:#22d3ee' })
        ])
      ]));
      return;
    }

    const cv = safeUrl(config.cv_url) || DEFAULT_CV;
    $$('[data-cv]').forEach(a => { a.href = cv; });
    if (shared) { CATS = shared.CATS || {}; applyProfile(shared.buildProfile(data), data); }

    // every list is optional: a partial data.json leaves a section empty instead of stopping the page
    const list = v => (Array.isArray(v) ? v.filter(Boolean) : []);
    const resume = data.resume || {};
    const portfolio = { filters: list(data.portfolio?.filters).filter(f => f.value), items: list(data.portfolio?.items) };
    const experience = list(resume.experience);

    renderSocials(list(data.links));
    renderLogos(experience, portfolio.items, data.profile?.name);
    renderWork(portfolio);
    if (resume.summary?.description) $('#summary').textContent = resume.summary.description;
    renderTimeline(experience);
    renderEducation(list(resume.education));
    renderSkills(list(data.skills?.data).filter(s => s.name));
    renderQuotes(list(data.testimonials));
    // without shared/data.js the counters in the HTML still get the live numbers
    if (!shared) {
      const pc = $('#projectsCount'); if (pc && data.portfolio?.items?.length) pc.dataset.count = data.portfolio.items.length;
      const yc = $('#yearsCount'); if (yc) yc.dataset.count = yc.textContent = new Date().getFullYear() - (Number(data.profile?.since) || 2016);
    }

    reveal($$('.section-head, .counter, .tile, .services article, .job, .side-card, .contact, .work-bar'));
    const skills = $('#skillsList');
    // fill the bars once the list's top is well on screen (a ratio threshold fails when the list is taller than 5 screens)
    new IntersectionObserver(([entry], obs) => {
      if (entry.isIntersecting) { skills.classList.add('in'); obs.disconnect(); }
    }, { rootMargin: '0px 0px -20% 0px' }).observe(skills);

    preloaderReady.then(hidePreloader);

    // Content arrives after load, so honour a #section link once it exists.
    const target = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ behavior: 'instant' });
  }

  /* ---------- Profile: everything about the person, from data.json ---------- */
  function applyProfile(p, data) {
    const text = (sel, v) => { const n = $(sel); if (n && v != null && v !== '') n.textContent = v; };
    const fill = (node, nodes) => { if (node) node.replaceChildren(...nodes); };

    document.title = `${p.name} — ${p.titleLong}`;
    text('#preMark', p.initials);
    $('#brand')?.setAttribute('aria-label', `${p.name}, home`);
    text('#brandMark', p.name.charAt(0));
    text('#brandName', p.name);

    // hero
    const pill = $('#pill');
    if (pill) {
      const t = [...pill.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (t) t.textContent = ` ${p.availability} `;
      if (!p.availability || p.available === false) pill.style.display = 'none';
    }
    const h = p.headline, h1 = $('#headline');
    if (h1 && h.text) {
      h1.replaceChildren();
      if (h.highlight) {
        h1.append(h.before ? `${h.before} ` : '', el('span', { class: 'grad glitch', 'data-text': h.highlight, text: h.highlight }), h.after ? ` ${h.after}` : '');
      } else h1.textContent = h.text;
    }
    if (p.roles.length) {
      const untouched = $('#typer').textContent === ROLES[0]; // the typewriter has not started yet (or never will)
      ROLES = p.roles.map(String);
      if (untouched) $('#typer').textContent = ROLES[0];
      text('#rolesText', ROLES.join(', ')); // screen readers get the whole list once, not every typed letter
    }
    fill($('#heroSub'), [
      "I'm ", el('strong', { text: p.name }), ...(p.alias ? [', a.k.a. ', el('strong', { text: p.alias })] : []), `. ${p.intro}`,
      ` Building software since ${p.since}: `, el('span', { id: 'yearsText', text: p.years }),
      ' years of systems that keep working through retries, outages and partial failure.'
    ]);
    const img = $('#portrait'); if (img) img.alt = `Portrait of ${p.name}`;
    text('#portraitName', p.name);
    text('#portraitPlace', p.location);
    const live = $('#portraitLive'); if (live && !p.available) live.style.display = 'none';
    const chipEls = $$('[data-chip]');
    if (p.chips.length) chipEls.forEach((c, i) => {
      const chip = p.chips[i];
      if (!chip) { c.remove(); return; }
      c.replaceChildren(...(chip.icon ? [el('i', { class: chip.icon }), ' '] : []), chip.text);
    });

    // impact: counters (years and projects are worked out, the rest are profile.stats) and the tiles
    text('#impactIntro', p.statement);
    const items = data.portfolio?.items || [];
    const counters = [
      [p.years, `Years building software, since ${p.since}`],
      [items.length, 'Projects delivered'],
      ...p.stats.map(s => [s.value, s.label])
    ];
    const box = $('#counters');
    if (box) {
      fill(box, counters.map(([n, label]) => el('div', { class: 'counter glass spot' }, [
        el('strong', { 'data-count': n, text: '0' }), el('span', { text: label })
      ])));
      $$('[data-count]', box).forEach(c => counterWatcher.observe(c));
    }
    if (p.impact.length) fill($('#bento'), p.impact.map(t => el('article', { class: `tile glass spot${t.wide ? ' tile-lg' : ''}` }, [
      el('div', { class: 'tile-icon' }, el('i', { class: t.icon })),
      el('h3', { text: t.title }),
      el('p', { text: t.text }),
      t.code.length || t.codeResult ? el('div', { class: 'tile-code mono', 'aria-hidden': 'true' }, [
        ...t.code.map(c => el('span', { html: c })), // authored HTML in data.json, like project descriptions
        t.codeResult ? el('span', { class: 'ok', text: t.codeResult }) : null
      ]) : null
    ])));
    if (p.services.length) fill($('#servicesList'), p.services.map(s => el('article', { class: 'glass spot' }, [
      el('i', { class: s.icon }), el('h3', { text: s.title }), el('p', { text: s.text })
    ])));

    // at a glance
    const link = (href, label, ext) => el('a', { href: safeUrl(href) || null, text: label, target: ext ? '_blank' : null, rel: ext ? 'noopener' : null });
    const tel = p.phoneDigits ? `tel:+${p.phoneDigits}` : '';
    const facts = [
      ['Based in', p.location],
      ['Birthday', p.birthdayText],
      ['Age', p.age != null ? el('b', { id: 'age', text: p.age }) : ''],
      ['Nationality', p.nationality],
      ['Degree', p.degree],
      ['Website', p.website ? link(p.website, p.websiteLabel, true) : ''],
      ['Email', p.email ? link(`mailto:${p.email}`, p.email) : ''],
      ['Phone', tel ? link(tel, p.phoneDisplay) : ''],
      ['Freelance', p.freelance ? el('b', { class: 'ok', text: p.freelance }) : '']
    ].filter(([, v]) => v);
    fill($('#facts'), facts.map(([k, v]) => el('li', {}, [el('span', { text: k }), v])));
    if (p.languages.length) fill($('#langs'), p.languages.map(l => el('li', {}, [
      el('span', { text: l.name }), el('em', { text: l.level }), el('i', { style: `--w:${pct(l.percent)}%` })
    ])));
    if (p.accomplishments.length) fill($('#accomplish'), p.accomplishments.map(a => el('li', { text: a })));

    // contact, footer and the quick-action dock
    text('#contactNote', p.contactNote);
    const row = (icon, child) => el('li', {}, [el('i', { class: icon }), child]);
    fill($('#contactList'), [
      p.email && row('bi bi-envelope', link(`mailto:${p.email}`, p.email)),
      tel && row('bi bi-telephone', link(tel, p.phoneDisplay)),
      p.whatsapp && row('bi bi-whatsapp', link(p.whatsapp, 'Chat on WhatsApp', true)),
      p.office && row('bi bi-geo-alt', el('span', { text: p.office }))
    ].filter(Boolean));
    const fb = $('#footerBrand');
    if (fb) fb.replaceChildren('© ', el('span', { id: 'year', text: new Date().getFullYear() }), ` ${p.brand}`);
    text('#footerLine', `${p.name}, ${p.titleLong}`);
    const call = $('#dockCall'); if (call) { if (tel) call.href = tel; else { call.style.display = 'none'; $('#dockMore')?.style.setProperty('display', 'none'); } }
    const wa = $('#dockWa'); if (wa) { if (safeUrl(p.whatsapp)) wa.href = safeUrl(p.whatsapp); else wa.style.display = 'none'; }
  }

  const SOCIAL_NAMES = { linkedin: 'LinkedIn', github: 'GitHub', youtube: 'YouTube', whatsapp: 'WhatsApp', 'twitter-x': 'X', twitter: 'X', envelope: 'Email' };
  function renderSocials(list) {
    [$('#socials'), $('#footerSocials')].forEach(ul => list.forEach(l => {
      if (!l || !safeUrl(l.href)) return;
      const key = (String(l.icon || '').match(/bi-([a-z-]+)/) || [, 'link'])[1];
      const name = SOCIAL_NAMES[key] || key.replace(/^./, c => c.toUpperCase());
      ul.append(el('li', {}, el('a', {
        href: safeUrl(l.href), target: '_blank', rel: 'noopener', 'aria-label': name, title: name
      }, el('i', { class: l.icon || 'bi bi-link-45deg', 'aria-hidden': 'true' }))));
    }));
  }

  function renderLogos(experience, items, owner) {
    const clean = s => String(s || '').split(' - ')[0].trim();
    const first = String(owner || 'Munes').trim().split(/\s+/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const skip = new RegExp(`${first}|personal`, 'i'); // the owner's own projects aren't a client
    const names = [...new Set([
      ...experience.map(e => clean(e.company)),
      ...items.map(i => clean(i.client))
    ].filter(n => n && !skip.test(n)))]
      // "Maple" and "Maple Telecommunications" are the same company: keep the longer name.
      .filter((n, _, all) => !all.some(o => o !== n && o.startsWith(`${n} `)));
    const track = $('#logos');
    // Four copies keep the strip wider than any screen; the animation moves it by half.
    for (let i = 0; i < 4; i++) names.forEach(n => track.append(el('span', { text: n, 'aria-hidden': i ? 'true' : null })));
  }

  /* ---------- Work ---------- */
  let modalList = [];
  let modalIndex = 0;
  let labels = {};
  let CATS = {}; // singular category names from shared/data.js ("App"); labels above are the filter plurals ("Apps")
  const catName = k => CATS[k] || labels[k] || '';

  function renderWork({ filters, items }) {
    labels = Object.fromEntries(filters.map(f => [String(f.value).replace('.', ''), f.label]));
    // Shown in the order of data.json: that order is curated so the first
    // projects show the range (languages, platforms, scale), not just the newest.
    const sorted = items;

    // Featured case studies
    const featured = items.filter(i => i.featured);
    const featuredBox = $('#featured');
    featured.forEach((item, i) => {
      const vid = item.video ? previewVideo(item.video) : null;
      const media = el('div', { class: 'case-media' }, vid || (item.image ? el('img', { src: item.image, alt: '', loading: 'lazy' }) : null));
      const card = el('button', { type: 'button', class: 'case glass spot' }, [
        media,
        el('div', { class: 'case-body' }, [
          el('div', { class: 'case-tag' }, [
            el('b', { text: String(i + 1).padStart(2, '0') }),
            el('span', { text: catName(item.category) || 'Project' }),
            item.client ? el('span', { text: '·' }) : null,
            item.client ? el('span', { text: item.client }) : null
          ]),
          el('h3', { text: item.title }),
          el('p', { text: item.shortDescription }),
          el('ul', { class: 'checks' }, (item.highlights || []).map(h => el('li', { text: h }))),
          el('div', { class: 'chips' }, splitList(item.stack).slice(0, 6).map(s => el('span', { text: s }))),
          el('span', { class: 'case-cta' }, [document.createTextNode('Read the case study '), el('i', { class: 'bi bi-arrow-right' })])
        ])
      ]);
      card.addEventListener('click', () => openModal(featured, i));
      hoverPreview(card, vid);
      featuredBox.append(card);
    });
    reveal($$('.case', featuredBox));

    // All projects
    const grid = $('#workGrid');
    const cards = sorted.map(item => {
      const vid = item.video ? previewVideo(item.video) : null;
      const media = el('div', { class: 'card-media' }, [
        vid || (item.image ? el('img', { src: item.image, alt: '', loading: 'lazy' }) : null),
        el('span', { class: 'badge', text: catName(item.category) || 'Work' }),
        item.video ? el('span', { class: 'play-icon', 'aria-hidden': 'true' }, el('i', { class: 'bi bi-play-fill' })) : null
      ]);
      const card = el('button', { type: 'button', class: 'card glass spot', 'data-cat': item.category }, [
        media,
        el('div', { class: 'card-body' }, [
          el('div', { class: 'card-top' }, [el('span', { text: item.client || '' }), el('span', { text: item.projectDate || '' })]),
          el('h4', { text: item.title }),
          item.shortDescription ? el('p', { text: item.shortDescription }) : null,
          el('div', { class: 'chips' }, splitList(item.stack).slice(0, 3).map(s => el('span', { text: s })))
        ])
      ]);
      card._item = item;
      hoverPreview(card, vid);
      card.addEventListener('click', () => {
        const visible = cards.filter(c => !c.classList.contains('hidden'));
        openModal(visible.map(c => c._item), visible.indexOf(card));
      });
      grid.append(card);
      return card;
    });
    reveal(cards);

    const bar = $('#filters');
    let activeCat = '';
    filters.forEach(f => {
      const key = String(f.value).replace('.', '');
      const count = f.value === '*' ? items.length : items.filter(i => i.category === key).length;
      if (!count) return;
      const b = el('button', { type: 'button', 'aria-pressed': String(f.value === '*') }, [
        document.createTextNode(f.label), el('sup', { text: count })
      ]);
      b.addEventListener('click', () => {
        $$('button', bar).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        activeCat = f.value === '*' ? '' : key;
        applyFilters();
      });
      bar.append(b);
    });

    // Search: every word must match somewhere (title, stack, platform, text...), within the chosen category.
    const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    cards.forEach(c => {
      const i = c._item;
      const text = new DOMParser().parseFromString(i.description || '', 'text/html').body.textContent;
      c._text = ' ' + plain([i.title, i.shortDescription, text, i.stack, i.platform, i.client, i.projectDate,
        labels[i.category], ...(i.highlights || []), JSON.stringify(i.versions || '')].join(' ')).replace(/[^\p{L}\p{N}+#.]+/gu, ' ');
    });
    const search = $('#workSearch');
    const empty = $('#workEmpty');
    function applyFilters() {
      const words = plain(search.value).split(/[^\p{L}\p{N}+#.]+/u).filter(Boolean);
      let shown = 0;
      cards.forEach(c => {
        const ok = (!activeCat || c.dataset.cat === activeCat) && words.every(w => c._text.includes(w.length < 4 ? ` ${w}` : w)); // short words (AI, ERP) match word starts only
        c.classList.toggle('hidden', !ok);
        if (ok) shown++;
      });
      empty.hidden = shown > 0;
      empty.textContent = shown ? '' : `No projects match “${search.value.trim()}”${activeCat ? ` in ${labels[activeCat]}` : ''}.`;
    }
    search.addEventListener('input', applyFilters);
    search.addEventListener('keydown', e => {
      if (e.key === 'Escape') { search.value = ''; applyFilters(); search.blur(); }
    });
    document.addEventListener('keydown', e => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || modal.open || e.target.closest('input, textarea')) return;
      e.preventDefault();
      search.focus();
      search.scrollIntoView({ block: 'center' });
    });
  }

  /* ---------- Modal (details + gallery navigation) ---------- */
  const modal = $('#modal');
  const media = $('#modalMedia');
  // project videos use the same custom player as the other modes (shared/player.js, loaded on first use)
  let player = null, playerMod = null, mediaToken = 0;
  const loadPlayer = () => (playerMod ||= import(ROOT + 'shared/player.js'));
  const dropPlayer = () => { if (player) { player.destroy(); player = null; } };
  const closeModal = () => { if (modal.open) modal.close(); };
  modal.addEventListener('close', () => {
    mediaToken++; // a player still loading must not appear (and play) in the closed dialog
    dropPlayer(); media.innerHTML = '';
    resumePreviews();
  });
  // backdrop click closes, but not a text selection that started inside and ended on the backdrop
  let downOnBackdrop = false;
  modal.addEventListener('pointerdown', e => { downOnBackdrop = e.target === modal; });
  modal.addEventListener('click', e => { if (e.target === modal && downOnBackdrop) closeModal(); downOnBackdrop = false; });
  $('#modalClose').addEventListener('click', closeModal);
  $('#modalPrev').addEventListener('click', () => showProject(modalIndex - 1));
  $('#modalNext').addEventListener('click', () => showProject(modalIndex + 1));
  modal.addEventListener('keydown', e => {
    if (e.target.closest('video, .vp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return; // the player has its own arrow keys (seek); Alt+← is the browser's Back
    if (e.key === 'ArrowLeft') showProject(modalIndex - 1);
    if (e.key === 'ArrowRight') showProject(modalIndex + 1);
  });
  media.addEventListener('click', e => { if (e.target.tagName === 'IMG') media.classList.toggle('zoomed'); });

  function openModal(list, index) {
    if (!list.length || index < 0) return;
    modalList = list;
    showProject(index);
    if (!modal.open) { pausePreviews(); modal.showModal(); }
  }

  function showMedia(item, title) {
    dropPlayer();
    media.innerHTML = '';
    media.classList.remove('zoomed');
    const token = ++mediaToken;
    if (item.video) {
      // A narrated film plays at normal speed with its sound; the silent screen recordings play fast and loop.
      loadPlayer().then(({ createPlayer }) => {
        if (token !== mediaToken || !modal.open) return; // the visitor moved on while the player loaded
        player = createPlayer({ src: item.video, poster: item.image || '', title, narrated: !!item.narrated, autoplay: true, rate: item.narrated ? 1 : PREVIEW_RATE, loop: !item.narrated });
        media.append(player.el);
      }).catch(err => { // fall back to the browser's own player
        console.error('Video player failed', err);
        if (token !== mediaToken || !modal.open) return;
        dropPlayer(); media.innerHTML = '';
        const v = el('video', { src: item.video, controls: '', autoplay: '', loop: item.narrated ? null : '', playsinline: '' });
        v.muted = !item.narrated;
        if (!item.narrated) v.addEventListener('loadedmetadata', () => { v.playbackRate = PREVIEW_RATE; }, { once: true });
        media.append(v);
      });
    } else if (item.image) {
      media.append(el('img', { src: item.image, alt: title }));
    }
  }

  function showMeta(item) {
    const meta = $('#modalMeta');
    meta.innerHTML = '';
    [['Client', item.client], ['Date', item.projectDate], ['Platform', item.platform], ['Stack', item.stack]]
      .filter(([, v]) => v)
      .forEach(([k, v]) => meta.append(el('div', {}, [el('dt', { text: k }), el('dd', { text: splitList(v).join(' · ') || v })])));
  }

  /* A project with several versions (Luna AI): tabs under the story swap the video, the facts and the features. */
  function showVersions(item) {
    const box = $('#modalVersions');
    box.innerHTML = '';
    box.hidden = !item.versions?.length;
    if (!item.versions?.length) return;
    const tabs = el('div', { class: 'filters', role: 'group', 'aria-label': 'Versions' });
    const grid = el('div', { class: 'version-grid' });
    const pick = (v, swapMedia) => {
      $$('button', tabs).forEach((b, i) => b.setAttribute('aria-pressed', String(item.versions[i] === v)));
      showMeta({ client: item.client, projectDate: v.date, platform: v.platform, stack: v.stack });
      if (swapMedia) { showMedia(v, item.title); modal.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' }); }
      grid.innerHTML = '';
      if (v.note) grid.append(el('p', { class: 'version-note mono', text: v.note }));
      if (v.intro) grid.append(el('p', { class: 'version-intro', text: v.intro }));
      if (v.journey?.length) {
        grid.append(el('h3', { class: 'version-head', text: v.journeyTitle || 'The journey' }));
        grid.append(el('ol', { class: 'journey' }, v.journey.map(j => el('li', {}, [
          el('span', { class: 'mono', text: j.when }), el('h4', { text: j.title }), el('p', { text: j.text })]))));
      }
      if (v.how?.length) {
        grid.append(el('h3', { class: 'version-head', text: 'How it works' }));
        v.how.forEach(h => grid.append(el('section', { class: 'version-card' }, [el('h4', { text: h.title }), el('p', { text: h.text })])));
      }
      if (v.features?.length) grid.append(el('h3', { class: 'version-head', text: 'Everything it can do' }));
      (v.features || []).forEach(f => grid.append(el('section', { class: 'version-card' }, [
        el('h4', { text: f.title }), el('ul', {}, (f.items || []).map(t => el('li', { text: t })))])));
    };
    item.versions.forEach(v => {
      const b = el('button', { type: 'button' }, [document.createTextNode(v.label || 'Version'), v.date ? el('sup', { text: v.date }) : null]);
      b.addEventListener('click', () => pick(v, true));
      tabs.append(b);
    });
    box.append(tabs, grid);
    pick(item.versions[0], false);
  }

  function showProject(index) {
    const n = modalList.length;
    modalIndex = (index + n) % n;
    const item = modalList[modalIndex];

    $('#modalCount').textContent = `${String(modalIndex + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    $('#modalPrev').disabled = $('#modalNext').disabled = n < 2;

    showMedia(item.versions?.length ? item.versions[0] : item, item.title);

    $('#modalCat').textContent = catName(item.category);
    $('#modalTitle').textContent = item.title;

    showMeta(item);

    const hl = $('#modalHighlights');
    hl.innerHTML = '';
    (item.highlights || []).forEach(h => hl.append(el('li', { text: h })));

    // Descriptions are authored HTML in data.json.
    $('#modalDesc').innerHTML = item.description || item.shortDescription || '';
    showVersions(item);

    const box = $('#modalLinks');
    box.innerHTML = '';
    [[safeUrl(item.projectURL), item.projectURLText, 'btn-primary'], [safeUrl(item.projectURL2), item.projectURLText2, 'btn-glass']]
      .filter(([url]) => url && url !== '#')
      .forEach(([url, text, cls]) => box.append(el('a', { href: url, target: '_blank', rel: 'noopener', class: `btn ${cls}` },
        [document.createTextNode(text || 'Open'), el('i', { class: 'bi bi-arrow-up-right' })])));

    modal.scrollTop = 0;
  }

  /* ---------- Experience ---------- */
  function renderTimeline(jobs) {
    const list = $('#timeline');
    const VISIBLE = 3;
    jobs.forEach(job => {
      job = { ...job, year: String(job.year || '') };
      const tags = [...String(job.year).matchAll(/\(([^)]+)\)/g)].map(m => m[1]);
      const range = String(job.year).replace(/\s*\([^)]*\)/g, '').trim();
      const current = /present/i.test(job.year);
      const bullets = job.responsibilities || [];

      const li = el('li', { class: `job${current ? ' current' : ''}` }, [
        el('div', { class: 'job-head' }, [el('h3', { text: job.title }), el('span', { class: 'job-when', text: range })]),
        el('div', { class: 'job-company' }, [
          el('span', { text: job.company }),
          current ? el('span', { class: 'tag now', text: 'Current' }) : null,
          ...tags.map(t => el('span', { class: 'tag', text: t }))
        ]),
        el('ul', {}, bullets.map((r, i) => el('li', { class: i >= VISIBLE ? 'extra' : null, text: r })))
      ]);
      if (bullets.length > VISIBLE) {
        const label = `+ ${bullets.length - VISIBLE} more`;
        const more = el('button', { class: 'more', type: 'button', text: label, 'aria-expanded': 'false' });
        more.addEventListener('click', () => {
          const open = li.classList.toggle('open');
          more.textContent = open ? 'Show less' : label;
          more.setAttribute('aria-expanded', String(open));
        });
        li.append(more);
      }
      list.append(li);
    });
  }

  function renderEducation(list) {
    const ul = $('#education');
    list.forEach(e => {
      const long = (e.description || '').includes('\n');
      ul.append(el('li', {}, [
        el('span', { class: 'when', text: e.year }),
        el('h4', { text: e.degree }),
        el('p', { text: e.institution }),
        long
          ? el('details', {}, [el('summary', { text: 'Show schools' }), el('p', { text: e.description })])
          : el('p', { text: e.description })
      ]));
    });
  }

  function renderSkills(skills) {
    const box = $('#skillsList');
    [...skills].sort((a, b) => pct(b.level) - pct(a.level)).forEach(s => box.append(
      el('div', { class: 'skill' }, [
        el('div', { class: 'skill-top' }, [el('span', { text: s.name }), el('span', { text: `${pct(s.level)}%` })]),
        el('div', { class: 'skill-bar' }, el('span', { style: `--w:${pct(s.level)}%` }))
      ])
    ));
  }

  /* ---------- Testimonials carousel ---------- */
  function renderQuotes(list) {
    const track = $('#quotes');
    const dots = $('#quoteDots');
    const figs = list.map((t, i) => {
      const bq = el('blockquote', { text: t.text });
      const fig = el('figure', { class: 'quote glass spot' }, [
        el('i', { class: 'bi bi-quote quote-mark', 'aria-hidden': 'true' }),
        bq,
        el('figcaption', {}, [
          t.image ? el('img', { src: t.image, alt: '', loading: 'lazy' }) : null,
          el('div', {}, [el('strong', { text: t.name }), el('small', { text: t.title })])
        ])
      ]);
      track.append(fig);
      dots.append(el('button', { type: 'button', 'aria-label': `Testimonial ${i + 1}`, 'aria-pressed': String(i === 0) }));
      return { fig, bq };
    });

    // "Read more" only where the text is actually cut off. Measured again whenever the carousel changes width
    // (rotating a phone, the web font arriving), so a quote that becomes clamped later still gets its button.
    figs.forEach(f => {
      const more = f.more = el('button', { class: 'more', type: 'button', text: 'Read more', 'aria-expanded': 'false', hidden: '' });
      more.addEventListener('click', () => {
        const open = f.fig.classList.toggle('open');
        more.textContent = open ? 'Read less' : 'Read more';
        more.setAttribute('aria-expanded', String(open));
      });
      f.bq.after(more);
    });
    const fitMore = () => figs.forEach(({ fig, bq, more }) => {
      if (!fig.classList.contains('open')) more.hidden = bq.scrollHeight <= bq.clientHeight + 4;
    });
    document.fonts?.ready.then(fitMore);

    const cardWidth = () => (figs[0] ? figs[0].fig.getBoundingClientRect().width + 16 : 1);
    const current = () => Math.round(track.scrollLeft / cardWidth());
    const maxIndex = () => Math.max(0, Math.round((track.scrollWidth - track.clientWidth) / cardWidth()));
    // prev/next wrap around; a dot goes to its own position
    const goTo = (i, wrap = true) => {
      const last = maxIndex();
      const target = wrap ? (i > last ? 0 : i < 0 ? last : i) : Math.max(0, Math.min(last, i));
      track.scrollTo({ left: target * cardWidth(), behavior: reduceMotion ? 'auto' : 'smooth' });
    };
    const syncDots = () => $$('button', dots).forEach((d, i) => d.setAttribute('aria-pressed', String(i === current())));
    // one dot per scroll position: with 3 quotes on screen, 6 quotes have 4 positions, not 6
    const fitDots = () => { fitMore(); const last = maxIndex(); $$('button', dots).forEach((d, i) => { d.hidden = i > last; }); dots.hidden = last === 0; syncDots(); };
    if ('ResizeObserver' in window) new ResizeObserver(fitDots).observe(track); else requestAnimationFrame(fitDots);
    track.addEventListener('scroll', () => requestAnimationFrame(syncDots), { passive: true });
    dots.addEventListener('click', e => {
      const i = $$('button', dots).indexOf(e.target.closest('button'));
      if (i >= 0) goTo(i, false);
    });
    $('#prevQuote').addEventListener('click', () => goTo(current() - 1));
    $('#nextQuote').addEventListener('click', () => goTo(current() + 1));

    // Autoplay, paused while the reader is hovering, focused or reading a full quote
    // and while the carousel is off screen (nobody is watching it move)
    // On touch screens pointerleave fires right after every tap or swipe, so a touch also holds the carousel for a while.
    let paused = false, onScreen = false, touchedAt = -1e9;
    ['pointerenter', 'focusin'].forEach(ev => track.addEventListener(ev, () => { paused = true; }));
    // the pointer leaving while a quote's button still has focus (or focus leaving while hovered) keeps it paused
    track.addEventListener('pointerleave', () => { paused = track.contains(document.activeElement); });
    track.addEventListener('focusout', e => { paused = track.contains(e.relatedTarget) || track.matches(':hover'); });
    track.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') touchedAt = performance.now(); }, { passive: true });
    new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; }).observe(track);
    if (!reduceMotion) setInterval(() => {
      if (!paused && onScreen && !document.hidden && performance.now() - touchedAt > 12000 && !track.querySelector('.quote.open')) goTo(current() + 1);
    }, 5000);
  }

  /* ---------- The daily loop: highlight eat → sleep → code → repeat ---------- */
  const loopSteps = $$('.loop-code .fn');
  if (loopSteps.length && !reduceMotion) {
    let step = 0, timer = 0;
    const advance = () => {
      loopSteps.forEach((f, i) => f.classList.toggle('on', i === step));
      step = (step + 1) % loopSteps.length;
    };
    new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) { advance(); timer = setInterval(advance, 1100); }
    }).observe($('.loop-card'));
  } else {
    loopSteps.forEach(f => f.classList.add('on'));
  }

  /* ---------- Print ---------- */
  // Nothing scrolls into view on paper: show every revealed block, final counter values and full skill bars.
  addEventListener('beforeprint', () => {
    $$('.reveal').forEach(n => { n.classList.add('in'); revealer.unobserve(n); });
    $$('[data-count]').forEach(c => { counterWatcher.unobserve(c); c.textContent = Number(c.dataset.count) || 0; });
    $('#skillsList')?.classList.add('in');
  });

  /* ---------- Dock "more" toggle (phones only) ---------- */
  const dock = $('#dock');
  const dockMore = $('#dockMore');
  dockMore.addEventListener('click', () => {
    const open = dock.classList.toggle('open');
    dockMore.setAttribute('aria-expanded', String(open));
  });

  /* ---------- Contact (EmailJS) ---------- */
  const form = $('#contact-form');
  const status = $('#formStatus');
  if (window.emailjs) emailjs.init('JgwpfmPhF5CMdTpy0');

  form.addEventListener('submit', e => {
    e.preventDefault();
    // whitespace alone passes `required`: treat it as empty
    $$('input, textarea', form).forEach(f => f.setCustomValidity(f.required && f.value && !f.value.trim() ? 'Please fill in this field.' : ''));
    if (!form.checkValidity()) { form.reportValidity(); return; }
    // spam trap: a bot filled the hidden field, so pretend it worked and send nothing
    if ($('#hp-field')?.value) { status.className = 'form-status ok'; status.textContent = 'Message sent. I will get back to you soon.'; form.reset(); return; }
    if (!window.emailjs) {
      status.className = 'form-status err';
      status.textContent = 'The form is unavailable right now. Please email or WhatsApp me instead.';
      return;
    }
    const btn = $('button[type="submit"]', form);
    btn.disabled = true;
    status.className = 'form-status';
    status.textContent = 'Sending…';

    let timer;
    Promise.race([
      emailjs.send('service_w8ondbc', 'template_pl80m3p', {
        name: $('#name-field').value.trim(),
        email: $('#email-field').value.trim(),
        subject: $('#subject-field').value.trim(),
        message: $('#message-field').value.trim()
      }),
      // a request that never answers (captive Wi-Fi, stalled network) must not leave the button disabled for good
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('EmailJS timed out')), 20000); })
    ]).then(() => {
      status.className = 'form-status ok';
      status.textContent = 'Message sent. I will get back to you soon.';
      form.reset();
    }).catch(err => {
      // Provider errors (e.g. an expired mail connection) mean nothing to visitors.
      console.error('EmailJS error', err);
      status.className = 'form-status err';
      status.textContent = "Couldn't send right now. Please email or WhatsApp me directly.";
    }).finally(() => { clearTimeout(timer); btn.disabled = false; });
  });
})();
