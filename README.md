# ApkNest — automated APK info & download site

A static website that builds itself:

1. **Fetch** (`npm run fetch`) pulls free apps from Google Play for 5 categories: Free Apps, Free Games, Trending in South Asia, Android TV & Fire TV, and Phones Without Play Store. For each app it grabs the name, logo, screenshots, version, Android requirement, rating, installs and changelog, and records a new version-history row whenever the version changes. Paid apps are skipped.
2. **Content** (`npm run content`) writes original page content with Google Gemini: intro, key features, benefits, use cases, pros/cons, what's new and FAQs. With no API key it falls back to a built-in template writer.
3. **Build** (`npm run build`) generates the site in `dist/`: homepage (with Recently updated and Top rated sections), a Latest page (recently updated and newly added), developer pages for developers with 2+ apps, category pages with sub-category filter chips, sorting and Load more, sub-category pages, app pages, search with category and sub-category filters, About/Contact/DMCA/Privacy/Disclaimer pages, `sitemap.xml`, `robots.txt` and SEO schema (SoftwareApplication, FAQ, Breadcrumbs).

Every app page has a **Download APK** button that opens a download page on your site (`/app/<name>/download/`): an 8-second countdown with an ad slot, then a **Google Play** button and buttons for **APKMirror, APKPure, Uptodown and APKCombo**. APKPure links go straight to the app page; the others open search results. The countdown length is set in `config.js` (`downloadPage.countdown`). Download pages are marked noindex so Google doesn't count them as thin content. Mirror links go to pages on those sites, never to direct file links (those expire within hours and break the mirrors' terms).

## Quick start

```bash
npm install
npm run demo        # builds a preview with fictional demo apps
npm run preview     # open http://localhost:3000
```

When you're ready for real data:

```bash
# Windows PowerShell:  $env:GEMINI_API_KEY="your-key"
export GEMINI_API_KEY=your-key   # free key: https://aistudio.google.com/apikey
npm run update                   # fetch → content → build (demo apps are removed)
```

## Download links

- **APKPure:** during the fetch, the script checks that the app's APKPure page exists (new apps first, each link re-checked every 90 days, up to `mirrorCheckPerRun` per run). If APKPure uses a different name, the corrected link is saved. If the app isn't on APKPure, the button opens APKPure search instead. If APKPure blocks the check, the standard link is kept.
- **APKMirror, Uptodown, APKCombo:** search links. These sites block automated checks.
- **Devices without Google Play:** Huawei/HarmonyOS (Huawei Browser) and Amazon Fire tablets and Fire TV are detected. Those visitors see a note, mirror buttons first and the Google Play button last, and the matching install guide tab opens automatically. Huawei phones using Chrome can't be told apart from other phones, so they see the normal layout, which still includes the mirrors and the Huawei install tab.

## Trending by country

Covers all ~140 Google Play countries. Each run fetches the top free apps and top free games charts for the 12 biggest countries (`trending.daily`), plus 30 others in rotation (`trending.perDay`), so every country is refreshed about every 5 days. Country names are added automatically, and you can add or remove codes in `trending.countries`. A country's page is created after its first chart fetch, so all countries are live within about 5 days.

- **Homepage:** the "🔥 Trending in …" section shows the visitor's own country automatically, with Games/Apps tabs and a country dropdown. A visitor's chosen country is remembered.
- **Country pages:** `/trending/us/`, `/trending/in/`, `/trending/pk/` and so on, plus an index at `/trending/` with popular countries and a searchable list of all countries. Each page shows ranked top games and apps and is listed in the sitemap.
- **Region-locked apps:** if an app is only on one country's Play Store (for example, India only), the script fetches it from that country, and the app page notes that it's region-locked.
- **Country detection:** on Cloudflare Pages, `functions/cc.js` reads the visitor's country from Cloudflare (free). Anywhere else, or if that fails, the page guesses from the browser's timezone and language.

Until an app has content it isn't shown, so a country's list is topped up with globally popular apps of the same type.

## How the site grows by itself

Every daily run does four things:

1. **Charts and searches:** pulls each category's sources (top charts for several countries, game sub-charts, search terms, seeds).
2. **Rotating keywords:** searches 8 new keywords from a pool of 50 each day (`discovery.terms`), so the whole pool gets covered about once a week. Add your own keywords to grow faster.
3. **Similar apps:** for 25 of your apps (rotating, most popular first) it fetches Google Play's "similar apps" list and adds the new ones. Games go to Free Games, others to Free Apps, and TV apps stay in Android TV. These links also power the "Similar apps" box on each page.
4. **Re-checks:** re-checks up to 250 existing apps (oldest-checked first) for new versions. Apps removed from Google Play or turned paid are hidden automatically.

New apps per run are capped by `discovery.maxNewPerRun` (default 150).

**Content queue:** apps without content are written first, **most popular first** (installs, then ratings), 40 per run. Existing pages only get their content rewritten after a new version **and** once the old content is 60+ days old (`ai.refreshDays`). The "What's new" box always shows the latest changelog anyway. If you started without an API key, template pages are upgraded to AI content automatically once you add one.

## Configure — `config.js`

- `site.name`, `site.url`, `site.contactEmail`: your brand and domain
- `site.adsenseClient`: your AdSense id; ad slots appear automatically. Replace the placeholder slot ids (`1111111111` etc.) in `scripts/build.js` with your real ad unit ids.
- `categories`: add search terms, top charts or package names (`seeds`) to each niche
- `subcategoryMinApps`: sub-categories come from each app's Play genre (Racing, Puzzle, Tools…). A sub-category gets its own page, like `/category/games/racing/`, once it has this many apps (default 3). Smaller ones still show as filter chips.
- `perSource`: how many apps each source adds per run (default 50)
- `recheckPerRun`, `discovery.*`, `ai.refreshDays`: see "How the site grows by itself"
- `ai.maxPerRun`: how many apps get AI content per run (protects the free Gemini quota)
- `localImages: true`: download logos and screenshots to your own site instead of loading them from Google

## Deploy and automate (free)

1. Push this folder to a GitHub repo.
2. Import the repo on **Vercel**. It reads `vercel.json` (build: `npm run build`, output: `dist`).
3. On GitHub: **Settings → Secrets and variables → Actions → New secret** named `GEMINI_API_KEY`.
4. The workflow in `.github/workflows/daily-update.yml` runs every day at 06:17 PKT, fetches new apps and versions, writes content and commits the changes. Vercel redeploys automatically. You can also run it manually from the **Actions** tab.

## Growing traffic

- Add more `seeds` and search terms per category. More pages means more chances to rank.
- Submit `sitemap.xml` in Google Search Console.
- Version history builds up over time, because each daily run records new versions as they appear.
- Apply for AdSense only after you have 30+ pages with real AI-written content. Template-only pages look thin to Google.

## Staying safe

- Only free apps are listed. Never add modded, cracked or "premium unlocked" links.
- Answer removal requests sent through the DMCA page quickly.
- Logos and screenshots belong to their developers. The Disclaimer page says so.
