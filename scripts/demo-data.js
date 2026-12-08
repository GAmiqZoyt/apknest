// Creates FICTIONAL demo apps so you can preview the design offline.
// They are deleted automatically the first time you run `npm run fetch`.
import path from 'node:path';
import config from '../config.js';
import { ROOT, appFile, writeJson, slugify, trendingCountries } from './lib.js';
import { templateContent } from './generate-content.js';

const svgUri = (svg) => 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
const icon = (a, b, glyph) => svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="128" height="128" rx="28" fill="url(#g)"/><text x="64" y="84" font-size="58" text-anchor="middle" font-family="Arial" fill="#fff" font-weight="bold">${glyph}</text></svg>`);
const shot = (a, b, label, i) => svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 480"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="270" height="480" fill="url(#g)"/><rect x="20" y="40" width="230" height="40" rx="10" fill="#fff" opacity=".25"/><rect x="20" y="100" width="230" height="200" rx="14" fill="#fff" opacity=".18"/><rect x="20" y="320" width="110" height="110" rx="14" fill="#fff" opacity=".18"/><rect x="140" y="320" width="110" height="110" rx="14" fill="#fff" opacity=".18"/><text x="135" y="215" font-size="22" text-anchor="middle" font-family="Arial" fill="#fff" font-weight="bold">${label}</text><text x="135" y="245" font-size="14" text-anchor="middle" font-family="Arial" fill="#fff" opacity=".8">Screen ${i}</text></svg>`);

const apps = [
  ['PixelPlay Video Player', 'Lumen Labs', 'Video Players & Editors', ['apps', 'android-tv'], '#7c3aed', '#2563eb', '▶', 4.6, '100,000,000+'],
  ['SnapTone Photo Editor', 'Brightside Apps', 'Photography', ['apps'], '#f97316', '#ec4899', '✦', 4.4, '50,000,000+'],
  ['ChatterBox Messenger', 'Openwire Inc.', 'Communication', ['apps', 'no-play-store'], '#10b981', '#0ea5e9', '✉', 4.3, '500,000,000+'],
  ['Turbo Racers 3D', 'Redline Games', 'Racing', ['games'], '#ef4444', '#f59e0b', '🏁', 4.5, '100,000,000+'],
  ['Kingdom Ludo Party', 'Dice Bros', 'Board', ['games'], '#eab308', '#dc2626', '⚄', 4.2, '500,000,000+'],
  ['Cricket Blitz League', 'Boundary Studio', 'Sports', ['games'], '#16a34a', '#065f46', '🏏', 4.4, '50,000,000+'],
  ['Squad Royale Battle', 'Northfire', 'Action', ['games'], '#334155', '#f97316', '⚔', 4.1, '100,000,000+'],
  ['StreamBox TV Launcher', 'Couchware', 'Tools', ['android-tv'], '#0f172a', '#06b6d4', '▦', 4.3, '10,000,000+'],
  ['CastLink TV Remote', 'Remotely Ltd.', 'Tools', ['android-tv', 'apps'], '#1d4ed8', '#22d3ee', '⌁', 4.0, '10,000,000+'],
  ['FlexIPTV Player', 'Signal Box', 'Video Players & Editors', ['android-tv'], '#9333ea', '#f43f5e', '📡', 4.2, '5,000,000+'],
  ['TuneWave Music', 'Waveform Media', 'Music & Audio', ['apps', 'no-play-store'], '#22c55e', '#14532d', '♪', 4.5, '100,000,000+'],
  ['ShortClip Videos', 'Loop Co.', 'Social', ['no-play-store'], '#0a0a0a', '#ff0050', '♫', 4.4, '1,000,000,000+'],
  ['Puzzle Garden', 'Calm Pixel', 'Puzzle', ['games'], '#84cc16', '#0d9488', '❀', 4.7, '10,000,000+'],
  ['Word Stack Master', 'Calm Pixel', 'Word', ['games'], '#6366f1', '#a855f7', 'W', 4.6, '5,000,000+'],
];

const desc = (t, g) => `${t} is a fast and lightweight ${g.toLowerCase()} app designed for everyday use on any Android device. It offers a clean interface that is easy to learn in minutes. You can customise the look with dark mode and multiple themes to suit your style. The app works smoothly even on older phones with limited memory. Regular updates bring new features, performance improvements and bug fixes. Your settings and progress are saved automatically so you never lose anything. It supports more than 30 languages for users around the world. Offline mode lets you keep using core features without an internet connection.`;

apps.forEach(([title, dev, genre, cats, c1, c2, glyph, score, installs], i) => {
  const appId = `demo.${slugify(title).replace(/-/g, '')}`;
  const minInstalls = Number(installs.replace(/\D/g, ''));
  const versions = [3, 2, 1].map((k, j) => ({
    version: `${2 + (i % 4)}.${k + 3}.${10 - j}`,
    date: new Date(Date.now() - (i * 2 + j * 23) * 86400000).toISOString().slice(0, 10),
    changes: ['Faster startup and smoother scrolling. Fixed crashes on Android 14.', 'New dark theme, improved search and bug fixes.', 'Added offline mode and 5 new languages.'][j],
  }));
  const rec = {
    sample: true, appId, slug: slugify(title), title,
    summary: `The easy, lightweight ${genre.toLowerCase()} app for every Android device.`,
    description: desc(title, genre), developer: dev, genre, categories: cats,
    icon: icon(c1, c2, glyph), screenshots: [1, 2, 3, 4, 5].map((n) => shot(c1, c2, title.split(' ')[0], n)),
    score, ratings: Math.round(minInstalls / 90), installs, minInstalls,
    version: versions[0].version, androidVersion: ['5.0 and up', '7.0 and up', '8.0 and up'][i % 3],
    contentRating: 'Everyone', adSupported: i % 2 === 0, offersIAP: i % 3 === 0,
    updated: versions[0].date, recentChanges: versions[0].changes,
    playUrl: 'https://play.google.com/store', versionHistory: versions, hidden: false,
  };
  rec.content = templateContent(rec);
  // Make the demo look like AI output
  rec.content.keyFeatures = [
    ['Clean, simple interface', 'Everything is where you expect it, so you can get started in under a minute.'],
    ['Dark mode & themes', 'Switch between light, dark and colourful themes to match your style.'],
    ['Runs on older phones', 'Optimised to stay smooth even on devices with 2 GB of RAM.'],
    ['Offline mode', 'Core features keep working when you have no internet connection.'],
    ['Auto-save', 'Your settings and progress are saved automatically.'],
    ['30+ languages', 'Use the app in your own language, wherever you are.'],
  ].map(([t, x]) => ({ title: t, text: x }));
  rec.content.useCases = [
    { title: 'Daily use', text: `Open ${title} for quick, everyday tasks without digging through menus.` },
    { title: 'On the go', text: 'Offline mode makes it useful while travelling or on slow mobile data.' },
    { title: 'Older devices', text: 'A great pick for budget phones and tablets that struggle with heavy apps.' },
  ];
  writeJson(appFile(appId), { ...rec, contentStale: false });
});
// Demo trending charts: a different order for each country
const ids = apps.map(([title, , , cats]) => ({ id: `demo.${slugify(title).replace(/-/g, '')}`, game: cats.some((c) => c.includes('games')) }));
const countries = {};
trendingCountries(config.trending).map((c) => c.code).forEach((cc, k) => {
  const rot = (arr) => arr.map((_, i) => arr[(i + k) % arr.length].id);
  countries[cc] = { date: new Date().toISOString().slice(0, 10), games: rot(ids.filter((x) => x.game)), apps: rot(ids.filter((x) => !x.game)) };
});
writeJson(path.join(ROOT, 'data', 'trending.json'), { date: new Date().toISOString().slice(0, 10), countries, sample: true });
console.log(`Created ${apps.length} demo apps. Run "npm run build" to preview.`);
