// Screenshot lightbox
document.addEventListener('click', (e) => {
  const img = e.target.closest('.shots img');
  if (img) {
    const lb = document.createElement('div');
    lb.className = 'lb';
    lb.innerHTML = `<img src="${img.dataset.full || img.src}" alt="">`;
    lb.onclick = () => lb.remove();
    document.body.appendChild(lb);
  }
});

// Client-side search with category / sub-category filters
(function () {
  const box = document.getElementById('q');
  const out = document.getElementById('s-results');
  if (!box || !out) return;
  const count = document.getElementById('s-count');
  const fCat = document.getElementById('f-cat'), fSub = document.getElementById('f-sub'), fSort = document.getElementById('f-sort');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let index = [];

  const render = () => {
    const q = box.value.trim().toLowerCase();
    const cat = fCat?.value || '', sub = fSub?.value || '', sort = fSort?.value || 'rel';
    if (!q && !cat && !sub) { out.innerHTML = ''; count.textContent = `${index.length} apps indexed — type a name or pick a category`; return; }
    const terms = q ? q.split(/\s+/) : [];
    const hits = index
      .filter((a) => (!cat || a.c.includes(cat)) && (!sub || a.g === sub))
      .map((a) => {
        const hay = `${a.t} ${a.d} ${a.g} ${a.p}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return null;
        const t = a.t.toLowerCase();
        return { a, score: (q && t.startsWith(q) ? 3 : 0) + (q && t.includes(q) ? 2 : 0) + (a.r || 0) / 5 };
      })
      .filter(Boolean)
      .sort((x, y) => sort === 'r' ? (y.a.r || 0) - (x.a.r || 0) : sort === 'i' ? y.a.n - x.a.n : y.score - x.score)
      .slice(0, 96);
    count.textContent = `${hits.length} result${hits.length === 1 ? '' : 's'}${q ? ` for “${box.value}”` : ''}`;
    out.innerHTML = hits.map(({ a }) => `<a class="card" href="/app/${a.s}/"><img src="${esc(a.i)}" alt="" loading="lazy" width="64" height="64"><span class="card-t">${esc(a.t)}</span><span class="card-d">${esc(a.d)}</span><span class="card-m">${a.r ? '<span class="rt">★ ' + a.r + '</span>' : ''}<span>${esc(a.g)}</span></span></a>`).join('');
  };

  const sync = () => {
    const u = new URLSearchParams();
    if (box.value) u.set('q', box.value);
    if (fCat?.value) u.set('cat', fCat.value);
    if (fSub?.value) u.set('sub', fSub.value);
    history.replaceState(null, '', u.toString() ? `?${u}` : location.pathname);
    render();
  };

  fetch('/search-index.json').then((r) => r.json()).then((d) => {
    index = d;
    const u = new URLSearchParams(location.search);
    box.value = u.get('q') || '';
    if (fCat) fCat.value = u.get('cat') || '';
    if (fSub) fSub.value = u.get('sub') || '';
    render();
  });
  box.addEventListener('input', sync);
  [fCat, fSub, fSort].forEach((el) => el && el.addEventListener('change', sync));
})();

// Category pages: sub-category chips, sorting and "Load more"
(function () {
  const bar = document.querySelector('.filters[data-cat]');
  if (!bar) return;
  const grid = bar.parentElement.querySelector('.grid');
  const more = bar.parentElement.querySelector('.more');
  const empty = bar.parentElement.querySelector('.f-empty');
  const sortSel = document.getElementById('sort');
  const cards = [...grid.children];
  const STEP = 48;
  let shown = STEP;
  let sub = new URLSearchParams(location.search).get('sub') || '';

  const apply = () => {
    const key = sortSel.value;
    cards.sort((a, b) => key === 'n' ? a.dataset.n.localeCompare(b.dataset.n)
      : key === 'u' ? (b.dataset.u || '').localeCompare(a.dataset.u || '')
      : Number(b.dataset[key]) - Number(a.dataset[key]));
    const match = cards.filter((c) => !sub || c.dataset.g === sub);
    cards.forEach((c) => (c.hidden = true));
    match.forEach((c, i) => { grid.appendChild(c); c.hidden = i >= shown; });
    more.hidden = match.length <= shown;
    empty.hidden = match.length > 0;
  };

  // On the main category page, chips without their own page filter instantly
  bar.querySelectorAll('.sub').forEach((chip) => {
    if (!chip.getAttribute('href').includes('?sub=') && chip.dataset.sub !== '') return;
    chip.addEventListener('click', (e) => {
      if (location.pathname !== `/category/${bar.dataset.cat}/`) return;
      e.preventDefault();
      sub = chip.dataset.sub;
      shown = STEP;
      bar.querySelectorAll('.sub').forEach((c) => c.classList.toggle('on', c === chip));
      history.replaceState(null, '', sub ? `?sub=${sub}` : location.pathname);
      apply();
    });
  });
  if (sub) bar.querySelectorAll('.sub').forEach((c) => c.classList.toggle('on', c.dataset.sub === sub));

  sortSel.addEventListener('change', () => { shown = STEP; apply(); });
  more.addEventListener('click', () => { shown += STEP; apply(); });
  apply();
})();

// Download page countdown
(function () {
  const wait = document.getElementById('dl-wait');
  if (!wait) return;
  const links = document.getElementById('dl-links');
  const num = document.getElementById('dl-count');
  const prog = wait.querySelector('.prog');
  const total = Number(wait.dataset.seconds) || 0;
  let left = total;
  const tick = () => {
    num.textContent = left;
    prog.style.strokeDashoffset = total ? 327 * (1 - left / total) : 327;
    if (left <= 0) { wait.hidden = true; links.hidden = false; return; }
    left--;
    setTimeout(tick, 1000);
  };
  tick();
})();

// Copy-link button
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  navigator.clipboard?.writeText(b.dataset.copy).then(() => {
    const t = b.textContent;
    b.textContent = 'Copied!';
    setTimeout(() => (b.textContent = t), 1500);
  });
});

// Visitor country: saved choice → Cloudflare (/cc, once per session) → timezone/language
const Country = (function () {
  const live = (document.body.dataset.ccLive || '').split(',').filter(Boolean);
  const def = document.body.dataset.ccDefault || live[0] || '';
  const ls = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
  const ss = (k, v) => { try { return v === undefined ? sessionStorage.getItem(k) : sessionStorage.setItem(k, v); } catch { return null; } };
  const flag = (cc) => `<img class="flag" src="/flags/${cc}.svg" alt="" width="20" height="15">`;
  const guess = () => {
    const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').split('/').pop();
    const m = { Karachi: 'pk', Kolkata: 'in', Calcutta: 'in', Dhaka: 'bd', Jakarta: 'id', Manila: 'ph', Ho_Chi_Minh: 'vn', Bangkok: 'th', Kuala_Lumpur: 'my', Sao_Paulo: 'br', Mexico_City: 'mx', Berlin: 'de', Paris: 'fr', Madrid: 'es', Rome: 'it', Istanbul: 'tr', Riyadh: 'sa', Dubai: 'ae', Cairo: 'eg', Lagos: 'ng', Nairobi: 'ke', Johannesburg: 'za', London: 'gb', Toronto: 'ca', Sydney: 'au', Melbourne: 'au', Tokyo: 'jp', Seoul: 'kr', Kathmandu: 'np', Colombo: 'lk' };
    if (m[tz]) return m[tz];
    return ((navigator.language || '').split('-')[1] || '').toLowerCase();
  };
  const pick = (c) => (live.includes(c) ? c : def);
  const detect = () => {
    const saved = ls('cc-home');
    if (saved && live.includes(saved)) return Promise.resolve(saved);
    const cached = ss('cc-detected');
    if (cached) return Promise.resolve(pick(cached));
    return fetch('/cc').then((r) => r.json()).then((d) => (d.country || '').toLowerCase() || guess()).catch(guess)
      .then((c) => { ss('cc-detected', c || ''); return pick(c); });
  };
  const clear = () => { try { localStorage.removeItem('cc-home'); localStorage.removeItem('cc'); } catch {} };
  return { live, flag, detect, choose: (c) => ls('cc-home', c), saved: () => ls('cc-home'), clear };
})();

// Header country button
(function () {
  const btn = document.getElementById('cc-btn');
  if (!btn || !Country.live.length) return;
  Country.detect().then((cc) => {
    if (!cc) return;
    btn.querySelector('.cc-f').innerHTML = Country.flag(cc);
    btn.querySelector('.cc-c').textContent = cc.toUpperCase();
  });
})();

// Homepage "Trending in <visitor's country>"
(function () {
  const box = document.getElementById('trending');
  if (!box) return;
  const gridEl = document.getElementById('tr-grid');
  const nameEl = document.getElementById('tr-name');
  const link = document.getElementById('tr-link');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let type = 'games', data = null, cc = document.body.dataset.ccDefault;

  const render = () => {
    if (!data) return;
    nameEl.innerHTML = `${Country.flag(data.cc || cc)} ${esc(data.name)}`;
    link.href = `/trending/${cc}/`;
    gridEl.innerHTML = `<div class="grid">${data[type].map((a) => `<a class="card" href="/app/${a.s}/"><img src="${esc(a.i)}" alt="${esc(a.t)} icon" loading="lazy" width="64" height="64"><span class="card-t">${esc(a.t)}</span><span class="card-d">${esc(a.d)}</span><span class="card-m">${a.r ? '<span class="rt">★ ' + a.r + '</span>' : ''}<span>${esc(a.v)}</span></span></a>`).join('')}</div>`;
  };
  const load = () => fetch(`/trending/${cc}.json`).then((r) => r.json()).then((d) => { data = d; render(); }).catch(() => {});

  Country.detect().then((c) => { if (c && c !== cc) { cc = c; load(); } });
  box.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
    type = b.dataset.type;
    box.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    data ? render() : load();
  }));
})();

// Country page: "Show this country on my homepage" (only this saves a choice)
(function () {
  const box = document.getElementById('home-cc');
  if (!box) return;
  const cc = box.dataset.cc;
  const setBtn = box.querySelector('.set-home');
  const isSet = box.querySelector('.is-home');
  const show = () => {
    const mine = Country.saved() === cc;
    setBtn.hidden = mine;
    isSet.hidden = !mine;
  };
  setBtn.addEventListener('click', () => { Country.choose(cc); show(); });
  box.querySelector('.reset-home').addEventListener('click', () => { Country.clear(); try { sessionStorage.removeItem('cc-detected'); } catch {} show(); });
  show();
})();

// Homepage: show "Reset to my location" when the visitor picked a country
(function () {
  const r = document.getElementById('tr-reset');
  if (!r || !Country.saved()) return;
  r.hidden = false;
  r.addEventListener('click', () => { Country.clear(); try { sessionStorage.removeItem('cc-detected'); } catch {} location.reload(); });
})();

// Country filter on /trending/
(function () {
  const f = document.getElementById('cc-filter');
  if (!f) return;
  const cards = [...document.querySelectorAll('#cc-all .cc-card')];
  f.addEventListener('input', () => {
    const q = f.value.trim().toLowerCase();
    cards.forEach((c) => (c.hidden = q && !c.dataset.name.includes(q)));
  });
})();

// Devices without Google Play (Huawei/HarmonyOS, Amazon Fire): mirrors first,
// Play button last, and the matching install guide opened automatically.
(function () {
  const ua = navigator.userAgent || '';
  const huawei = /HuaweiBrowser|HMSCore|HarmonyOS|PetalSearch/i.test(ua);
  const fire = /\bSilk\b|\bAFT[A-Z]|\bKF[A-Z]{2,}\b/.test(ua);
  const tv = fire || /Android TV|GoogleTV|SmartTV|BRAVIA|\bTV\b/i.test(ua);
  if (tv) document.getElementById('t-tv')?.click();
  if (!huawei && !fire) return;
  document.body.classList.add('no-play');
  if (huawei) document.getElementById('t-huawei')?.click();
  document.querySelectorAll('.noplay-note').forEach((n) => (n.hidden = false));

  const links = document.getElementById('dl-links');
  if (links) {
    const play = links.querySelector('.btn-play');
    const mirrors = links.querySelector('.mirrors');
    const or = links.querySelector('.dl-or');
    if (play && mirrors && or) {
      links.insertBefore(mirrors, play);
      or.textContent = 'Only if Google Play is installed:';
      links.insertBefore(or, play);
      const small = play.querySelector('small');
      if (small) small.textContent = 'GET IT ON';
    }
  }
  const box = document.querySelector('.dl-box .btn-play');
  if (box) box.classList.add('play-dim');
})();

// Dark / light mode toggle (follows the device setting until the visitor picks)
(function () {
  const btn = document.getElementById('theme-btn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  });
})();

// Instant search suggestions in the header and homepage search boxes
(function () {
  const forms = [...document.querySelectorAll('form.top-search, form.hero-search[action="/search/"]')];
  if (!forms.length) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let index = null, loading = null;
  const load = () => (index ? Promise.resolve(index) : (loading ||= fetch('/search-index.json').then((r) => r.json()).then((d) => (index = d))));

  forms.forEach((form) => {
    const input = form.querySelector('input[name="q"]');
    if (!input) return;
    const list = document.createElement('ul');
    list.className = 'ac';
    list.hidden = true;
    form.appendChild(list);
    let hits = [], sel = -1;

    const render = () => {
      const q = input.value.trim().toLowerCase();
      if (q.length < 2 || !index) { list.hidden = true; return; }
      const terms = q.split(/\s+/);
      hits = index
        .filter((a) => { const h = `${a.t} ${a.d} ${a.p}`.toLowerCase(); return terms.every((t) => h.includes(t)); })
        .map((a) => ({ a, s: (a.t.toLowerCase().startsWith(q) ? 3 : 0) + (a.t.toLowerCase().includes(q) ? 2 : 0) + (a.n || 0) / 1e10 }))
        .sort((x, y) => y.s - x.s).slice(0, 6).map((x) => x.a);
      sel = -1;
      list.innerHTML = hits.map((a) => `<li><a href="/app/${a.s}/"><img src="${esc(a.i)}" alt="" loading="lazy"><span><b>${esc(a.t)}</b><small>${esc(a.d)}${a.r ? ' · ★ ' + a.r : ''}</small></span></a></li>`).join('')
        + `<li class="ac-all"><a href="/search/?q=${encodeURIComponent(input.value.trim())}">${hits.length ? 'See all results' : 'No quick matches — search all'} →</a></li>`;
      list.hidden = false;
    };
    const mark = () => [...list.children].forEach((li, i) => li.classList.toggle('on', i === sel));

    input.addEventListener('focus', () => load().then(render));
    input.addEventListener('input', () => load().then(render));
    input.addEventListener('keydown', (e) => {
      if (list.hidden) return;
      const n = list.children.length;
      if (e.key === 'ArrowDown') { sel = (sel + 1) % n; mark(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = (sel - 1 + n) % n; mark(); e.preventDefault(); }
      else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); location.href = list.children[sel].querySelector('a').href; }
      else if (e.key === 'Escape') list.hidden = true;
    });
    document.addEventListener('click', (e) => { if (!form.contains(e.target)) list.hidden = true; });
  });
})();
