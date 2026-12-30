// ─────────────────────────────────────────────────────────────
//  ApkNest — site configuration. Edit this file, then run:
//    npm run update     (fetch apps + write content + build)
// ─────────────────────────────────────────────────────────────
export default {
  site: {
    name: 'ApkNest',
    tagline: 'Safe, original APKs for every Android device',
    url: 'https://apknest.app', // your real domain (used in sitemap, canonical tags)
    contactEmail: 'fahimgul338@gmail.com',
    language: 'en',
    // Google AdSense publisher id, e.g. 'ca-pub-1234567890'. Leave empty to show no ads.
    adsenseClient: '',
    // Google Analytics 4 measurement id, e.g. 'G-XXXXXXX'. Optional.
    gaId: '',
  },

  // Google Play region/language used when fetching app data
  play: { country: 'us', lang: 'en' },

  // Download images (icons + screenshots) to your own site instead of
  // loading them from Google's servers. Faster pages, uses more disk.
  localImages: false,
  maxScreenshots: 8,

  // AI content writer (Google Gemini). Put your key in the GEMINI_API_KEY
  // environment variable (free key: https://aistudio.google.com/apikey).
  // With no key, a built-in template writer is used instead.
  ai: {
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    fallbackModels: ['gemini-3.1-flash-lite', 'gemini-3.6-flash'],
    // Max apps to write content for per run (protects your free quota)
    maxPerRun: 1000,
    // Pause between AI calls in ms (free tier rate limits)
    delayMs: 4500,
    // Re-write an app's content after a new version only if the old content is
    // at least this many days old (saves quota; "What's new" always stays current)
    refreshDays: 60,
  },

  // Sub-categories come from each app's Play genre. A sub-category gets its own
  // page (good for SEO) once it has at least this many apps; smaller ones still
  // appear as filters.
  subcategoryMinApps: 3,
  // Pages below these sizes are still built, but marked noindex and left out of the sitemap.
  seo: { subcategoryIndexMinApps: 8, developerIndexMinApps: 5 },

  // Max apps fetched per category source per run (Play allows up to ~200)
  perSource: 30,

  // APKPure link checks per run (new apps first; each link re-checked every 90 days)
  mirrorCheckPerRun: 200,

  // Existing apps re-checked per run for new versions (oldest-checked first)
  recheckPerRun: 150,
  featured: {
    title: '🎮 Our games',
    subtitle: 'Made by the ApkNest — free on Google Play',
    apps: [
      'com.mindrivals.app',
      'com.cortexlabstudios.boxstead',
      'com.cortexlabstudios.drawline',
    ],
  },

  // ── Trending by country ─────────────────────────────────────
  // Top free apps + games charts are fetched for each country daily.
  // Visitors see their own country's trending list on the homepage
  // (detected automatically), and every country gets a /trending/xx/ page.
  trending: {
    default: 'us',     // shown when a visitor's country has no chart yet
    perChart: 30,      // apps per chart per country
    // Refreshed every day (biggest audiences)
    daily: ['us', 'in', 'pk', 'gb', 'br', 'id', 'bd', 'ph', 'de', 'sa', 'ae', 'ng'],
    // Every other country below is refreshed in rotation, this many per day.
    // ~140 others / 30 per day → each country refreshed about every 5 days.
    perDay: 30,
    // All Google Play countries (2-letter codes). Names are filled in automatically.
    countries: `
      ae ag ao ar at au az ba bb bd be bf bg bh bj bo br bs bw by bz ca ch ci cl cm co cr cy cz
      de dk do dz ec ee eg es fi fj fr ga gb ge gh gr gt hk hn hr ht hu id ie il in iq is it jm
      jo jp ke kg kh kr kw kz la lb li lk lt lu lv ly ma md me mg mk ml mm mn mo mt mu mx my mz
      na ne ng ni nl no np nz om pa pe pg ph pk pl pr ps pt py qa ro rs rw sa se sg si sk sn sv
      tg th tj tm tn tr tt tw tz ua ug us uy uz ve vn ye za zm zw`,
  },

  // ── Auto-discovery: grows the site every day without manual work ──
  discovery: {
    // Pull Google Play "similar apps" from this many of your apps per run
    // (rotates through your catalogue, most popular first)
    similarFrom: 25,
    // Cap on brand-new apps added per run from discovery
    maxNewPerRun: 40,
    // How many keywords from the pool below to search per run (rotates daily)
    termsPerRun: 8,
    // Keyword pool → category. Add as many as you like.
    terms: [
      ['file manager', 'apps'], ['vpn', 'apps'], ['browser', 'apps'], ['keyboard', 'apps'],
      ['pdf reader', 'apps'], ['qr scanner', 'apps'], ['screen recorder', 'apps'], ['video editor', 'apps'],
      ['music player', 'apps'], ['calculator', 'apps'], ['weather', 'apps'], ['translator', 'apps'],
      ['cleaner', 'apps'], ['launcher', 'apps'], ['wallpaper', 'apps'], ['fitness', 'apps'],
      ['quran', 'apps'], ['urdu keyboard', 'apps'], ['learn english', 'apps'], ['photo collage', 'apps'],
      ['puzzle game', 'games'], ['racing game', 'games'], ['offline games', 'games'], ['shooting game', 'games'],
      ['car simulator', 'games'], ['bike game', 'games'], ['word game', 'games'], ['zombie game', 'games'],
      ['football game', 'games'], ['horror game', 'games'], ['idle game', 'games'], ['strategy game', 'games'],
      ['cricket game', 'games'], ['ludo', 'games'], ['carrom', 'games'],
      ['bus simulator', 'games'], ['truck driving', 'games'], ['kabaddi', 'games'],
      ['fire tv', 'android-tv'], ['smart tv browser', 'android-tv'], ['tv cast', 'android-tv'],
      ['live tv', 'android-tv'], ['media center', 'android-tv'], ['screen mirroring', 'android-tv'],
      ['video call', 'no-play-store'], ['social media', 'no-play-store'], ['email app', 'no-play-store'],
      ['maps navigation', 'no-play-store'], ['banking', 'no-play-store'], ['food delivery', 'no-play-store'],
    ],
  },

  // ── The four niches ─────────────────────────────────────────
  // Each category can pull apps from: Play top charts (list), Play search
  // terms (search) and fixed package names (seeds). Only FREE apps are kept.
  categories: [
    {
      slug: 'apps',
      name: 'Free Apps',
      icon: '📱',
      device: 'phone',
      description: 'Popular free Android apps — original, unmodified APKs with full version history.',
      sources: [
        { type: 'list', collection: 'TOP_FREE', category: 'APPLICATION' },
        { type: 'list', collection: 'TOP_FREE', category: 'APPLICATION', country: 'pk' },
        { type: 'search', term: 'video player' },
        { type: 'search', term: 'photo editor' },
      ],
      seeds: ['org.videolan.vlc', 'com.whatsapp', 'org.telegram.messenger'],
    },
    {
      slug: 'games',
      name: 'Free Games',
      icon: '🎮',
      device: 'phone',
      description: 'Top free Android games with install guides, requirements and update history.',
      sources: [
        { type: 'list', collection: 'TOP_FREE', category: 'GAME' },
        { type: 'list', collection: 'GROSSING', category: 'GAME' },
        { type: 'list', collection: 'TOP_FREE', category: 'GAME_PUZZLE' },
        { type: 'list', collection: 'TOP_FREE', category: 'GAME_RACING' },
        { type: 'list', collection: 'TOP_FREE', category: 'GAME_ACTION' },
      ],
      seeds: ['com.dts.freefireth', 'com.tencent.ig', 'com.ludo.king'],
    },
    {
      slug: 'android-tv',
      name: 'Android TV & Fire TV',
      icon: '📺',
      device: 'tv',
      description: 'Apps that run on Android TV, Google TV, Fire TV Stick and TV boxes — with sideloading guides.',
      sources: [
        { type: 'search', term: 'android tv launcher' },
        { type: 'search', term: 'iptv player' },
        { type: 'search', term: 'tv remote control' },
      ],
      seeds: ['org.xbmc.kodi', 'com.plexapp.android', 'com.esaba.downloader', 'com.netflix.mediaclient'],
    },
    {
      slug: 'no-play-store',
      name: 'For Phones Without Play Store',
      icon: '🛡️',
      device: 'huawei',
      description: 'Essential apps for Huawei, Honor and other phones without Google Play — and how to install them.',
      sources: [{ type: 'search', term: 'messenger' }],
      seeds: [
        'com.whatsapp', 'com.instagram.android', 'com.facebook.katana', 'com.zhiliaoapp.musically',
        'com.spotify.music', 'com.snapchat.android', 'com.google.android.youtube',
      ],
    },
  ],

  // Download page shown before the mirror links (countdown in seconds; 0 = none)
  downloadPage: { countdown: 8 },

  // Trusted mirror sites linked from every download box. {id} = package name,
  // {q} = app name, {slug} = app-name-like-this. These are search/app-page links, never direct file links.
  mirrors: [
    { name: 'APKMirror', url: 'https://www.apkmirror.com/?post_type=app_release&searchtype=apk&s={id}' },
    // APKPure: direct app page, verified during fetch; falls back to search if not found
    { name: 'APKPure', key: 'apkpure', url: 'https://apkpure.com/{slug}/{id}', fallback: 'https://apkpure.com/search?q={id}' },
    { name: 'Uptodown', url: 'https://en.uptodown.com/android/search/{q}' },
    { name: 'APKCombo', url: 'https://apkcombo.com/search/{id}' },
  ],
};
