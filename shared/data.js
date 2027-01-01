// Loads the portfolio's one data file and shapes it for every mode.
// Paths in data.json are relative to the site root; ROOT turns them into URLs that work from any mode folder.
export const ROOT = new URL('../', import.meta.url).href;
export const asset = p => (p ? new URL(p, ROOT).href : '');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// "a | b | c" (or an array) -> ['a', 'b', 'c']
export const split = s => (Array.isArray(s) ? s.map(x => String(x ?? '')) : String(s || '').split('|')).map(x => x.trim()).filter(Boolean);
// Links from data.json end up in href attributes: esc() stops markup, this stops script URLs (javascript:, data:...).
// Keeps http(s), mailto, tel and relative paths; anything else becomes '#'.
export const safeUrl = u => { const s = String(u ?? '').trim().replace(/[\t\n\r]/g, ''); // browsers drop these inside a scheme (java\nscript:)
  return /^(https?:|mailto:|tel:)/i.test(s) || !/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : '#'; };
const list = v => (Array.isArray(v) ? v : []);
export const slugify = s => String(s ?? '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

export const CATS = { 'filter-app': 'App', 'filter-web': 'Web', 'filter-project': 'Project', 'filter-script': 'Script', 'filter-courses': 'Course' };
// Plural labels come from data.portfolio.filters once loadData has run ("Apps", "Web", "Courses"...).
const PLURALS = { 'filter-app': 'Apps', 'filter-web': 'Web', 'filter-project': 'Projects', 'filter-script': 'Scripts', 'filter-courses': 'Courses' };
// Category label for a count: catLabel('filter-web', 3) -> "Web", catLabel('App', 2) -> "Apps", catLabel('filter-app', 1) -> "App".
// Takes the category key or its singular label.
export function catLabel(key, n = 1) {
  const k = CATS[key] ? key : Object.keys(CATS).find(c => CATS[c] === key);
  if (!k) return String(key ?? 'Work');
  return n === 1 ? CATS[k] : PLURALS[k] || CATS[k] + 's';
}

// Social links: proper display names for the bootstrap-icon names in data.json
const NAMES = { linkedin: 'LinkedIn', github: 'GitHub', youtube: 'YouTube', whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram',
  twitter: 'X', 'twitter-x': 'X', x: 'X', telegram: 'Telegram', envelope: 'Email', medium: 'Medium', stackoverflow: 'Stack Overflow', behance: 'Behance', dribbble: 'Dribbble', tiktok: 'TikTok', discord: 'Discord' };
const linkName = icon => { const k = (String(icon).match(/bi-([a-z-]+)/) || [, 'link'])[1]; return NAMES[k] || k.replace(/^./, c => c.toUpperCase()); };

// A frame of the Luna film, for places that need a still image of a video-only project.
const POSTERS = { 'luna-ai': new URL('assets/img/portfolio/luna.jpg', ROOT).href };

function links(i) {
  return [[i.projectURL, i.projectURLText], [i.projectURL2, i.projectURLText2]]
    .map(([url, text]) => ({ url: safeUrl(url), text: text || 'Open' }))
    .filter(l => l.url && l.url !== '#'); // after safeUrl, so a blocked (javascript:...) link is dropped, not shown as '#'
}

function version(v) {
  return {
    label: v.label || '', date: v.date || '', narrated: !!v.narrated,
    video: asset(v.video), image: asset(v.image),
    platform: split(v.platform), stack: split(v.stack),
    note: v.note || '', intro: v.intro || '',
    journeyTitle: v.journeyTitle || 'The journey',
    journey: list(v.journey).filter(Boolean),
    how: list(v.how).filter(Boolean),
    features: list(v.features).filter(Boolean).map(f => ({ title: f.title || '', items: list(f.items) })),
  };
}

export async function loadData() {
  const url = asset('assets/data/data.json');
  // no-cache: revalidate with the server each visit (a cheap 304 when unchanged), so a deploy shows up at once
  // instead of after GitHub Pages' 10-minute cache
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`Could not load portfolio data (${url}): HTTP ${r.status} ${r.statusText}`);
  const data = await r.json();
  // every section is optional: a partial data.json renders empty sections instead of breaking the mode
  data.portfolio ||= {}; data.resume ||= {}; data.skills ||= {};
  for (const f of list(data.portfolio.filters).filter(Boolean)) { const k = String(f.value).replace(/^\./, ''); if (CATS[k] && f.label) PLURALS[k] = f.label; }
  const seen = new Set();
  const projects = list(data.portfolio.items).filter(Boolean).map((i, n) => {
    let slug = slugify(i.title) || 'project'; while (seen.has(slug)) slug += '-' + n; seen.add(slug);
    return {
      slug, index: n,
      title: String(i.title ?? ''),
      cat: i.category, catLabel: CATS[i.category] || 'Work', catPlural: catLabel(i.category, 2),
      desc: i.shortDescription || '',
      html: String(i.description ?? ''),
      stack: split(i.stack), platform: split(i.platform),
      client: i.client || '', date: i.projectDate || '',
      links: links(i),
      highlights: list(i.highlights),
      image: asset(i.image),
      video: asset(i.video),
      poster: asset(i.image) || POSTERS[slug] || '',
      versions: list(i.versions).filter(Boolean).map(version),
      featured: !!i.featured,
    };
  });
  const profile = buildProfile(data);
  const experience = list(data.resume.experience).filter(Boolean).map(e => ({ title: e.title || '', company: String(e.company ?? ''), companyShort: String(e.company ?? '').split(' - ')[0], when: e.year || '', points: list(e.responsibilities) }));
  const featured = projects.filter(p => p.featured);
  const links2 = list(data.links).filter(l => l && l.href).map(l => ({ href: safeUrl(l.href), name: linkName(l.icon), icon: l.icon || '' }));
  const education = list(data.resume.education).filter(Boolean), skills = list(data.skills.data).filter(s => s && s.name), testimonials = list(data.testimonials).filter(Boolean);
  return {
    raw: data,
    projects,
    featured,
    // company keeps the full name ("Nixpend - Sequential Technologies"); companyShort is the part before " - " for tight spots
    experience,
    education,
    skills,
    testimonials,
    links: links2,
    // everything about the person (data.profile plus the contact lines, links and CV it reuses); see buildProfile
    profile,
    email: profile.email,
    phone: profile.phone,
    phoneDisplay: profile.phoneDisplay,
    whatsapp: profile.whatsapp,
    office: profile.office,
    cv: profile.cv,
    name: profile.name,
    years: profile.years,
    // ready-made numbers for stat rows
    counts: {
      years: profile.years,
      projects: projects.length,
      featured: featured.length,
      testimonials: testimonials.length,
      skills: skills.length,
      roles: experience.length, // jobs in the résumé
      companies: new Set(experience.map(e => e.company)).size,
      titles: profile.roles.length, // rotating job titles in profile.roles
    },
  };
}

// The person behind the portfolio, from data.profile, with fallbacks (the values the site shipped with) so an
// older or partial data.json still renders. Reuses what data.json already has instead of duplicating it:
// email, phone, birth date and nationality come from resume.summary.contact, the CV from config.cv_url,
// WhatsApp from links (or the phone). Pure: also used by the classic site (assets/js/site.js) via import().
export function buildProfile(data) {
  const p = data.profile || {};
  const contact = data.resume?.summary?.contact || [];
  const line = re => (contact.find(c => re.test(c)) || '').replace(/^[^:]*:\s*/, '').trim();
  const str = (v, d) => (typeof v === 'string' && v.trim() ? v : d);
  const arr = (v, d) => (Array.isArray(v) ? v : d);
  const name = str(p.name, 'Munes Bani Fawaz');
  const since = Number(p.since) || 2016;
  const now = new Date();

  // headline: the highlight is a substring of the text; before/after are the pieces around it
  const hText = str(p.headline?.text, typeof p.headline === 'string' ? p.headline : 'I build whatever you need and keep it running.');
  const hHi = str(p.headline?.highlight, hText === 'I build whatever you need and keep it running.' ? 'whatever you need' : '');
  const at = hHi ? hText.indexOf(hHi) : -1;
  const headline = at < 0 ? { text: hText, highlight: '', before: hText, after: '' }
    : { text: hText, highlight: hHi, before: hText.slice(0, at).trim(), after: hText.slice(at + hHi.length).trim() };

  // birth date: profile.birthDate (YYYY-MM-DD) wins, else "Date of Birth: DD/MM/YYYY" from the contact lines
  let birthday = null;
  const bd = str(p.birthDate, '');
  const iso = bd.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dmy = (bd || line(/^(date of )?birth/i)).match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (iso) birthday = new Date(+iso[1], iso[2] - 1, +iso[3]);
  else if (dmy) birthday = new Date(+dmy[3], dmy[2] - 1, +dmy[1]);
  let age = null;
  if (birthday) { age = now.getFullYear() - birthday.getFullYear(); if (now < new Date(now.getFullYear(), birthday.getMonth(), birthday.getDate())) age--; }
  const pad = n => String(n).padStart(2, '0');

  const email = str(p.email, line(/^e-?mail/i));
  const phone = str(p.phone, line(/^(phone|mobile|tel)/i));
  const phoneDigits = phone.replace(/\D/g, '');
  // the spaced-out display form is used only while it is the same number as the phone in the contact lines
  const phoneDisplay = p.phoneDisplay && String(p.phoneDisplay).replace(/\D/g, '') === phoneDigits ? p.phoneDisplay : phone;
  const waLink = (Array.isArray(data.links) ? data.links : []).find(l => l && /wa\.me|whatsapp/i.test(l.href + ' ' + l.icon));
  const website = safeUrl(str(p.website, 'https://www.mbanifawaz.com'));
  const location = str(p.location, 'Amman, Jordan');

  return {
    name,
    firstName: name.split(/\s+/)[0],
    shortName: str(p.shortName, name.split(/\s+/)[0]),
    initials: str(p.initials, name.split(/\s+/).map(w => w[0]).join('').toUpperCase()),
    alias: str(p.alias, 'Mr. Automator'),
    brand: str(p.brand, 'MBANIFAWAZ™'),
    title: str(p.title, 'Senior Software Engineer'),
    titleLong: str(p.titleLong, 'Senior Full Stack Software Engineer'),
    status: str(p.status, 'Senior Software Engineer · ERP Squad Lead at Syarah'),
    availability: str(p.availability, 'Open to new opportunities'),
    available: p.available !== false,
    freelance: str(p.freelance, 'Available'),
    headline,
    roles: arr(p.roles, []).filter(Boolean).length ? p.roles.filter(Boolean) : ['Senior Full Stack Software Engineer'],
    intro: str(p.intro, 'Web platforms, backend services and APIs, apps for phone, watch and TV, AI assistants, games, and the DevOps to run them all.'),
    statement: str(p.statement, 'I take a system from idea to production and own it after launch: architecture, delivery, reviews and the late-night fix.'),
    now: str(p.now, ''),
    outside: str(p.outside, ''),
    summary: data.resume?.summary?.description || '',
    since,
    years: now.getFullYear() - since,
    birthDate: birthday ? `${birthday.getFullYear()}-${pad(birthday.getMonth() + 1)}-${pad(birthday.getDate())}` : '',
    birthday, // Date or null
    birthdayText: birthday ? `${birthday.getDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[birthday.getMonth()]} ${birthday.getFullYear()}` : '', // "4 Sep 1998"
    age,
    nationality: str(p.nationality, line(/^nationality/i)),
    location,
    city: str(p.city, location.split(',')[0].trim()),
    office: str(p.office, 'Hijaz Towers, Mecca St., Amman'),
    website,
    websiteLabel: website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''),
    degree: str(p.degree, data.resume?.education?.[0]?.degree || ''),
    email,
    phone,
    phoneDigits,
    phoneDisplay,
    whatsapp: waLink ? safeUrl(waLink.href) : phoneDigits ? `https://wa.me/${phoneDigits}` : '',
    cv: safeUrl(str(data.config?.cv_url, 'https://mrgiveitaway-tpk.github.io/C.V/')),
    contactNote: str(p.contactNote, 'A role, a freelance project or just a question. I reply fast.'),
    stats: arr(p.stats, []).filter(s => s && s.label).map(s => ({ label: String(s.label), value: Number(s.value) || 0 })),
    chips: arr(p.chips, []).map(c => (typeof c === 'string' ? { icon: '', text: c } : { icon: c.icon || '', text: c.text || '' })),
    impact: arr(p.impact, []).map(t => ({ icon: t.icon || '', title: t.title || '', text: t.text || '', wide: !!t.wide, code: arr(t.code, []), codeResult: t.codeResult || '' })),
    services: arr(p.services, []).map(s => ({ icon: s.icon || '', title: s.title || '', text: s.text || '' })),
    languages: arr(p.languages, []).map(l => ({ name: l.name || '', level: l.level || '', percent: Math.max(0, Math.min(100, Number(l.percent) || 0)) })),
    accomplishments: arr(p.accomplishments, []),
  };
}
