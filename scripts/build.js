// Step 3 — build the static website into /dist (deploy this folder to Vercel).
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import config from '../config.js';
import { ROOT, DIST, loadAllApps, writeFile, slugify, readJson, trendingCountries } from './lib.js';
import { templateContent } from './generate-content.js';

// Brand = name + domain ending (e.g. "ApkNest.app") so search results and
// visitors can tell this site apart from look-alike names on other domains.
const TLD = (() => { try { const h = new URL(config.site.url).hostname; return h.includes('example') ? '' : h.slice(h.lastIndexOf('.')); } catch { return ''; } })();
const BASE_NAME = config.site.name;
const S = { ...config.site, name: config.site.brand || BASE_NAME + TLD };
const LOGO = `<span class="logo-mark">▲</span><span>${BASE_NAME.replace(/[&<>"]/g, '')}${TLD ? `<span class="tld">${TLD}</span>` : ''}</span>`;
// Download buttons open in a new tab unless config says downloadLinksNewTab: false
const NEWTAB = config.downloadLinksNewTab === false ? '' : ' target="_blank"';
const YEAR = new Date().getFullYear();

// ── helpers ─────────────────────────────────────────────────
const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const abs = (p) => S.url.replace(/\/$/, '') + p;
const catBySlug = Object.fromEntries(config.categories.map((c) => [c.slug, c]));
const appUrl = (a) => `/app/${a.slug}/`;
const devUrl = (name) => `/developer/${slugify(name)}/`;
let BY_ID = new Map();
let DEV_COUNT = new Map();
const T = config.trending || { countries: {}, default: 'us' };
const ALL_CC = trendingCountries(T);
const CC_NAME = Object.fromEntries(ALL_CC.map((c) => [c.code, c.name]));
// Countries with chart data (pages are only built for these)
let LIVE_CC = [];
// Flag images (flag emojis don't display on Windows)
const flag = (cc, cls = 'flag') => `<img class="${cls}" src="/flags/${cc}.svg" alt="" width="20" height="15">`;
let TRENDING = { countries: {} };
const POP = (x, y) => (y.minInstalls || 0) - (x.minInstalls || 0);
// Trending list for a country: chart order, published apps only, topped up with
// globally popular apps of the same type so the list is never empty
function trendingFor(cc, type, apps, n = 24) {
  const ids = TRENDING.countries[cc]?.[type] || [];
  const list = ids.map((id) => BY_ID.get(id)).filter(Boolean);
  if (list.length < n) {
    const isGame = (a) => String(a.genreId || '').startsWith('GAME') || a.categories.some((c) => c.includes('games'));
    const seen = new Set(list.map((a) => a.appId));
    list.push(...apps.filter((a) => !seen.has(a.appId) && (type === 'games' ? isGame(a) : !isGame(a))).sort(POP).slice(0, n - list.length));
  }
  return list.slice(0, n);
}
const cardData = (a) => ({ s: a.slug, t: a.title, d: a.developer, i: iconOf(a, 128), r: a.score, v: a.version.length > 14 ? a.genre : 'v' + a.version });
const hasDevPage = (name) => (DEV_COUNT.get(slugify(name || '')) || 0) >= 2;

function img(url, size, mode = 's') {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('/')) return url;
  return url.includes('=') ? url : `${url}=${mode}${size}`;
}
const iconOf = (a, size = 128) => a.localIcon || img(a.icon, size);
const shotsOf = (a) => (a.localScreenshots?.length ? a.localScreenshots : a.screenshots.map((s) => img(s, 480, 'h')));

const stars = (score) => (score ? `<span class="stars" style="--r:${score}" role="img" aria-label="Rated ${score} out of 5"></span><b>${score}</b>` : '');
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fillUrl = (u, a) => u.replace('{id}', encodeURIComponent(a.appId)).replace('{q}', encodeURIComponent(a.title)).replace('{slug}', slugify(a.title));
// Verified link (from the fetch check) → fallback search if the app isn't there → URL pattern
function mirrorUrl(m, a) {
  const checked = m.key ? a.mirrorLinks?.[m.key] : undefined;
  if (typeof checked === 'string') return checked;
  if (checked === null && m.fallback) return fillUrl(m.fallback, a);
  return fillUrl(m.url, a);
}
const dlUrl = (a) => `/app/${a.slug}/download/`;
// Versioned asset links: every change to style.css/app.js gets a new URL,
// so browsers never keep using an old copy after an update.
const assetVer = (f) => { try { return crypto.createHash('md5').update(fs.readFileSync(path.join(ROOT, 'public', 'assets', f))).digest('hex').slice(0, 8); } catch { return '1'; } };
const JS_V = assetVer('app.js');
// Self-hosted font + the whole stylesheet inlined into each page: the page can
// draw immediately, with no extra connections (fastest on slow mobile networks).
const FONT_DIR = path.join(ROOT, 'node_modules', '@fontsource-variable', 'plus-jakarta-sans');
const HAS_FONT = fs.existsSync(path.join(FONT_DIR, 'wght.css'));
if (!HAS_FONT) console.warn('! Font package missing (run: npm install @fontsource-variable/plus-jakarta-sans) — using system font.');
const FONT_CSS = (() => {
  if (!HAS_FONT) return '';
  const css = fs.readFileSync(path.join(FONT_DIR, 'wght.css'), 'utf8');
  const ranges = {};
  for (const m of css.matchAll(/plus-jakarta-sans-(latin(?:-ext)?)-wght-normal\.woff2[\s\S]*?unicode-range:\s*([^;]+);/g)) ranges[m[1]] = m[2];
  return ['latin-ext', 'latin'].filter((k) => ranges[k]).map((k) =>
    `@font-face{font-family:'Plus Jakarta Sans';font-style:normal;font-display:optional;font-weight:200 800;src:url(/fonts/pjs-${k}.woff2) format('woff2');unicode-range:${ranges[k]}}`).join('');
})();
// keeps the space before ':' (in selectors "a :is(...)" differs from "a:is(...)")
const minifyCss = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/:\s+/g, ':').replace(/;}/g, '}').trim();
const INLINE_CSS = FONT_CSS + minifyCss(fs.readFileSync(path.join(ROOT, 'public', 'assets', 'style.css'), 'utf8'));
const PLAY_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M3.6 1.8 13.8 12 3.6 22.2c-.4-.2-.6-.6-.6-1.1V2.9c0-.5.2-.9.6-1.1Zm11.6 11.6 2.5 2.5-11 6.3 8.5-8.8Zm3.9-2.2c.8.5.8 1.6 0 2.1l-2.6 1.5-2.7-2.8 2.7-2.8 2.6 2ZM6.7 1.8l11 6.3-2.5 2.5-8.5-8.8Z"/></svg>`;

function ad(slot) {
  if (!S.adsenseClient) return '';
  return `<div class="ad"><ins class="adsbygoogle" style="display:block" data-ad-client="${S.adsenseClient}" data-ad-slot="${slot}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
}

// ── layout ──────────────────────────────────────────────────
function layout({ title, description, canonical, body, jsonld = [], image = '', noindex = false }) {
  const head = [
    S.adsenseClient && `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${S.adsenseClient}" crossorigin="anonymous"></script>`,
    S.gaId && `<script async src="https://www.googletagmanager.com/gtag/js?id=${S.gaId}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${S.gaId}');</script>`,
    ...jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`),
  ].filter(Boolean).join('\n');

  return `<!DOCTYPE html>
<html lang="${S.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">${noindex ? '\n<meta name="robots" content="noindex, follow">' : ''}
<link rel="canonical" href="${abs(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(canonical)}">
<meta property="og:site_name" content="${esc(S.name)}">
${image ? `<meta property="og:image" content="${esc(image.startsWith('/') ? abs(image) : image)}">` : ''}
<meta name="theme-color" content="#0b1220">
<meta name="color-scheme" content="light dark">
<script>try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
${HAS_FONT ? '<link rel="preload" href="/fonts/pjs-latin.woff2" as="font" type="font/woff2" crossorigin>' : ''}
<style>${INLINE_CSS}</style>
${head}
</head>
<body data-cc-live="${LIVE_CC.join(',')}" data-cc-default="${LIVE_CC.includes(T.default) ? T.default : LIVE_CC[0] || ''}">
<header class="top">
  <div class="wrap top-in">
    <a class="logo" href="/">${LOGO}</a>
    <form class="top-search" action="/search/" role="search">
      <input name="q" type="search" placeholder="Search apps & games…" aria-label="Search apps" autocomplete="off">
    </form>
    ${LIVE_CC.length ? `<a class="cc-btn" id="cc-btn" href="/trending/" title="Change country"><span class="cc-f">🌍</span><span class="cc-c">Country</span><span class="cc-v">▾</span></a>` : ''}
    <button class="theme-btn" id="theme-btn" aria-label="Switch dark / light mode" title="Dark / light mode"><span class="i-moon">🌙</span><span class="i-sun">☀️</span></button>
    <button class="menu-btn" aria-label="Menu" onclick="document.body.classList.toggle('nav-open')">☰</button>
  </div>
  <nav class="wrap nav">
    <a href="/trending/">🌍 Trending</a><a href="/latest/">🆕 Latest</a>${config.categories.map((c) => `<a href="/category/${c.slug}/">${c.icon} ${esc(c.name)}</a>`).join('')}
  </nav>
</header>
<main>
${body}
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <div>
      <a class="logo" href="/">${LOGO}</a>
      <p class="muted">${esc(S.tagline)}. We never host or modify app files — every download link goes to Google Play or a trusted mirror that verifies the developer's original signature.</p>
    </div>
    <div><h2 class="foot-h">Browse</h2>${config.categories.map((c) => `<a href="/category/${c.slug}/">${esc(c.name)}</a>`).join('')}</div>
    <div><h2 class="foot-h">Site</h2><a href="/latest/">Latest updates</a><a href="/about/">About</a><a href="/contact/">Contact</a><a href="/dmca/">DMCA / Removal</a><a href="/privacy/">Privacy Policy</a><a href="/terms-of-service/">Terms of Service</a><a href="/disclaimer/">Disclaimer</a></div>
  </div>
  <div class="wrap copy muted">© ${YEAR} ${esc(S.name)}. All app names, logos and trademarks belong to their respective owners.</div>
</footer>
<script src="/assets/app.js?v=${JS_V}" defer></script>
</body>
</html>`;
}

// ── components ──────────────────────────────────────────────
function card(a) {
  return `<a class="card" href="${appUrl(a)}" data-g="${esc(slugify(a.genre || 'other'))}" data-i="${a.minInstalls || 0}" data-r="${a.score || 0}" data-u="${esc(a.updated || '')}" data-n="${esc(a.title.toLowerCase())}">
  <img src="${esc(iconOf(a, 128))}" alt="${esc(a.title)} icon" loading="lazy" width="64" height="64">
  <span class="card-t">${esc(a.title)}</span>
  <span class="card-d">${esc(a.developer)}</span>
  <span class="card-m">${a.score ? `<span class="rt">★ ${a.score}</span>` : ''}<span>${esc(a.version.length > 14 ? a.genre : 'v' + a.version)}</span></span>
</a>`;
}
const grid = (apps) => `<div class="grid">${apps.map(card).join('')}</div>`;

// Sub-categories come from each app's Google Play genre (Racing, Puzzle, Tools…)
const SUB_MIN = config.subcategoryMinApps ?? 3;
// Thin list pages stay visible to visitors but are kept out of Google, so it spends its crawl on app pages.
const SUB_INDEX_MIN = config.seo?.subcategoryIndexMinApps ?? 8;
const DEV_INDEX_MIN = config.seo?.developerIndexMinApps ?? 5;
function genresOf(cat, apps) {
  const m = new Map();
  for (const a of apps) {
    if (!a.categories.includes(cat.slug) || !a.genre) continue;
    const k = slugify(a.genre);
    if (!m.has(k)) m.set(k, { slug: k, name: a.genre, count: 0 });
    m.get(k).count++;
  }
  return [...m.values()].sort((x, y) => y.count - x.count);
}
// A sub-category gets its own indexable page once it has SUB_MIN apps
const subUrl = (cat, g) => (g.count >= SUB_MIN ? `/category/${cat.slug}/${g.slug}/` : `/category/${cat.slug}/?sub=${g.slug}`);

function filterBar(cat, genres, active = '') {
  return `<div class="filters" data-cat="${cat.slug}">
  <div class="sub-chips">
    <a class="sub ${active ? '' : 'on'}" href="/category/${cat.slug}/" data-sub="">All</a>
    ${genres.map((g) => `<a class="sub ${active === g.slug ? 'on' : ''}" href="${subUrl(cat, g)}" data-sub="${g.slug}">${esc(g.name)} <span>${g.count}</span></a>`).join('')}
  </div>
  <label class="sort">Sort by
    <select id="sort">
      <option value="i">Most popular</option>
      <option value="r">Top rated</option>
      <option value="u">Recently updated</option>
      <option value="n">Name A–Z</option>
    </select>
  </label>
</div>`;
}
const filteredGrid = (list) => `${grid(list)}<p class="f-empty muted" hidden>No apps match this filter yet.</p><div class="more-wrap"><button class="more" hidden>Load more</button></div>`;
const crumbs = (items) =>
  `<nav class="crumbs wrap" aria-label="Breadcrumb">${items.map(([n, u], i) => (i < items.length - 1 ? `<a href="${u}">${esc(n)}</a><span>›</span>` : `<span>${esc(n)}</span>`)).join('')}</nav>`;
const crumbsLd = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(u) })),
});

function installSteps(a) {
  const mirror = config.mirrors[0];
  const tabs = [
    {
      id: 'phone', label: '📱 Phone & Tablet',
      steps: [
        ['Easiest way', `Tap <b>Get it on Google Play</b> above and install as usual. Use the APK method below only if Play Store isn't available or the app isn't offered in your country.`],
        ['Download the APK', `Tap one of the mirror buttons (for example ${esc(mirror.name)}) and download the latest <b>${esc(a.title)}</b> APK. Pick the variant that matches your phone (arm64-v8a for most phones made after 2017).`],
        ['Allow installs from your browser', `Open <b>Settings → Apps → Special app access → Install unknown apps</b>, choose your browser (Chrome) and turn on <b>Allow from this source</b>.`],
        ['Install', `Open the downloaded file from your notifications or the <b>Downloads</b> folder and tap <b>Install</b>.`],
        ['Turn the setting back off', `For safety, switch <b>Install unknown apps</b> off again for your browser once the app is installed.`],
      ],
    },
    {
      id: 'huawei', label: '🛡️ Huawei / No Play Store',
      steps: [
        ['Download the APK', `Open your phone's browser, tap a mirror button above and download the original ${esc(a.title)} APK.`],
        ['Allow external sources', `Go to <b>Settings → Security → More settings → Install apps from external sources</b> and allow your browser or File Manager.`],
        ['Install', `Open <b>Files → Downloads</b>, tap the APK and choose <b>Install</b>. If a security scan warning appears, choose <b>Continue installation</b>.`],
        ['If the app won\'t sign in', `Some apps need Google Play Services for login, maps or notifications. On phones without them, try signing in with email/phone number instead of a Google account. Features that depend on Google services may not work.`],
      ],
    },
    {
      id: 'tv', label: '📺 Android TV / Fire TV',
      steps: [
        ['Check the store first', `On Android TV / Google TV, search for ${esc(a.title)} in the Play Store on your TV. On Fire TV, check the Amazon Appstore.`],
        ['Install the Downloader app', `If it isn't there, install the free <b>Downloader</b> app (by AFTVnews) from your TV's app store.`],
        ['Allow unknown apps', `<b>Fire TV:</b> Settings → My Fire TV → About → click your device name 7 times to unlock Developer Options, then Developer Options → Install unknown apps → turn on Downloader.<br><b>Android TV:</b> Settings → Device Preferences → Security & restrictions → Unknown sources → turn on Downloader.`],
        ['Download and install', `Open Downloader, enter the address of this page (<code>${esc(abs(appUrl(a)))}</code>), use a mirror link to get the APK, then press <b>Install</b>.`],
        ['Use a mouse-friendly remote', `Phone apps that weren't made for TV may need a mouse toggle or a remote app to navigate.`],
      ],
    },
  ];
  const first = a.categories.includes('android-tv') ? 'tv' : a.categories.includes('no-play-store') ? 'huawei' : 'phone';
  return `<div class="tabs">
  ${tabs.map((t) => `<input type="radio" name="inst" id="t-${t.id}" ${t.id === first ? 'checked' : ''}><label for="t-${t.id}">${t.label}</label>`).join('')}
  ${tabs.map((t) => `<ol class="steps p-${t.id}">${t.steps.map(([h, p]) => `<li><b>${h}</b><p>${p}</p></li>`).join('')}</ol>`).join('')}
</div>`;
}

// ── your own games: auto-scrolling strip ────────────────────
function featuredStrip() {
  const F = config.featured;
  if (!F?.apps?.length) return '';
  const items = F.apps.map((f) => {
    if (typeof f === 'string') {
      const a = BY_ID.get(f);
      return a && { title: a.title, icon: iconOf(a, 128), url: appUrl(a), meta: [a.genre, a.score ? '★ ' + a.score : ''].filter(Boolean).join(' · '), cta: 'Play free', ext: false };
    }
    return f?.title && { title: f.title, icon: f.icon || '/assets/favicon.svg', url: f.url || '#', meta: f.meta || 'Free game', cta: f.cta || (f.url ? 'Play free' : 'Soon'), ext: /^https?:/.test(f.url || '') };
  }).filter(Boolean);
  if (!items.length) return '';
  // repeat the games so the strip is always full, then double it for a seamless loop
  const set = [];
  while (set.length < 10) set.push(...items);
  const item = (g, hidden) => `<a class="fs-item" href="${esc(g.url)}"${g.ext ? ' target="_blank" rel="noopener"' : ''}${hidden ? ' aria-hidden="true" tabindex="-1"' : ''}>
    <img src="${esc(g.icon)}" alt="${hidden ? '' : esc(g.title) + ' logo'}" width="64" height="64" loading="lazy"><span><b>${esc(g.title)}</b><small>${esc(g.meta)}</small></span><em>${esc(g.cta)}</em></a>`;
  return `<section class="wrap block feat-strip" aria-label="${esc(F.title)}">
  <div class="block-h"><div><h2>${esc(F.title)}</h2>${F.subtitle ? `<p class="muted fs-sub">${esc(F.subtitle)}</p>` : ''}</div></div>
  <div class="fs-viewport"><div class="fs-track" style="--n:${set.length}">
    ${set.map((g, i) => item(g, i >= items.length)).join('')}${set.map((g) => item(g, true)).join('')}
  </div></div>
</section>`;
}

// ── trust check + comparison ───────────────────────────────
const daysSince = (d) => (d ? Math.floor((Date.now() - Date.parse(d)) / 86400000) : null);
function trustCheck(a) {
  const age = daysSince(a.updated);
  const items = [];
  const add = (ok, text) => items.push({ ok, text });
  add(true, `Original app by <b>${esc(a.developer)}</b> — we never link to modified versions`);
  if (a.region) add(true, `Listed on Google Play (in ${esc(CC_NAME[a.region] || a.region.toUpperCase())})`);
  else add(true, 'Listed on Google Play');
  if (a.minInstalls >= 1e6) add(true, `Used by <b>${esc(a.installs)}</b> people`);
  else if (a.minInstalls >= 1e4) add(null, `${esc(a.installs)} installs — smaller but established`);
  else add(false, `Only ${esc(a.installs || 'a few')} installs — newer or niche app`);
  if (a.score >= 4) add(true, `Rated <b>${a.score}/5</b> by ${a.ratings.toLocaleString('en')} users`);
  else if (a.score >= 3.5) add(null, `Rated ${a.score}/5 — mixed reviews`);
  else if (a.score) add(false, `Rated ${a.score}/5 — read reviews before installing`);
  if (age !== null) {
    if (age <= 180) add(true, `Updated ${age <= 1 ? 'today' : `${age} days ago`}`);
    else if (age <= 365) add(null, `Last updated ${Math.round(age / 30)} months ago`);
    else add(false, `Not updated for over ${Math.floor(age / 365)} year${age >= 730 ? 's' : ''} — may not work on new Android versions`);
  }
  add(a.adSupported ? null : true, a.adSupported ? 'Contains ads' : 'No ads listed');
  add(a.offersIAP ? null : true, a.offersIAP ? 'Free, with optional in-app purchases' : 'Completely free — no in-app purchases');
  const bad = items.filter((i) => i.ok === false).length;
  const verdict = bad === 0 ? ['good', 'Looks trustworthy'] : bad === 1 ? ['mid', 'Mostly fine — check the note below'] : ['low', 'Be careful — read the notes below'];
  return `<section class="trust-box t-${verdict[0]}" id="trust"><div class="trust-h"><h2>🛡️ Trust check</h2><span class="verdict">${verdict[1]}</span></div>
  <ul>${items.map((i) => `<li class="${i.ok === true ? 'ok' : i.ok === false ? 'bad' : 'mid'}">${i.text}</li>`).join('')}</ul>
  <p class="muted small">Based on Google Play information, checked ${fmtDate(a.fetchedAt || a.updated)}. This is not a virus scan — always install the original APK from a trusted source.</p></section>`;
}

function compareTable(a, others) {
  const rows = [a, ...others].slice(0, 5);
  if (rows.length < 3) return '';
  const age = (x) => { const d = daysSince(x.updated); return d === null ? '—' : d <= 30 ? 'This month' : d <= 365 ? `${Math.round(d / 30)} mo ago` : `${Math.floor(d / 365)} yr+ ago`; };
  return `<section id="compare"><h2>${esc(a.title)} vs alternatives</h2>
  <div class="tbl-wrap"><table class="tbl cmp"><thead><tr><th>App</th><th>Rating</th><th>Installs</th><th>Updated</th><th>Needs</th><th>Ads</th></tr></thead><tbody>
  ${rows.map((x, i) => `<tr${i === 0 ? ' class="me"' : ''}><td><a href="${appUrl(x)}"><img src="${esc(iconOf(x, 64))}" alt="" width="28" height="28" loading="lazy">${esc(x.title)}</a></td><td>${x.score ? '★ ' + x.score : '—'}</td><td>${esc(x.installs || '—')}</td><td>${age(x)}</td><td>Android ${esc(String(x.androidVersion).replace(' and up', '+'))}</td><td>${x.adSupported ? 'Yes' : 'No'}</td></tr>`).join('')}
  </tbody></table></div></section>`;
}

// ── app page ────────────────────────────────────────────────
function appPage(a, all) {
  const c = a.content;
  const cats = a.categories.map((s) => catBySlug[s]).filter(Boolean);
  const primary = cats[0];
  const isTv = a.categories.includes('android-tv');
  const fromPlay = (a.similarIds || []).map((id) => BY_ID.get(id)).filter(Boolean);
  const byPop = (x, y) => (y.minInstalls || 0) - (x.minInstalls || 0);
  const sameGenre = all.filter((x) => x.genre === a.genre && x.categories.includes(primary?.slug)).sort(byPop);
  const sameCat = all.filter((x) => x.categories.includes(primary?.slug)).sort(byPop);
  const moreFromDev = all.filter((x) => x.developer === a.developer && x.appId !== a.appId).sort(byPop).slice(0, 4);
  const devIds = new Set(moreFromDev.map((x) => x.appId));
  const related = [...new Map([...fromPlay, ...sameGenre, ...sameCat].filter((x) => x.appId !== a.appId && !devIds.has(x.appId)).map((x) => [x.appId, x])).values()].slice(0, 8);

  // "What's new" always reflects the latest version, even before content is refreshed
  const whatsNew = c.forVersion && c.forVersion !== a.version ? (a.recentChanges || '').split('\n')[0].slice(0, 300) : c.whatsNew;
  const shareText = encodeURIComponent(`${a.title} APK – ${abs(appUrl(a))}`);
  const shots = shotsOf(a);
  const g = primary && a.genre ? genresOf(primary, all).find((x) => x.slug === slugify(a.genre)) : null;
  const crumbItems = [['Home', '/'], ...(primary ? [[primary.name, `/category/${primary.slug}/`]] : []),
    ...(g && g.count >= SUB_MIN ? [[g.name, subUrl(primary, g)]] : []), [a.title, appUrl(a)]];

  const facts = [
    ['Version', a.version], ['Updated', fmtDate(a.updated)], ['Requires', `Android ${a.androidVersion}`],
    ['Installs', a.installs || '—'], ['Developer', a.developer], ['Price', 'Free'],
  ];
  const compat = [
    ['Minimum Android', `Android ${a.androidVersion}`],
    ['Phones & tablets', '✅ Supported'],
    ['Android TV / Google TV', isTv ? '✅ Listed as TV-friendly' : '⚠️ Phone app — may need a mouse toggle'],
    ['Fire TV / Fire tablets', isTv ? '✅ Install via Downloader (see steps)' : '⚠️ Sideload — not optimised for TV'],
    ['Huawei / no Google Play', '⚠️ Installs fine; features needing Google sign-in or Play Services may not work'],
    ['Chromebook', '✅ Via Google Play'],
    ['Content rating', a.contentRating || '—'],
    ['Ads / In-app purchases', `${a.adSupported ? 'Contains ads' : 'No ads listed'} · ${a.offersIAP ? 'Has in-app purchases' : 'No in-app purchases'}`],
    ...(a.region ? [['Region', `Only on Google Play in ${CC_NAME[a.region] || a.region.toUpperCase()} — use the APK from a mirror in other countries`]] : []),
    ['Package name', `<code>${esc(a.appId)}</code>`],
  ];

  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'SoftwareApplication',
      name: a.title, operatingSystem: 'ANDROID', applicationCategory: a.categories.some((s) => s.includes('game')) ? 'GameApplication' : 'MobileApplication',
      softwareVersion: a.version, datePublished: a.released || undefined, dateModified: a.updated || undefined,
      author: { '@type': 'Organization', name: a.developer }, image: iconOf(a, 256),
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      ...(a.score && a.ratings ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: a.score, ratingCount: a.ratings, bestRating: 5 } } : {}),
    },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: c.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    crumbsLd(crumbItems),
  ];

  const body = `
${crumbs(crumbItems)}
<section class="wrap app-head">
  <img class="app-icon" src="${esc(iconOf(a, 256))}" alt="${esc(a.title)} logo" width="112" height="112">
  <div class="app-id">
    <h1>${esc(a.title)} <span class="ver">APK ${esc(a.version.length < 20 ? a.version : '')}</span></h1>
    <p class="dev">${hasDevPage(a.developer) ? `<a href="${devUrl(a.developer)}">${esc(a.developer)}</a>` : esc(a.developer)} · ${esc(a.genre || '')}</p>
    <div class="rating">${stars(a.score)} <span class="muted">${a.ratings ? a.ratings.toLocaleString('en') + ' ratings' : ''}</span></div>
    <div class="chips">${cats.map((k) => `<a class="chip" href="/category/${k.slug}/">${k.icon} ${esc(k.name)}</a>`).join('')}<span class="chip ok">✔ Original &amp; unmodified</span></div>
  </div>
</section>

<div class="wrap app-layout">
<article class="app-main">
  <section class="dl-box" id="download">
    <div class="dl-head"><h2>Download ${esc(a.title)}</h2><span class="muted">Latest version ${esc(a.version)} · ${fmtDate(a.updated)}</span></div>
    <p class="noplay-note" hidden>📵 No Google Play on this device? Tap <b>Download APK</b> to get the original file from a trusted mirror.</p>
    <a class="btn-apk" href="${dlUrl(a)}"${NEWTAB}>⬇ Download APK <small>v${esc(a.version.length < 20 ? a.version : 'latest')} · Original</small></a>
    <a class="btn-play" href="${esc(a.playUrl)}"${NEWTAB} rel="nofollow noopener">${PLAY_SVG}<span><small>GET IT ON</small>Google Play</span></a>
    <p class="dl-note">🔒 ${esc(S.name)} doesn't host files. Download links go to Google Play or trusted mirrors that verify the APK is signed by ${esc(a.developer)}. Avoid "mod" or "unlocked" versions — they often contain malware.</p>
  </section>

  ${trustCheck(a)}

  ${ad('1111111111')}

  ${shots.length ? `<section><h2>Screenshots</h2><div class="shots">${shots.map((s, i) => `<img src="${esc(s)}" alt="${esc(a.title)} screenshot ${i + 1}" loading="lazy" data-full="${esc(s)}">`).join('')}</div></section>` : ''}

  <section><h2>About ${esc(a.title)}</h2>${c.intro.map((p) => `<p>${esc(p)}</p>`).join('')}</section>

  <section><h2>Key features</h2><div class="feat">${c.keyFeatures.map((f) => `<div><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></div>`).join('')}</div></section>

  <section><h2>Benefits</h2><ul class="ticks">${c.benefits.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></section>

  <section><h2>What you can use it for</h2><div class="uses">${c.useCases.map((u) => `<div><h3>${esc(u.title)}</h3><p>${esc(u.text)}</p></div>`).join('')}</div></section>

  <section class="pc"><div><h2>👍 Pros</h2><ul>${c.pros.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div><div><h2>👎 Cons</h2><ul>${c.cons.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div></section>

  ${ad('2222222222')}

  ${compareTable(a, related)}

  <section id="compatibility"><h2>Compatibility &amp; requirements</h2><table class="tbl">${compat.map(([k, v]) => `<tr><th>${k}</th><td>${k === 'Package name' ? v : esc(v)}</td></tr>`).join('')}</table></section>

  <section id="install"><h2>How to install ${esc(a.title)} APK</h2>${installSteps(a)}</section>

  <section id="versions"><h2>Version history</h2>
    ${whatsNew ? `<p class="new"><b>What's new in ${esc(a.version)}:</b> ${esc(whatsNew)}</p>` : ''}
    <table class="tbl ver-tbl"><thead><tr><th>Version</th><th>Released</th><th>Changes</th><th>APK</th></tr></thead><tbody>
    ${a.versionHistory.map((v, i) => `<tr><td><b>${esc(v.version)}</b>${i === 0 ? ' <span class="tag">Latest</span>' : ''}</td><td>${fmtDate(v.date)}</td><td>${esc((v.changes || '—').slice(0, 220))}</td><td><a href="${dlUrl(a)}"${NEWTAB}>Download</a></td></tr>`).join('')}
    </tbody></table>
    <p class="muted small">Older versions are available from ${esc(config.mirrors[0].name)}. Installing an older version may require uninstalling the current one first.</p>
  </section>

  <section id="faq"><h2>Frequently asked questions</h2>${c.faqs.map((f, i) => `<details ${i === 0 ? 'open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>
</article>

<aside class="app-side">
  <div class="side-box"><h3>App info</h3><dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}${a.fetchedAt ? `<dt>Last checked</dt><dd>${fmtDate(a.fetchedAt)}</dd>` : ''}</dl>
  <a class="btn-side" href="${dlUrl(a)}"${NEWTAB}>⬇ Download APK</a>
  <div class="share"><span>Share:</span>
    <a class="sh wa" href="https://wa.me/?text=${shareText}" target="_blank" rel="noopener nofollow" aria-label="Share on WhatsApp">WhatsApp</a>
    <a class="sh fb" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(abs(appUrl(a)))}" target="_blank" rel="noopener nofollow" aria-label="Share on Facebook">Facebook</a>
    <a class="sh tg" href="https://t.me/share/url?url=${encodeURIComponent(abs(appUrl(a)))}&text=${encodeURIComponent(a.title + ' APK')}" target="_blank" rel="noopener nofollow" aria-label="Share on Telegram">Telegram</a>
    <button class="sh cp" data-copy="${esc(abs(appUrl(a)))}">Copy link</button>
  </div>
  <a class="report" href="mailto:${esc(S.contactEmail)}?subject=${encodeURIComponent('Problem with ' + a.title + ' (' + a.appId + ')')}">⚑ Report a broken link or problem</a></div>
  ${moreFromDev.length ? `<div class="side-box"><h3>More from ${esc(a.developer)}</h3>${moreFromDev.map((r) => `<a class="mini" href="${appUrl(r)}"><img src="${esc(iconOf(r, 96))}" alt="" loading="lazy" width="44" height="44"><span><b>${esc(r.title)}</b><small>${r.score ? '★ ' + r.score + ' · ' : ''}${esc(r.genre || '')}</small></span></a>`).join('')}${hasDevPage(a.developer) ? `<a class="see-dev" href="${devUrl(a.developer)}">All apps by ${esc(a.developer)} →</a>` : ''}</div>` : ''}
  ${ad('3333333333')}
  ${related.length ? `<div class="side-box"><h3>Similar apps</h3>${related.map((r) => `<a class="mini" href="${appUrl(r)}"><img src="${esc(iconOf(r, 96))}" alt="" loading="lazy" width="44" height="44"><span><b>${esc(r.title)}</b><small>${r.score ? '★ ' + r.score + ' · ' : ''}${esc(r.developer)}</small></span></a>`).join('')}</div>` : ''}
</aside>
</div>`;

  return layout({
    title: c.seoTitle || `${a.title} APK – Free Download`,
    description: c.metaDescription,
    canonical: appUrl(a),
    image: iconOf(a, 512),
    jsonld: ld,
    body,
  });
}

// ── download page (countdown + ad, then mirror links) ─────
function downloadPage(a) {
  const items = [['Home', '/'], [a.title, appUrl(a)], ['Download', dlUrl(a)]];
  const secs = config.downloadPage?.countdown ?? 8;
  const body = `${crumbs(items)}
<section class="wrap dl-page">
  <div class="dl-card">
    <img class="app-icon" src="${esc(iconOf(a, 256))}" alt="${esc(a.title)} logo" width="96" height="96">
    <h1>Download ${esc(a.title)} APK</h1>
    <p class="muted">Version ${esc(a.version)} · Android ${esc(a.androidVersion)} · ${esc(a.developer)}</p>

    <div id="dl-wait" class="dl-wait" data-seconds="${secs}">
      <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle class="prog" cx="60" cy="60" r="52"/></svg><span id="dl-count">${secs}</span></div>
      <p>Preparing safe download links…</p>
    </div>

    ${ad('5555555555')}

    <div id="dl-links" class="dl-links" hidden>
      <p class="ready">✅ Your download links are ready</p>
      <p class="noplay-note" hidden>📵 Your device doesn't seem to have Google Play. Download the APK from one of these trusted mirrors, then follow the <a href="${appUrl(a)}#install">install steps</a>.</p>
      <a class="btn-play" href="${esc(a.playUrl)}"${NEWTAB} rel="nofollow noopener">${PLAY_SVG}<span><small>RECOMMENDED · GET IT ON</small>Google Play</span></a>
      <p class="dl-or">or get the original APK from a trusted mirror</p>
      <div class="mirrors">
        ${config.mirrors.map((m) => `<a class="btn-mirror" href="${esc(mirrorUrl(m, a))}"${NEWTAB} rel="nofollow noopener">⬇ ${esc(m.name)}</a>`).join('')}
      </div>
    </div>
    <noscript><style>.dl-wait{display:none}.dl-links{display:block!important}</style></noscript>
  </div>

  <div class="dl-tips">
    <h2>Before you install</h2>
    <ul class="ticks">
      <li>Only install the <b>original</b> APK. Skip anything labelled "mod", "unlocked" or "premium" — these often hide malware.</li>
      <li>Check that the developer shown on the mirror is <b>${esc(a.developer)}</b>.</li>
      <li>Your device needs <b>Android ${esc(a.androidVersion)}</b>.</li>
      <li>Not sure how to install? <a href="${appUrl(a)}#install">See the step-by-step guide</a> for phones, Huawei and Android TV.</li>
    </ul>
    <p class="dl-note">🔒 ${esc(S.name)} doesn't host files. Every mirror listed verifies that the APK is signed by its original developer.</p>
  </div>
  ${ad('6666666666')}
  <p class="center"><a href="${appUrl(a)}">← Back to ${esc(a.title)} details</a></p>
</section>`;
  return layout({
    title: `Download ${a.title} APK ${a.version.length < 20 ? a.version : ''} | ${S.name}`.replace(/\s+/g, ' '),
    description: `Download links for the original ${a.title} APK.`,
    canonical: dlUrl(a), body, noindex: true,
  });
}

// ── category, home, search, static pages ────────────────────
function categoryPages(cat, apps) {
  const list = apps.filter((a) => a.categories.includes(cat.slug)).sort((x, y) => (y.minInstalls || 0) - (x.minInstalls || 0));
  const genres = genresOf(cat, apps);
  const base = [['Home', '/'], [cat.name, `/category/${cat.slug}/`]];

  // main category page (all apps, filter chips + sort + load more)
  writeFile(`category/${cat.slug}/index.html`, layout({
    title: `${cat.name} APK Downloads | ${S.name}`,
    description: cat.description, canonical: `/category/${cat.slug}/`, jsonld: [crumbsLd(base)],
    body: `${crumbs(base)}
<section class="wrap cat-head"><span class="cat-ico">${cat.icon}</span><div><h1>${esc(cat.name)}</h1><p class="muted">${esc(cat.description)} <b>${list.length}</b> apps.</p></div></section>
${featuredStrip()}
<section class="wrap">${filterBar(cat, genres)}${filteredGrid(list)}</section>`,
  }));

  // sub-category pages, e.g. /category/games/racing/
  let subs = 0;
  for (const g of genres.filter((x) => x.count >= SUB_MIN)) {
    const items = [...base, [g.name, `/category/${cat.slug}/${g.slug}/`]];
    const sub = list.filter((a) => slugify(a.genre || '') === g.slug);
    const desc = `Download original ${g.name} APKs from ${cat.name}: ${sub.slice(0, 3).map((a) => a.title).join(', ')} and more, with install guides and version history.`;
    writeFile(`category/${cat.slug}/${g.slug}/index.html`, layout({
      title: `${g.name} – ${cat.name} APK Downloads | ${S.name}`, description: desc,
      canonical: `/category/${cat.slug}/${g.slug}/`, jsonld: [crumbsLd(items)], noindex: g.count < SUB_INDEX_MIN,
      body: `${crumbs(items)}
<section class="wrap cat-head"><span class="cat-ico">${cat.icon}</span><div><h1>${esc(g.name)} <span class="muted h-sub">in ${esc(cat.name)}</span></h1><p class="muted">${esc(desc)}</p></div></section>
${featuredStrip()}
<section class="wrap">${filterBar(cat, genres, g.slug)}${filteredGrid(sub)}</section>`,
    }));
    subs++;
  }
  return `${list.length} apps/${subs} subs`;
}

function homePage(apps) {
  const byInstalls = (slug) => apps.filter((a) => a.categories.includes(slug)).sort((x, y) => (y.minInstalls || 0) - (x.minInstalls || 0)).slice(0, 12);
  const recent = [...apps].sort((x, y) => (y.updated || '').localeCompare(x.updated || '')).slice(0, 12);
  const topRated = apps.filter((a) => a.score && a.ratings >= 1000).sort((x, y) => y.score - x.score || y.ratings - x.ratings).slice(0, 12);
  const body = `
<section class="hero">
  <div class="wrap hero-in">
    <h1>Original Android apps.<br><span>Every device. No mods.</span></h1>
    <p>Find the official APK for your phone, Huawei device, Android TV or Fire Stick — with install guides, requirements and full version history.</p>
    <form class="hero-search" action="/search/" role="search"><input name="q" type="search" placeholder="Search ${apps.length.toLocaleString('en')}+ apps and games…" aria-label="Search" autocomplete="off"><button>Search</button></form>
    <div class="trust"><span>✔ Original, signed APKs</span><span>✔ No modified files</span><span>✔ Updated daily</span></div>
  </div>
</section>
${trendingSection(apps)}
${featuredStrip()}
${ad('4444444444')}
<section class="wrap block"><div class="block-h"><h2>🆕 Recently updated</h2><a href="/latest/">See all →</a></div>${grid(recent)}</section>
${topRated.length >= 6 ? `<section class="wrap block"><div class="block-h"><h2>⭐ Top rated</h2></div>${grid(topRated)}</section>` : ''}
${config.categories.map((c) => {
  const list = byInstalls(c.slug);
  const subs = genresOf(c, apps).slice(0, 8);
  return list.length ? `<section class="wrap block"><div class="block-h"><h2>${c.icon} ${esc(c.name)}</h2><a href="/category/${c.slug}/">See all →</a></div>
<div class="sub-chips home-subs">${subs.map((g) => `<a class="sub" href="${subUrl(c, g)}">${esc(g.name)}</a>`).join('')}</div>${grid(list)}</section>` : '';
}).join('')}
<section class="wrap block why">
  <h2>Why download from ${esc(S.name)}?</h2>
  <div class="why-g">
    <div><b>🔒 Safe by design</b><p>We never host or change app files. Every link goes to Google Play or a mirror that checks the developer's signature.</p></div>
    <div><b>📺 Guides for every device</b><p>Step-by-step install help for phones, Huawei, Android TV and Fire TV Stick.</p></div>
    <div><b>🕑 Full version history</b><p>See what changed in each update and roll back if a new version breaks something.</p></div>
    <div><b>⚡ Updated daily</b><p>New versions are detected automatically, so you always see the latest release.</p></div>
    <div><b>🚫 No mods, ever</b><p>No "premium unlocked", cracked or hacked apps — those are where most Android malware hides.</p></div>
    <div><b>✅ Trust check on every app</b><p>See who made it, how many people use it, how recently it was updated and what it costs — before you install.</p></div>
  </div>
</section>`;
  writeFile('index.html', layout({
    title: `${S.name} – ${S.tagline}`,
    description: `Download original Android APKs for phones, Huawei devices, Android TV and Fire TV. Install guides, requirements, version history and FAQs for ${apps.length}+ free apps and games.`,
    canonical: '/', body,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Organization', name: S.name, url: abs('/'), logo: abs('/icon-512.png') }, { '@context': 'https://schema.org', '@type': 'WebSite', name: S.name, url: abs('/'), potentialAction: { '@type': 'SearchAction', target: abs('/search/?q={q}'), 'query-input': 'required name=q' } }],
  }));
}

function searchPage(apps) {
  writeFile('search-index.json', JSON.stringify(apps.map((a) => ({ t: a.title, d: a.developer, s: a.slug, i: iconOf(a, 96), r: a.score, g: a.genre, c: a.categories, p: a.appId, n: a.minInstalls || 0 }))));
  writeFile('search/index.html', layout({
    title: `Search | ${S.name}`, description: `Search free Android apps and games on ${S.name}.`, canonical: '/search/',
    body: `<section class="wrap block"><h1>Search</h1><form class="hero-search s-page" onsubmit="return false"><input id="q" type="search" placeholder="Type an app or game name…" autofocus></form>
<div class="filters s-filters">
  <label class="sort">Category <select id="f-cat"><option value="">All categories</option>${config.categories.map((c) => `<option value="${c.slug}">${esc(c.name)}</option>`).join('')}</select></label>
  <label class="sort">Sub-category <select id="f-sub"><option value="">All</option>${[...new Set(apps.map((a) => a.genre).filter(Boolean))].sort().map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select></label>
  <label class="sort">Sort <select id="f-sort"><option value="rel">Best match</option><option value="r">Top rated</option><option value="i">Most popular</option></select></label>
</div><p id="s-count" class="muted"></p><div id="s-results" class="grid"></div></section>`,
  }));
}

function trendingSection(apps) {
  if (!LIVE_CC.length) return '';
  const cc = LIVE_CC.includes(T.default) ? T.default : LIVE_CC[0];
  return `<section class="wrap block trend" id="trending">
  <div class="block-h trend-h">
    <h2>🔥 Trending in <span id="tr-name">${flag(cc)} ${esc(CC_NAME[cc])}</span></h2>
    <div class="trend-ctl">
      <div class="seg"><button class="on" data-type="games">Games</button><button data-type="apps">Apps</button></div>
      <a class="tr-change" href="/trending/">Change country</a>
      <button class="tr-reset" id="tr-reset" hidden>Reset to my location</button>
    </div>
  </div>
  <div id="tr-grid">${grid(trendingFor(cc, 'games', apps, 12))}</div>
  <p class="trend-more"><a id="tr-link" href="/trending/${cc}/">See the full chart →</a></p>
</section>`;
}

function trendingPages(apps) {
  const codes = LIVE_CC;
  if (!codes.length) return [];
  const daily = (T.daily || []).filter((c) => codes.includes(c));
  const urls = ['/trending/'];
  for (const cc of codes) {
    const name = CC_NAME[cc];
    const date = TRENDING.countries[cc]?.date || TRENDING.date;
    const games = trendingFor(cc, 'games', apps), appsList = trendingFor(cc, 'apps', apps);
    // small JSON for the homepage country switcher
    writeFile(`trending/${cc}.json`, JSON.stringify({ name, cc, games: games.slice(0, 12).map(cardData), apps: appsList.slice(0, 12).map(cardData) }));
    const items = [['Home', '/'], ['Trending', '/trending/'], [name, `/trending/${cc}/`]];
    writeFile(`trending/${cc}/index.html`, layout({
      title: `Trending Apps & Games in ${name} Today – APK Downloads | ${S.name}`,
      description: `Top free Android games and apps trending on Google Play in ${name} right now: ${games.slice(0, 3).map((a) => a.title).join(', ')} and more. Updated daily.`,
      canonical: `/trending/${cc}/`, jsonld: [crumbsLd(items)],
      body: `${crumbs(items)}
<section class="wrap cat-head"><span class="cat-ico">${flag(cc, 'flag-lg')}</span><div><h1>Trending in ${esc(name)}</h1>
  <div class="home-cc" id="home-cc" data-cc="${cc}">
    <button class="set-home">⭐ Show ${esc(name)} on my homepage</button>
    <span class="is-home" hidden>✓ ${esc(name)} is shown on your homepage · <button class="reset-home">Reset to my location</button></span>
  </div><p class="muted">The most popular free games and apps on Google Play in ${esc(name)}, ${daily.includes(cc) ? 'updated daily' : 'updated every few days'}${date ? ` (last update ${fmtDate(date)})` : ''}.</p></div></section>
${featuredStrip()}
<section class="wrap"><div class="tabs latest-tabs">
  <input type="radio" name="tc" id="lt-u" checked><label for="lt-u">🎮 Top games</label>
  <input type="radio" name="tc" id="lt-a"><label for="lt-a">📱 Top apps</label>
  <div class="lt-p p-u">${rankedGrid(games)}</div>
  <div class="lt-p p-a">${rankedGrid(appsList)}</div>
</div>
<div class="cc-list"><h2>Other countries</h2>${[...daily, ...codes.filter((k) => !daily.includes(k))].filter((k) => k !== cc).slice(0, 40).map((k) => `<a class="sub" href="/trending/${k}/">${flag(k)} ${esc(CC_NAME[k])}</a>`).join('')}<a class="sub" href="/trending/">All countries →</a></div>
</section>`,
    }));
    urls.push(`/trending/${cc}/`);
  }
  const items = [['Home', '/'], ['Trending', '/trending/']];
  writeFile('trending/index.html', layout({
    title: `Trending Android Apps & Games by Country | ${S.name}`,
    description: `See which free Android apps and games are trending on Google Play in ${codes.length} countries, updated daily.`,
    canonical: '/trending/', jsonld: [crumbsLd(items)],
    body: `${crumbs(items)}
<section class="wrap cat-head"><span class="cat-ico">🌍</span><div><h1>Trending by country</h1><p class="muted">Pick a country to see its top free games and apps on Google Play today.</p></div></section>
${daily.length ? `<section class="wrap"><h2>Popular countries</h2><div class="cc-grid">${daily.map((k) => ccCard(k, apps)).join('')}</div></section>` : ''}
<section class="wrap"><h2>All countries</h2><input class="cc-filter" id="cc-filter" type="search" placeholder="Find a country…"><div class="cc-grid" id="cc-all">${codes.filter((k) => !daily.includes(k)).map((k) => ccCard(k, apps)).join('')}</div></section>`,
  }));
  return urls;
}
function ccCard(k, apps) {
  const top = trendingFor(k, 'games', apps, 3);
  return `<a class="cc-card" href="/trending/${k}/" data-name="${esc(CC_NAME[k].toLowerCase())}">${flag(k, 'flag-md')}<b>${esc(CC_NAME[k])}</b><span class="cc-icons">${top.map((a) => `<img src="${esc(iconOf(a, 64))}" alt="" loading="lazy" width="28" height="28">`).join('')}</span></a>`;
}
const rankedGrid = (list) => `<div class="grid ranked">${list.map((a, i) => card(a).replace('<a class="card"', `<a class="card" data-rank="${i + 1}"`)).join('')}</div>`;

function latestPage(apps) {
  const updated = [...apps].sort((x, y) => (y.updated || '').localeCompare(x.updated || '')).slice(0, 60);
  const added = [...apps].sort((x, y) => (y.addedAt || y.updated || '').localeCompare(x.addedAt || x.updated || '')).slice(0, 60);
  const items = [['Home', '/'], ['Latest', '/latest/']];
  writeFile('latest/index.html', layout({
    title: `Latest APK updates & new apps | ${S.name}`,
    description: `The newest Android app and game updates and the latest apps added to ${S.name}, refreshed every day.`,
    canonical: '/latest/', jsonld: [crumbsLd(items)],
    body: `${crumbs(items)}
<section class="wrap cat-head"><span class="cat-ico">🆕</span><div><h1>Latest updates</h1><p class="muted">Apps and games with new versions, and the newest additions — refreshed daily.</p></div></section>
<section class="wrap"><div class="tabs latest-tabs">
  <input type="radio" name="lt" id="lt-u" checked><label for="lt-u">Recently updated</label>
  <input type="radio" name="lt" id="lt-a"><label for="lt-a">Newly added</label>
  <div class="lt-p p-u">${grid(updated)}</div>
  <div class="lt-p p-a">${grid(added)}</div>
</div></section>`,
  }));
}

function developerPages(apps) {
  const groups = new Map();
  for (const a of apps) {
    const k = slugify(a.developer || '');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(a);
  }
  const urls = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    const name = list[0].developer;
    list.sort((x, y) => (y.minInstalls || 0) - (x.minInstalls || 0));
    const items = [['Home', '/'], [name, `/developer/${k}/`]];
    const site = list.find((a) => a.developerWebsite)?.developerWebsite;
    writeFile(`developer/${k}/index.html`, layout({
      title: `${name} apps – APK downloads | ${S.name}`,
      description: `All ${list.length} free Android apps by ${name}: ${list.slice(0, 3).map((a) => a.title).join(', ')} and more.`,
      canonical: `/developer/${k}/`, jsonld: [crumbsLd(items)], noindex: list.length < DEV_INDEX_MIN,
      body: `${crumbs(items)}
<section class="wrap cat-head"><img class="cat-ico dev-ico" src="${esc(iconOf(list[0], 128))}" alt=""><div><h1>${esc(name)}</h1><p class="muted">${list.length} free apps on ${esc(S.name)}${site ? ` · <a href="${esc(site)}" target="_blank" rel="nofollow noopener">Developer website</a>` : ''}</p></div></section>
<section class="wrap">${grid(list)}</section>`,
    }));
    if (list.length >= DEV_INDEX_MIN) urls.push(`/developer/${k}/`);
  }
  return urls;
}

function staticPages() {
  const pages = {
    about: ['About us', `<p class="notice">ℹ️ <b>${esc(S.name)}</b> is an independent site. We are <b>not affiliated</b> with other websites that use a similar name on other domains, and we <b>never</b> offer modded, "premium unlocked" or cracked apps.</p><p>${esc(S.name)} helps people find and install original Android apps on any device — phones, tablets, Huawei devices without Google Play, Android TV and Fire TV.</p><p>We don't host, modify or repackage any files. App information comes from Google Play, and download links point to Google Play or well-known mirrors that verify each APK is signed by its original developer.</p>`],
    contact: ['Contact', `<p>Questions, corrections or partnership ideas? Email us at <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a>.</p>`],
    dmca: ['DMCA & removal requests', `<p>${esc(S.name)} does not host any APK files. We show publicly available app information and link to Google Play and third-party mirrors.</p><p>If you are a developer or rights holder and want your app removed from ${esc(S.name)}, email <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a> with the app's package name and proof of ownership. We remove listings within 48 hours.</p>`],
    privacy: ['Privacy policy', `<p>We don't require accounts and don't collect personal information directly. We use cookies for analytics${S.adsenseClient ? ' and advertising (Google AdSense). Google may use cookies to show ads based on your visits to this and other sites; you can opt out at <a href="https://adssettings.google.com" rel="nofollow">adssettings.google.com</a>' : ''}.</p><p>Links to third-party sites (Google Play, mirrors) are governed by their own privacy policies.</p><p>Contact: <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a></p>`],
    'terms-of-service': ['Terms of Service', `<p class="muted">Last updated: ${new Date().toISOString().slice(0, 10)}</p>
<p>These terms apply to your use of ${esc(S.name)} (${esc(S.url.replace(/^https?:\/\//, ''))}). By using the site, you agree to them.</p>
<h2>What we provide</h2>
<p>${esc(S.name)} is a free information site about Android apps and games. We show public app details (name, developer, version, requirements, screenshots), write guides and descriptions, and link to Google Play and third-party mirror sites where you can get the original app.</p>
<p>We do not host, upload, modify or distribute any app files. Every download happens on another website, under that website's own terms.</p>
<h2>Your responsibility</h2>
<ul>
<li>You install apps at your own risk. Before installing an APK, check that it is the original file from the real developer, and only install apps you trust.</li>
<li>Installing apps from outside Google Play may be restricted by your device, your network or the app's own license. It is up to you to follow the rules that apply to you.</li>
<li>Do not use the site to break any law, harm other people, or overload or attack the site.</li>
</ul>
<h2>Accuracy</h2>
<p>App information is collected automatically and updated daily, and some descriptions are written with the help of AI. We try to keep everything correct, but details such as versions, ratings, prices and features can change at any time. Always check the app's official page before relying on it.</p>
<h2>Third-party websites</h2>
<p>Links to Google Play, mirror sites and other websites are provided for convenience. We do not control those sites and are not responsible for their content, files, ads or privacy practices.</p>
<h2>Trademarks and removal requests</h2>
<p>App names, logos and screenshots belong to their owners and are shown only to identify the apps. If you are a developer or rights holder and want a listing changed or removed, see our <a href="/dmca/">DMCA / Removal</a> page.</p>
<h2>No warranty</h2>
<p>The site is provided "as is", without any warranty. To the extent the law allows, ${esc(S.name)} is not liable for any loss or damage caused by using the site or any app you find through it.</p>
<h2>Changes</h2>
<p>We may update these terms. The date at the top shows the latest version. If you keep using the site after a change, you accept the updated terms.</p>
<h2>Contact</h2>
<p>Questions about these terms: <a href="mailto:${esc(S.contactEmail)}">${esc(S.contactEmail)}</a></p>`],
    disclaimer: ['Disclaimer', `<p>All app names, logos, screenshots and trademarks are the property of their respective owners and are shown for identification only. ${esc(S.name)} is not affiliated with Google or any app developer.</p><p>We only list free apps and never link to modified, cracked or pirated files.</p><p>${esc(S.name)} (at ${esc(S.url.replace(/^https?:\/\//, ''))}) is not affiliated with other websites using a similar name. If you found "mod" or "unlocked" downloads under a similar name elsewhere, they are not from us.</p>`],
  };
  for (const [slug, [title, html]] of Object.entries(pages)) {
    writeFile(`${slug}/index.html`, layout({ title: `${title} | ${S.name}`, description: `${title} – ${S.name}`, canonical: `/${slug}/`, body: `<section class="wrap prose"><h1>${title}</h1>${html}</section>` }));
  }
  writeFile('404.html', layout({ title: `Page not found | ${S.name}`, description: 'Page not found', canonical: '/404.html', body: `<section class="wrap prose"><h1>Page not found</h1><p>That app may have been removed. <a href="/search/">Search for it</a> or go <a href="/">home</a>.</p></section>` }));
}

function sitemap(apps, extra = []) {
  const subs = config.categories.flatMap((c) => genresOf(c, apps).filter((g) => g.count >= SUB_INDEX_MIN).map((g) => `/category/${c.slug}/${g.slug}/`));
  // most popular apps first, so Google crawls the pages people search for before the long tail
  const byInstalls = [...apps].sort((x, y) => (y.minInstalls || 0) - (x.minInstalls || 0) || (y.score || 0) - (x.score || 0));
  const urls = ['/', ...config.categories.map((c) => `/category/${c.slug}/`), ...subs, '/latest/', ...byInstalls.map(appUrl), ...extra, '/about/', '/contact/', '/dmca/', '/privacy/', '/terms-of-service/', '/disclaimer/'];
  const lastmod = Object.fromEntries(apps.map((a) => [appUrl(a), a.updated]));
  writeFile('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${abs(u)}</loc>${lastmod[u] ? `<lastmod>${lastmod[u]}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>`);
  writeFile('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${abs('/sitemap.xml')}\n`);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dest, e.name);
    e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
}

// ── main ────────────────────────────────────────────────────
const validCats = new Set(config.categories.map((c) => c.slug));
// Your own games are always published: until Gemini writes their page, they use
// the template writer, so they never wait behind the daily AI limit.
const FEATURED_IDS = new Set((config.featured?.apps || []).filter((f) => typeof f === 'string'));
const apps = loadAllApps()
  .map((a) => (!a.content && !a.hidden && FEATURED_IDS.has(a.appId) ? { ...a, content: templateContent(a) } : a))
  .filter((a) => !a.hidden && a.content)
  .map((a) => {
    const categories = a.categories.filter((c) => validCats.has(c));
    // apps whose only category was removed fall back to Games/Apps by genre
    if (!categories.length) categories.push(String(a.genreId || '').startsWith('GAME') || /game/i.test(a.genre || '') ? 'games' : 'apps');
    return { ...a, categories };
  });
BY_ID = new Map(apps.map((a) => [a.appId, a]));
TRENDING = readJson(path.join(ROOT, 'data', 'trending.json'), { countries: {} });
LIVE_CC = ALL_CC.map((c) => c.code).filter((c) => TRENDING.countries[c]);
for (const a of apps) { const k = slugify(a.developer || ''); DEV_COUNT.set(k, (DEV_COUNT.get(k) || 0) + 1); }
fs.rmSync(DIST, { recursive: true, force: true });
copyDir(path.join(ROOT, 'public'), DIST);
// self-hosted font files
if (HAS_FONT) {
  const fdir = path.join(FONT_DIR, 'files');
  fs.mkdirSync(path.join(DIST, 'fonts'), { recursive: true });
  for (const k of ['latin', 'latin-ext']) fs.copyFileSync(path.join(fdir, `plus-jakarta-sans-${k}-wght-normal.woff2`), path.join(DIST, 'fonts', `pjs-${k}.woff2`));
}
// flag images for every configured country
{
  const src = path.join(ROOT, 'node_modules', 'flag-icons', 'flags', '4x3');
  fs.mkdirSync(path.join(DIST, 'flags'), { recursive: true });
  for (const { code } of ALL_CC) {
    const f = path.join(src, `${code}.svg`);
    if (fs.existsSync(f)) fs.copyFileSync(f, path.join(DIST, 'flags', `${code}.svg`));
  }
}
for (const a of apps) {
  writeFile(`app/${a.slug}/index.html`, appPage(a, apps));
  writeFile(`app/${a.slug}/download/index.html`, downloadPage(a));
}
const counts = config.categories.map((c) => `${c.slug}: ${categoryPages(c, apps)}`);
homePage(apps);
searchPage(apps);
latestPage(apps);
const devPageUrls = developerPages(apps);
const trendUrls = trendingPages(apps);
const devUrls = [...devPageUrls, ...trendUrls];
staticPages();
sitemap(apps, devUrls);
console.log(`Built ${apps.length} app pages, ${devPageUrls.length} indexed developer pages, ${trendUrls.length} trending pages → dist/  (${counts.join(', ')})`);
