// Sections every mode shows, so each one carries all of data.json: every project (search and filters),
// the full experience with responsibilities, education, skills, testimonials, and contact with the form.
import { esc, asset, catLabel, safeUrl } from './data.js';

// Office location now comes from data.json (profile.office, exposed as ctx.office); this is only the fallback
// for an older data.json, kept exported for anything that still imports it.
export const OFFICE = 'Hijaz Towers, Mecca St., Amman';

const chips = a => a.map(s => `<span>${esc(s)}</span>`).join('');

/* ---------- all projects ---------- */
export function renderArchive(el, ctx, cs) {
  const cats = [...new Set(ctx.projects.map(p => p.cat))];
  el.innerHTML = `
    <div class="ar-tools">
      <div class="ar-filters" role="group" aria-label="Filter projects">
        <button type="button" data-c="*" aria-pressed="true">All <small>${ctx.projects.length}</small></button>
        ${cats.map(c => `<button type="button" data-c="${esc(c)}" aria-pressed="false">${esc(catLabel(c, 2))} <small>${ctx.projects.filter(p => p.cat === c).length}</small></button>`).join('')}
      </div>
      <label class="ar-search"><span class="sr">Search projects</span><input type="search" id="arSearch" placeholder="Search by name, tech or text" autocomplete="off"></label>
    </div>
    <div class="ar-grid" id="arGrid"></div>
    <p class="ar-empty" id="arEmpty" role="status" hidden>No project matches that search.</p>`;
  const grid = el.querySelector('#arGrid');
  grid.innerHTML = ctx.projects.map(p => `
    <button type="button" class="ar-card" data-slug="${esc(p.slug)}" data-c="${esc(p.cat)}">
      <span class="ar-media">${p.poster ? `<img src="${esc(p.poster)}" alt="" loading="lazy">` : ''}${p.video ? `<video muted loop playsinline ${p.poster ? 'preload="none"' : 'preload="metadata" class="nop"'} data-src="${esc(p.video)}"></video><i class="ar-play" aria-hidden="true">▶</i>` : ''}<b>${esc(p.catLabel)}</b></span>
      <span class="ar-text"><span class="ar-meta mono">${esc(p.date)}${p.client ? ' · ' + esc(p.client) : ''}</span><strong>${esc(p.title)}</strong><span class="ar-desc">${esc(p.desc)}</span><span class="chips">${chips(p.stack.slice(0, 4))}</span></span>
    </button>`).join('');
  const text = new Map(ctx.projects.map(p => [p.slug, [p.title, p.desc, p.catLabel, p.client, p.date, ...p.stack, ...p.platform, ...p.highlights, p.html.replace(/<[^>]+>/g, ' ')].join(' ').toLowerCase()]));
  let cat = '*', q = '';
  const apply = () => {
    let n = 0;
    grid.querySelectorAll('.ar-card').forEach(c => {
      const ok = (cat === '*' || c.dataset.c === cat) && (!q || q.split(/\s+/).every(w => text.get(c.dataset.slug).includes(w)));
      c.hidden = !ok; if (ok) n++;
    });
    el.querySelector('#arEmpty').hidden = n > 0;
  };
  el.querySelectorAll('.ar-filters button').forEach(b => b.addEventListener('click', () => {
    cat = b.dataset.c; el.querySelectorAll('.ar-filters button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); apply();
  }));
  el.querySelector('#arSearch').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); apply(); });
  grid.addEventListener('click', e => {
    const c = e.target.closest('.ar-card'); if (!c) return;
    const visible = [...grid.querySelectorAll('.ar-card:not([hidden])')].map(x => ctx.projects.find(p => p.slug === x.dataset.slug));
    cs.open(c.dataset.slug, visible);
  });
  // video previews play on hover, or on touch screens while most of the card is on screen (not 200px early,
  // which had several playing at once); sources attach when a card comes near
  const near = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting && !en.target.src) en.target.src = en.target.dataset.src; }), { rootMargin: '200px' });
  const touch = matchMedia('(hover: none)');
  const seen = new IntersectionObserver(es => es.forEach(en => {
    if (!touch.matches || document.documentElement.classList.contains('cs-open')) return;
    const v = en.target; if (en.isIntersecting) { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause();
  }), { threshold: .6 });
  const vids = [...grid.querySelectorAll('video')];
  // the case view covers the grid: stop the previews, then pick up the visible ones again when it closes
  addEventListener('case:open', () => vids.forEach(v => v.pause()));
  addEventListener('case:close', () => vids.forEach(v => { seen.unobserve(v); seen.observe(v); }));
  vids.forEach(v => {
    near.observe(v); seen.observe(v);
    // a class, not :not([paused]) (paused is a property, never an attribute), shows the video while it plays
    v.addEventListener('playing', () => v.classList.add('is-playing'));
    v.addEventListener('pause', () => v.classList.remove('is-playing'));
    const card = v.closest('.ar-card');
    card.addEventListener('pointerenter', () => { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); card.classList.add('live'); });
    card.addEventListener('pointerleave', () => { v.pause(); card.classList.remove('live'); });
  });
}

/* ---------- experience ---------- */
export function renderExperience(el, ctx) {
  el.innerHTML = `<ol class="xp">${ctx.experience.map((e, i) => `
    <li class="xp-item">
      <details ${i === 0 ? 'open' : ''}>
        <summary><span class="xp-when mono">${esc(e.when)}</span><strong>${esc(e.title)}</strong><span class="xp-at">${esc(e.company)}</span></summary>
        <ul>${e.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
      </details>
    </li>`).join('')}</ol>`;
}

/* ---------- education ---------- */
export function renderEducation(el, ctx) {
  el.innerHTML = `<div class="edu">${ctx.education.map(e => `
    <section><span class="mono">${esc(e.year)}</span><h4>${esc(e.degree)}</h4><p class="edu-at">${esc(e.institution)}</p><p>${esc(e.description).replace(/\n/g, '<br>')}</p></section>`).join('')}</div>`;
}

/* ---------- skills ---------- */
export function renderSkills(el, ctx) {
  const lv = k => Math.max(0, Math.min(100, Number(k.level) || 0)); // a number 0-100, whatever data.json holds
  const s = [...ctx.skills].sort((a, b) => lv(b) - lv(a));
  el.innerHTML = `<div class="sk">${s.map(k => `<div class="sk-row"><span>${esc(k.name)}</span><span class="sk-bar"><i style="--v:${lv(k) / 100}"></i></span><span class="mono">${lv(k)}</span></div>`).join('')}</div>`;
  const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { el.querySelector('.sk').classList.add('in'); io.disconnect(); } }), { threshold: .15 });
  io.observe(el);
}

/* ---------- testimonials ---------- */
export function renderTestimonials(el, ctx) {
  el.innerHTML = `
    <div class="tm-track" id="tmTrack">${ctx.testimonials.map(t => `
      <figure class="tm">
        <blockquote tabindex="0" data-lenis-prevent aria-label="Recommendation from ${esc(t.name)}">${esc(t.text)}</blockquote>
        <figcaption>${t.image ? `<img src="${esc(asset(t.image))}" alt="" loading="lazy">` : ''}<span><strong>${esc(t.name)}</strong><small>${esc(t.title)}</small></span></figcaption>
      </figure>`).join('')}</div>
    <div class="tm-nav"${ctx.testimonials.length < 2 ? ' hidden' : ''}><button type="button" class="cs-btn round" data-d="-1" aria-label="Previous recommendation">‹</button><button type="button" class="cs-btn round" data-d="1" aria-label="Next recommendation">›</button></div>`;
  const track = el.querySelector('#tmTrack');
  el.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => {
    const card = track.querySelector('.tm'); if (!card) return;
    const w = card.getBoundingClientRect().width + 18;
    track.scrollBy({ left: +b.dataset.d * w, behavior: 'smooth' });
  }));
}

/* ---------- contact ---------- */
export function renderContact(el, ctx) {
  const phone = ctx.phone ?? (ctx.raw.resume.summary.contact.find(c => /^phone/i.test(c)) || '').replace(/^phone:\s*/i, '');
  const digits = phone.replace(/\D/g, '');
  const office = ctx.office || OFFICE;
  const wa = ctx.whatsapp || `https://wa.me/${digits}`;
  // WhatsApp is already listed with the phone, so the social links skip it then
  const links = phone ? ctx.links.filter(l => !/whatsapp|wa\.me/i.test(l.href + ' ' + l.name)) : ctx.links;
  el.innerHTML = `
    <div class="ct">
      <div class="ct-copy">
        <ul class="ct-list">
          ${ctx.email ? `<li><span>Email</span><a href="mailto:${esc(ctx.email)}">${esc(ctx.email)}</a></li>` : ''}
          ${phone ? `<li><span>Phone</span><a href="tel:+${digits}">${esc(phone)}</a></li><li><span>WhatsApp</span><a href="${esc(safeUrl(wa))}" target="_blank" rel="noopener">Chat on WhatsApp</a></li>` : ''}
          ${office ? `<li><span>Office</span><span>${esc(office)}</span></li>` : ''}
        </ul>
        <div class="ct-links">${links.map(l => `<a href="${esc(safeUrl(l.href))}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')}${ctx.cv ? `<a href="${esc(safeUrl(ctx.cv))}" target="_blank" rel="noopener">Full CV</a>` : ''}</div>
      </div>
      <form class="ct-form" id="ctForm" novalidate>
        <div class="ct-row"><label>Name<input id="ctName" name="name" required autocomplete="name" placeholder="Your name"></label><label>Email<input id="ctEmail" name="email" type="email" required autocomplete="email" placeholder="you@company.com"></label></div>
        <label>Subject<input id="ctSubject" name="subject" required placeholder="Role, project or question"></label>
        <label>Message<textarea id="ctMessage" name="message" rows="5" required placeholder="Tell me a bit about it"></textarea></label>
        <label class="ct-hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
        <div class="ct-foot"><p id="ctStatus" role="status" aria-live="polite"></p><button class="btn primary" type="submit"><span>Send message</span><span aria-hidden="true">→</span></button></div>
      </form>
    </div>`;
  const form = el.querySelector('#ctForm'), status = el.querySelector('#ctStatus');
  const loadEmail = () => window.emailjs ? Promise.resolve() : new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = asset('assets/vendor/email/email.min.js'); s.onload = res; s.onerror = rej; document.head.append(s);
  });
  const submit = form.querySelector('[type=submit]'), F = ['name', 'email', 'subject', 'message'];
  let sending = false;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending) return;
    F.forEach(k => { form.elements[k].value = form.elements[k].value.trim(); }); // spaces alone don't count as filled in
    if (form.elements.website.value) { status.textContent = 'Thanks! Your message is on its way.'; form.reset(); return; } // honeypot: a bot filled the hidden field
    if (!form.checkValidity()) { status.textContent = 'Please fill in every field with a valid email.'; form.reportValidity(); return; }
    sending = true; submit.disabled = true;
    status.textContent = 'Sending…';
    try {
      await loadEmail();
      emailjs.init('JgwpfmPhF5CMdTpy0');
      await emailjs.send('service_w8ondbc', 'template_pl80m3p', Object.fromEntries(F.map(k => [k, form.elements[k].value])));
      status.textContent = 'Thanks! Your message is on its way.'; form.reset();
    } catch { status.textContent = ctx.email ? `Could not send right now. Please email ${ctx.email} directly.` : 'Could not send right now. Please try again later.'; }
    finally { sending = false; submit.disabled = false; }
  });
}
