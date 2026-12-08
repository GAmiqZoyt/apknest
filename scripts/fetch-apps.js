// Step 1 — pull app data, logos and screenshots from Google Play.
// Keeps only free apps. Tracks version history between runs.
import fs from 'node:fs';
import path from 'node:path';
import gplay from 'google-play-scraper';
import config from '../config.js';
import { ROOT, appFile, readJson, writeJson, slugify, sleep, loadAllApps, trendingCountries } from './lib.js';

const { country, lang } = config.play;

async function idsFromSource(src) {
  const opts = { num: src.num || config.perSource, country: src.country || country, lang };
  try {
    if (src.type === 'list') {
      const res = await gplay.list({
        ...opts,
        collection: gplay.collection[src.collection] ?? gplay.collection.TOP_FREE,
        category: src.category ? gplay.category[src.category] : undefined,
      });
      return res.map((a) => a.appId);
    }
    if (src.type === 'search') {
      const res = await gplay.search({ ...opts, term: src.term, price: 'free' });
      return res.map((a) => a.appId);
    }
  } catch (e) {
    console.warn(`  ! source failed (${src.type} ${src.term || src.category || ''}): ${e.message}`);
  }
  return [];
}

async function download(url, dest) {
  if (fs.existsSync(dest)) return true;
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    return true;
  } catch {
    return false;
  }
}

async function localiseImages(rec) {
  const dir = path.join(ROOT, 'public', 'img', rec.appId);
  const base = `/img/${rec.appId}`;
  if (rec.icon && (await download(`${rec.icon}=s256`, path.join(dir, 'icon.png')))) {
    rec.localIcon = `${base}/icon.png`;
  }
  rec.localScreenshots = [];
  for (const [i, s] of rec.screenshots.entries()) {
    if (await download(`${s}=h720`, path.join(dir, `shot-${i + 1}.png`))) {
      rec.localScreenshots.push(`${base}/shot-${i + 1}.png`);
    }
  }
}

// Check whether APKPure really has a page for this app.
// Returns the working URL, null (not on APKPure) or undefined (couldn't tell — e.g. blocked).
async function checkApkpure(rec) {
  const url = `https://apkpure.com/${slugify(rec.title)}/${rec.appId}`;
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36', Accept: 'text/html' },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) return undefined;
    // APKPure redirects to the right page if the name differs; make sure it's this app
    return res.url.includes(rec.appId) ? res.url : null;
  } catch {
    return undefined;
  }
}

function uniqueSlug(title, appId, taken) {
  let slug = slugify(title);
  if (taken.has(slug) && taken.get(slug) !== appId) slug = `${slug}-${slugify(appId.split('.').pop())}`;
  if (taken.has(slug) && taken.get(slug) !== appId) slug = slugify(appId);
  taken.set(slug, appId);
  return slug;
}

const dayIndex = Math.floor(Date.now() / 86400000);
const addTo = (map, id, cat) => {
  if (!map.has(id)) map.set(id, new Set());
  if (cat) map.get(id).add(cat);
};

async function main() {
  // 0. Remove demo apps created by `npm run demo`
  for (const a of loadAllApps().filter((x) => x.sample)) fs.rmSync(appFile(a.appId));
  const existing = loadAllApps();
  const known = new Set(existing.map((a) => a.appId));
  const catMap = new Map(); // appId -> Set(category slugs)

  // 1. Category sources (charts, searches, seeds)
  for (const cat of config.categories) {
    console.log(`• ${cat.name}`);
    const ids = new Set(cat.seeds || []);
    for (const src of cat.sources || []) {
      (await idsFromSource(src)).forEach((id) => ids.add(id));
      await sleep(800);
    }
    ids.forEach((id) => addTo(catMap, id, cat.slug));
    console.log(`  ${ids.size} apps`);
  }

  // 1a. Your own featured games — always fetched and kept up to date
  for (const f of config.featured?.apps || []) if (typeof f === 'string') addTo(catMap, f, 'auto');

  // 1b. Trending charts by country: big countries daily, the rest in rotation
  const T = config.trending;
  const originCountry = new Map(); // appId -> country it was found in (for region-locked apps)
  const all = trendingCountries(T).map((c) => c.code);
  if (all.length) {
    const file = path.join(ROOT, 'data', 'trending.json');
    const prev = readJson(file, { countries: {} });
    const trending = { date: new Date().toISOString().slice(0, 10), countries: prev.sample ? {} : prev.countries || {} };
    const daily = (T.daily || []).filter((c) => all.includes(c));
    const rest = all.filter((c) => !daily.includes(c));
    const n = Math.min(T.perDay ?? 30, rest.length);
    const start = rest.length ? (dayIndex * n) % rest.length : 0;
    const today = [...daily, ...Array.from({ length: n }, (_, i) => rest[(start + i) % rest.length])];
    console.log(`• Trending charts: ${today.length} countries today (${daily.length} daily + ${n} rotating of ${rest.length})`);
    for (const cc of today) {
      const entry = { date: trending.date };
      for (const [type, category] of [['apps', 'APPLICATION'], ['games', 'GAME']]) {
        entry[type] = await idsFromSource({ type: 'list', collection: 'TOP_FREE', category, country: cc, num: T.perChart });
        await sleep(800);
      }
      if (!entry.apps.length && !entry.games.length) continue; // chart not available there
      trending.countries[cc] = entry;
      process.stdout.write(`${cc} `);
    }
    // apps from every stored chart stay in the catalogue
    for (const [cc, entry] of Object.entries(trending.countries)) {
      for (const type of ['apps', 'games']) {
        (entry[type] || []).forEach((id) => {
          if (!known.has(id) || today.includes(cc)) addTo(catMap, id, type);
          if (!originCountry.has(id)) originCountry.set(id, cc);
        });
      }
    }
    writeJson(file, trending);
    console.log('');
  }

  // 2. Auto-discovery
  const D = config.discovery || {};
  let newBudget = D.maxNewPerRun ?? 150;
  const takeNew = (id, cat) => {
    if (known.has(id) || catMap.has(id)) return addTo(catMap, id, cat);
    if (newBudget <= 0) return;
    newBudget--;
    addTo(catMap, id, cat);
  };

  // 2a. Rotating keyword pool — different keywords every day
  const terms = D.terms || [];
  if (terms.length) {
    const n = Math.min(D.termsPerRun ?? 8, terms.length);
    const start = (dayIndex * n) % terms.length;
    const today = Array.from({ length: n }, (_, i) => terms[(start + i) % terms.length]);
    console.log(`• Keywords today: ${today.map((t) => t[0]).join(', ')}`);
    for (const [term, cat] of today) {
      (await idsFromSource({ type: 'search', term })).forEach((id) => takeNew(id, cat));
      await sleep(800);
    }
  }

  // 2b. "Similar apps" from your catalogue, most popular first, rotating daily
  const pool = existing.filter((a) => !a.hidden).sort((x, y) => (y.minInstalls || 0) - (x.minInstalls || 0));
  const nSim = Math.min(D.similarFrom ?? 25, pool.length);
  if (nSim) {
    const start = (dayIndex * nSim) % pool.length;
    const parents = Array.from({ length: nSim }, (_, i) => pool[(start + i) % pool.length]);
    console.log(`• Similar apps from ${parents.length} apps`);
    for (const parent of parents) {
      try {
        const sim = await gplay.similar({ appId: parent.appId, country, lang });
        const ids = sim.filter((x) => x.free !== false).map((x) => x.appId);
        writeJson(appFile(parent.appId), { ...readJson(appFile(parent.appId)), similarIds: ids.slice(0, 12) });
        // TV apps stay TV; everything else is sorted into Apps/Games by genre later
        const cat = parent.categories.includes('android-tv') ? 'android-tv' : 'auto';
        ids.forEach((id) => takeNew(id, cat));
      } catch (e) {
        console.warn(`  ! similar ${parent.appId}: ${e.message}`);
      }
      await sleep(700);
    }
  }
  const discovered = [...catMap.keys()].filter((id) => !known.has(id)).length;
  console.log(`  ${discovered} brand-new apps found`);

  // 3. Re-check existing apps not covered above (oldest-checked first)
  const recheck = existing
    .filter((a) => !catMap.has(a.appId))
    .sort((x, y) => (x.fetchedAt || '').localeCompare(y.fetchedAt || ''))
    .slice(0, config.recheckPerRun ?? 250);
  recheck.forEach((a) => addTo(catMap, a.appId));
  console.log(`• Re-checking ${recheck.length} existing apps for updates`);

  // 4. Fetch full details
  const taken = new Map(existing.map((a) => [a.slug, a.appId]));
  let added = 0, updated = 0, skipped = 0, newVersions = 0, mirrorChecks = 0;

  for (const [appId, cats] of catMap) {
    let d;
    const old = readJson(appFile(appId));
    try {
      try {
        d = await gplay.app({ appId, country, lang });
      } catch (e) {
        // Region-locked app (e.g. only on the Indian Play Store) → try its own country
        const cc = originCountry.get(appId) || old?.region;
        if (!cc || cc === country) throw e;
        d = await gplay.app({ appId, country: cc, lang });
        d.__region = cc;
      }
    } catch (e) {
      // App removed from Google Play → hide it from the site
      if (old && /not found|404/i.test(e.message)) writeJson(appFile(appId), { ...old, hidden: true, hiddenReason: 'removed from Google Play' });
      else console.warn(`  ! ${appId}: ${e.message}`);
      skipped++;
      continue;
    }
    await sleep(600);

    if (!d.free) {
      if (old) writeJson(appFile(appId), { ...old, hidden: true, hiddenReason: 'now paid' });
      skipped++;
      continue;
    }

    const version = d.version && d.version !== 'VARY' ? d.version : 'Varies with device';
    const history = old?.versionHistory ? [...old.versionHistory] : [];
    const isNewVersion = !history.length || history[0].version !== version;
    if (isNewVersion) {
      if (old) newVersions++;
      history.unshift({
        version,
        date: d.updated ? new Date(d.updated).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
        changes: (d.recentChanges || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim(),
      });
    }

    // Category: 'auto' (from discovery) → Games or Apps by Play genre
    const validCats = new Set([...config.categories.map((c) => c.slug), 'auto']);
    const catSet = new Set([...(old?.categories || []), ...cats].filter((c) => validCats.has(c)));
    if (catSet.has('auto')) {
      catSet.delete('auto');
      catSet.add(String(d.genreId || '').startsWith('GAME') ? 'games' : 'apps');
    }
    if (!catSet.size) catSet.add(String(d.genreId || '').startsWith('GAME') ? 'games' : 'apps');

    const contentAgeDays = old?.content?.writtenAt ? (Date.now() - Date.parse(old.content.writtenAt)) / 86400000 : Infinity;

    const rec = {
      appId,
      slug: old?.slug || uniqueSlug(d.title, appId, taken),
      title: d.title,
      summary: d.summary || '',
      description: (d.description || '').slice(0, 6000),
      developer: d.developer,
      developerWebsite: d.developerWebsite || '',
      genre: d.genre,
      genreId: d.genreId || '',
      categories: [...catSet],
      icon: d.icon,
      headerImage: d.headerImage || '',
      screenshots: (d.screenshots || []).slice(0, config.maxScreenshots),
      video: d.video || '',
      score: d.score ? Number(d.score.toFixed(1)) : null,
      ratings: d.ratings || 0,
      installs: d.installs || '',
      minInstalls: d.minInstalls || 0,
      version,
      androidVersion: d.androidVersionText && d.androidVersionText !== 'VARY' ? d.androidVersionText : 'Varies with device',
      contentRating: d.contentRating || '',
      adSupported: !!d.adSupported,
      offersIAP: !!d.offersIAP,
      released: d.released || '',
      updated: d.updated ? new Date(d.updated).toISOString().slice(0, 10) : '',
      recentChanges: history[0]?.changes || '',
      playUrl: d.url || `https://play.google.com/store/apps/details?id=${appId}`,
      privacyPolicy: d.privacyPolicy || '',
      versionHistory: history.slice(0, 30),
      similarIds: old?.similarIds || [],
      mirrorLinks: old?.mirrorLinks || {},
      region: d.__region || old?.region || '',
      content: old?.content || null,
      // write content for new apps; refresh old content only after refreshDays
      contentStale: !old?.content || (isNewVersion && contentAgeDays >= (config.ai.refreshDays ?? 60)),
      hidden: false,
      addedAt: old?.addedAt || new Date().toISOString().slice(0, 10),
      fetchedAt: new Date().toISOString(),
    };

    // Verify the APKPure link for new apps, and re-check each link every 90 days
    const ml = rec.mirrorLinks;
    const due = !ml.checkedAt || Date.now() - Date.parse(ml.checkedAt) > 90 * 86400000;
    if (due && mirrorChecks < (config.mirrorCheckPerRun ?? 200)) {
      mirrorChecks++;
      const found = await checkApkpure(rec);
      if (found !== undefined) rec.mirrorLinks = { ...ml, apkpure: found, checkedAt: new Date().toISOString() };
      await sleep(500);
    }

    if (config.localImages) await localiseImages(rec);
    writeJson(appFile(appId), rec);
    old ? updated++ : added++;
    process.stdout.write(old ? '.' : '+');
  }

  console.log(`\nDone: ${added} new, ${updated} checked (${newVersions} new versions), ${skipped} skipped/hidden, ${mirrorChecks} APKPure links checked.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
