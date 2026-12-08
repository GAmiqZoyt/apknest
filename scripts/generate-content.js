// Step 2 — write original page content for each app with Google Gemini.
// Falls back to a template writer when GEMINI_API_KEY is not set.
import { pathToFileURL } from 'node:url';
import config from '../config.js';
import path from 'node:path';
import { ROOT, loadAllApps, appFile, writeJson, readJson, sleep } from './lib.js';

const KEY = process.env.GEMINI_API_KEY;

// Remembers when the free daily limit ran out, so runs before the reset exit
// immediately instead of wasting time. Gemini's free limits reset at midnight
// Pacific time (about 1 PM in Pakistan).
const STATE_FILE = path.join(ROOT, 'data', 'ai-state.json');
function nextPacificMidnight() {
  const now = new Date();
  const la = new Date(now.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const next = new Date(la);
  next.setHours(24, 10, 0, 0); // 00:10 PT, a little after the reset
  return new Date(now.getTime() + (next - la));
}
const catName = (slug) => config.categories.find((c) => c.slug === slug)?.name || slug;

function prompt(app) {
  return `You write pages for ${config.site.name}, a website that helps people find and install ORIGINAL, unmodified, free Android apps.
Write fresh, helpful content about this app in your own words. Rules:
- Never copy sentences from the description. Rewrite everything.
- Only state facts supported by the data below. Do not invent features, prices or numbers.
- Never mention mods, cracks, hacks, "premium unlocked" or cheats.
- Plain, friendly English that a non-technical reader understands. No markdown.

APP DATA
Name: ${app.title}
Developer: ${app.developer}
Genre: ${app.genre}
Site categories: ${app.categories.map(catName).join(', ')}
Rating: ${app.score ?? 'n/a'} from ${app.ratings} ratings · Installs: ${app.installs}
Requires Android: ${app.androidVersion} · Current version: ${app.version}
Contains ads: ${app.adSupported ? 'yes' : 'no'} · In-app purchases: ${app.offersIAP ? 'yes' : 'no'}
Short summary: ${app.summary}
Latest changes: ${app.recentChanges || 'n/a'}
Description:
${app.description.slice(0, 4000)}

Return ONLY JSON with exactly these keys:
{
  "seoTitle": "under 60 chars, includes the app name and 'APK'",
  "metaDescription": "under 155 chars",
  "intro": ["paragraph 1 (what it is and who it's for)", "paragraph 2 (what makes it stand out)"],
  "keyFeatures": [{"title": "", "text": ""}],        // 5-7 items
  "benefits": [""],                                   // 4-6 short benefit sentences
  "useCases": [{"title": "", "text": ""}],          // 3-4 real-world uses
  "pros": [""],                                       // 3-5
  "cons": [""],                                       // 2-4, honest
  "whatsNew": "1-2 sentence plain summary of the latest changes, or empty string",
  "faqs": [{"q": "", "a": ""}]                        // 5-7, include: is it free, is it safe, does it work on Android TV/Huawei if relevant
}`;
}

async function gemini(app, model) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${KEY}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt(app) }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) {
    const err = new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  let out;
  try {
    out = JSON.parse(text.replace(/^```json\s*|```$/g, ''));
  } catch {
    out = null;
  }
  if (!out || !out.intro || !out.faqs) {
    const err = new Error('AI returned an incomplete answer');
    err.status = 'bad-answer';
    throw err;
  }
  return out;
}

// Retries temporary errors (server busy, per-minute limit, network) with growing waits.
async function geminiWithRetry(app, model) {
  const waits = [10, 30, 60, 120]; // seconds
  for (let i = 0; ; i++) {
    try {
      return await gemini(app, model);
    } catch (e) {
      // a daily-limit 429 won't clear by waiting; per-minute 429s and busy servers will
      const daily = e.status === 429 && /per ?day|daily|PerDay/i.test(e.message);
      const temporary = !daily && (!e.status || [429, 500, 502, 503, 504].includes(e.status));
      if (!temporary || i >= waits.length) throw e;
      process.stdout.write(`\n  … Gemini busy (${e.status || 'network'}), retrying in ${waits[i]}s `);
      await sleep(waits[i] * 1000);
    }
  }
}

// Template writer — used only when there is no API key.
export function templateContent(app) {
  const sentences = app.description
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.length > 30 && s.length < 220);
  const cats = app.categories.map(catName);
  const tv = app.categories.includes('android-tv');
  const free = `${app.title} is free to download${app.offersIAP ? ', with optional in-app purchases' : ''}${app.adSupported ? ' and contains ads' : ''}.`;
  return {
    seoTitle: `${app.title} APK ${app.version !== 'Varies with device' ? app.version : ''} – Free Download`.replace(/\s+/g, ' ').slice(0, 60),
    metaDescription: `Download the original ${app.title} APK for Android. Latest version, requirements, install guide, version history and FAQs.`.slice(0, 155),
    intro: [
      `${app.title} is a ${app.genre?.toLowerCase() || 'popular'} app by ${app.developer}${app.installs ? `, installed more than ${app.installs} times` : ''}. ${app.summary}`,
      `On this page you'll find the latest official version, what it needs to run, step-by-step install instructions and links to download the original, unmodified APK. ${free}`,
    ],
    keyFeatures: sentences.slice(0, 6).map((s, i) => ({ title: `Feature ${i + 1}`, text: s })),
    benefits: [
      free,
      `Official build from ${app.developer} — no modifications.`,
      `Works on ${app.androidVersion === 'Varies with device' ? 'most Android devices' : `Android ${app.androidVersion}`}.`,
      app.score ? `Rated ${app.score}/5 by ${app.ratings.toLocaleString('en')} users.` : `Regularly updated by its developer.`,
    ],
    useCases: cats.map((c) => ({ title: c, text: `Popular with people browsing ${c.toLowerCase()} on ${config.site.name}.` })),
    pros: ['Free to download', 'Original, signed APK', app.score >= 4 ? 'Highly rated by users' : 'Regular updates'],
    cons: [app.adSupported ? 'Contains ads' : 'Requires internet for some features', app.offersIAP ? 'Some features need in-app purchases' : 'Size varies by device'],
    whatsNew: app.recentChanges ? app.recentChanges.split('\n')[0].slice(0, 200) : '',
    faqs: [
      { q: `Is ${app.title} free?`, a: free },
      { q: `Is it safe to download ${app.title} APK?`, a: `Yes, as long as you install the original file. ${config.site.name} links only to Google Play and trusted mirrors that verify the developer's signature. Never install modded versions.` },
      { q: `What Android version does ${app.title} need?`, a: `It needs Android ${app.androidVersion}.` },
      { q: `What is the latest version of ${app.title}?`, a: `The latest version is ${app.version}, updated on ${app.updated || 'recently'}.` },
      { q: `Can I install ${app.title} on Android TV or a Huawei phone?`, a: tv ? `Yes, it is listed in our Android TV section. Follow the TV install steps above.` : `On phones without Google Play (like Huawei), download the APK from a trusted mirror and follow the install steps above.` },
    ],
    generatedBy: 'template',
  };
}

async function main() {
  // Queue: unpublished apps first (most installs → most traffic), then refreshes
  const pop = (x, y) => (y.minInstalls || 0) - (x.minInstalls || 0) || (y.ratings || 0) - (x.ratings || 0);
  const all = loadAllApps().filter((a) => !a.hidden);
  const featured = new Set((config.featured?.apps || []).filter((f) => typeof f === 'string'));
  const first = (x, y) => (featured.has(y.appId) ? 1 : 0) - (featured.has(x.appId) ? 1 : 0) || pop(x, y);
  const apps = [
    ...all.filter((a) => !a.content).sort(first),
    // with an API key, template pages also get upgraded to AI content over time
    ...all.filter((a) => a.content && (a.contentStale || (KEY && a.content.generatedBy === 'template'))).sort(pop),
  ];
  console.log(`${apps.length} apps need content (${apps.filter((a) => !a.content).length} unpublished) · writer: ${KEY ? `Gemini (${[config.ai.model, ...(config.ai.fallbackModels || [])].join(' → ')})` : 'template (set GEMINI_API_KEY for AI)'}`);
  const state = readJson(STATE_FILE, {});
  if (KEY && state.pausedUntil && Date.now() < Date.parse(state.pausedUntil)) {
    const at = new Date(state.pausedUntil).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' });
    console.log(`Free Gemini limit used up for today. Writing resumes after ${at} (Pakistan time). ${apps.length} apps waiting.`);
    return;
  }
  let n = 0, quotaHit = false, sawQuota = false;
  const models = [config.ai.model, ...(config.ai.fallbackModels || [])].filter(Boolean);
  let mi = 0;
  for (let idx = 0; idx < apps.length; idx++) {
    const app = apps[idx];
    if (KEY && n >= config.ai.maxPerRun) {
      console.log(`Reached maxPerRun (${config.ai.maxPerRun}); the rest will be written next run.`);
      break;
    }
    let content;
    if (KEY) {
      try {
        content = { ...(await geminiWithRetry(app, models[mi])), generatedBy: models[mi] };
        n++;
        await sleep(config.ai.delayMs);
      } catch (e) {
        const msg = e.message.replace(/\s+/g, ' ').slice(0, 220);
        // still failing after retries, quota used up, bad key or retired model → stop for today
        const keyProblem = e.status === 403 || (e.status === 400 && /API key/i.test(e.message));
        const modelProblem = !e.status || [429, 404, 500, 502, 503, 504].includes(e.status) || (e.status === 400 && /model|parameter/i.test(e.message));
        // busy / limit reached / retired → switch to the next backup model and retry this app
        if (modelProblem && !keyProblem && mi < models.length - 1) {
          if (e.status === 429) sawQuota = true;
          mi++;
          console.warn(`\n  ↪ ${models[mi - 1]} unavailable (${e.status || 'network'}), switching to ${models[mi]}`);
          idx--;
          continue;
        }
        if (modelProblem || keyProblem) {
          // every model is out of free quota → pause until the daily reset
          // (a backup without a free tier may answer 403/404 — still a quota stop)
          if (e.status === 429 || (sawQuota && [403, 404].includes(e.status))) quotaHit = true;
          console.warn(`\n  ! Gemini stopped: ${msg}\n  The remaining apps stay in the queue for the next run (nothing was published with weak content).`);
          break;
        }
        // one bad answer for this app (e.g. invalid JSON) → skip it, try again next run
        console.warn(`\n  ! ${app.appId}: ${msg} → skipped, will retry next run`);
        continue;
      }
    }
    // Keep earlier AI content rather than downgrading to a template
    if (!content && app.content && app.content.generatedBy !== 'template') content = app.content;
    content ||= templateContent(app);
    content = { ...content, forVersion: app.version, writtenAt: content.writtenAt && content === app.content ? content.writtenAt : new Date().toISOString() };
    writeJson(appFile(app.appId), { ...app, content, contentStale: false });
    process.stdout.write(content.generatedBy === 'template' ? 't' : '✓');
  }
  if (quotaHit) {
    const until = nextPacificMidnight();
    writeJson(STATE_FILE, { pausedUntil: until.toISOString(), reason: 'free daily limit used up', written: n });
    console.log(`\nWrote ${n} apps. Free limit reached — paused until ${until.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })} (Pakistan time).`);
  } else if (KEY && (n > 0 || state.pausedUntil)) {
    // only touch the file when something changed (no empty commits/rebuilds)
    writeJson(STATE_FILE, { pausedUntil: null, lastRun: new Date().toISOString(), written: n });
  }
  console.log('\nContent done.');
}

// Run only when started directly (works on Windows paths too)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
