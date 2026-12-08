import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data', 'apps');
export const DIST = path.join(ROOT, 'dist');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function slugify(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'app';
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

export function appFile(appId) {
  return path.join(DATA_DIR, `${appId}.json`);
}

export function loadAllApps() {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => readJson(path.join(DATA_DIR, f)))
    .filter(Boolean);
}

export function writeFile(rel, content) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// Trending countries from config: [{ code, name }] sorted by name
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
export function trendingCountries(trending) {
  const raw = trending?.countries || '';
  const codes = typeof raw === 'string' ? raw.split(/\s+/).filter(Boolean) : Object.keys(raw);
  return [...new Set(codes.map((c) => c.toLowerCase()))]
    .map((code) => ({ code, name: (typeof raw === 'object' && raw[code]) || regionNames.of(code.toUpperCase()) || code.toUpperCase() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
