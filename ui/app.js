'use strict';
/* RV Launcher - antarmuka. Tanpa framework; semua aksi lewat window.rv (preload). */

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bridge = window.rv; // dari preload (contextBridge)

async function api(method, args) {
  const r = await bridge.call(method, args);
  if (!r.ok) { const e = new Error(r.error); e.aborted = Boolean(r.aborted); throw e; }
  return r.data;
}

const ACCENTS = [
  { id: 'radeon', name: 'Radeon (bawaan)', c: ['#ffe14d', '#ff8a1f', '#e0161f'] },
  { id: 'blue', name: 'Biru', c: ['#8fb4ff', '#2f62d8', '#1a2e7a'] },
  { id: 'green', name: 'Hijau', c: ['#9af0c0', '#2fb86c', '#14603a'] },
  { id: 'purple', name: 'Ungu', c: ['#c9b8ff', '#6b4bd1', '#39257d'] },
  { id: 'red', name: 'Merah', c: ['#ff9aa3', '#cc3f4a', '#7a1620'] },
  { id: 'teal', name: 'Teal', c: ['#8fe6ea', '#14a3a8', '#0a5659'] },
  { id: 'ember', name: 'Bara', c: ['#ffd27a', '#d9892a', '#cc3f4a'] },
  { id: 'ocean', name: 'Samudra', c: ['#6fd3e0', '#1f5fd0', '#14a3a8'] }
];
const LOADER_NAMES = { vanilla: 'Vanilla', fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', horizon: 'Horizon (Rust)' };
const ICONS = {
  home: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z"/></svg>',
  inst: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2 3 7v10l9 5 9-5V7zm0 2.2 6.4 3.5L12 11.2 5.6 7.7zM5 9.4l6 3.3v6.6l-6-3.3zm8 9.9v-6.6l6-3.3v6.6z"/></svg>',
  versi: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3 2 8l10 5 10-5zM3.4 12 2 12.7l10 5 10-5-1.4-.7L12 16zm0 4L2 16.7l10 5 10-5-1.4-.7L12 20z"/></svg>',
  mods: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H2V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"/></svg>',
  res: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z"/></svg>',
  shader: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 1l2.6 7.4L22 11l-7.4 2.6L12 21l-2.6-7.4L2 11l7.4-2.6z"/></svg>',
  set: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 000-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 00-1.7-1L15 3.4h-4l-.4 2.6a7.4 7.4 0 00-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 000 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z"/></svg>',
  about: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-6h2zm0-8h-2V7h2z"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M5 20h14v-2H5zM12 3v10.2l3.6-3.6L17 11l-5 5-5-5 1.4-1.4L11 13.2V3z"/></svg>'
};
const NAV = [['home', 'Beranda'], ['inst', 'Instansi'], ['versi', 'Versi'], ['mods', 'Mod'], ['res', 'Resource Packs'], ['shader', 'Shader Packs'], ['set', 'Pengaturan'], ['about', 'Tentang']];
const PACK_NAME = { res: 'resourcepacks', shader: 'shaderpacks' };

const S = {
  page: 'home', settings: {}, info: {}, instances: [], accounts: { selected: '', list: [] },
  versions: null, loaderList: [], loaderLoading: false,
  form: { name: '', mc: '', snap: false, loader: 'vanilla', loaderVersion: '', ram: 0 },
  pk: { tab: 'installed', q: '', results: [], loading: false },
  cm: { tab: 'baru', q: '', results: [], loading: false, picked: null },
  mods: { tab: 'installed', list: [], results: [], q: '', loading: false },
  setTab: 'tampilan', q: '', vtype: 'release', packs: [], artUrl: '', dl: null, running: null, log: [], logAll: [], menuOpen: false, maximized: false
};

/* ---------- util ---------- */
const fmtMB = (b) => { const m = b / 1048576; return m >= 10 ? Math.round(m) : m.toFixed(1).replace('.', ','); };
const fmtGB = (mb) => (mb / 1024).toFixed(1).replace('.', ',').replace(',0', '');
const active = () => S.instances.find((i) => i.id === S.settings.activeInstance) || S.instances[0] || null;
const selAcc = () => S.accounts.list.find((a) => a.id === S.accounts.selected) || S.accounts.list[0] || null;
const ramOf = (i) => i.ram || S.settings.defaultRam || S.info.autoRamMB || 2048;
const javaFor = (mc) => { const [, mi, pa] = mc.split('.').map(Number); if (mi > 20 || (mi === 20 && (pa || 0) >= 5)) return 'Java 21'; if (mi >= 18) return 'Java 17'; if (mi === 17) return 'Java 16'; return 'Java 8'; };

function toast(msg, err = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), err ? 7000 : 3800);
}
const fail = (e) => { if (!e.aborted) toast(e.message || String(e), true); };

function avatar(acc, big = false) {
  if (!acc) return `<div class="av ${big ? 'big' : ''}">?</div>`;
  const letter = esc((acc.name || '?')[0].toUpperCase());
  const img = acc.type === 'msa' ? `<img src="https://mc-heads.net/avatar/${esc(acc.uuid)}/${big ? 128 : 64}" alt="">` : '';
  return `<div class="av ${big ? 'big' : ''}">${letter}${img}</div>`;
}

function dialog(html) { const o = $('#overlay'); o.innerHTML = html; o.classList.add('show'); }
function closeDialog() { const o = $('#overlay'); o.classList.remove('show'); o.innerHTML = ''; }
function confirmBox(title, text, ok = 'Ya') {
  return new Promise((res) => {
    dialog(`<div class="dlg"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="end"><button class="btn" data-x="no">Batal</button><button class="btn primary" data-x="yes">${esc(ok)}</button></div></div>`);
    $('#overlay').onclick = (e) => { const x = e.target.closest('[data-x]'); if (!x) return; closeDialog(); $('#overlay').onclick = null; res(x.dataset.x === 'yes'); };
  });
}

/* ---------- tema ---------- */
function applyTheme() {
  const s = S.settings;
  const a = ACCENTS.find((x) => x.id === s.accent) || ACCENTS[0];
  const r = document.documentElement.style;
  r.setProperty('--c1', a.c[0]); r.setProperty('--c2', a.c[1]); r.setProperty('--c3', a.c[2]);
  document.body.classList.toggle('glass', Boolean(s.glass));
  document.body.classList.toggle('anim', Boolean(s.animations));
  $('#bgdim').style.opacity = String(Math.min(0.85, Math.max(0, (Number(s.dim) - 40) / 100)));
}
async function applyBg() {
  const url = S.settings.background ? await api('bg.url') : '';
  $('#bgimg').style.backgroundImage = url ? `url("${url}")` : 'none';
  S.artUrl = S.settings.popupArt ? await api('art.url') : '';
}

/* ---------- render ---------- */
function renderChrome() {
  const a = selAcc();
  $('#who').textContent = a ? a.name : 'Akun';
  $('#nav').innerHTML = NAV.map(([id, n]) => `<button class="${S.page === id || (S.page === 'create' && id === 'inst') ? 'on' : ''}" data-act="goto" data-page="${id}">${ICONS[id]}<span>${n}</span></button>`).join('');
  renderStatus();
}

function renderStatus() {
  const cur = active();
  const label = S.running ? 'Game berjalan' : S.dl ? (S.dl.paused ? 'Dijeda' : 'Mengunduh…') : 'Siap';
  $('#status').innerHTML = `<div class="l"><div class="st ${S.dl || S.running ? 'busy' : ''}"><i></i>${label}</div></div>
    <div class="r"><span style="display:flex;align-items:center;gap:8px">${ICONS.inst}Minecraft ${cur ? esc(cur.mc) : '-'}</span><span class="sep"></span><span>RV Launcher v${esc(S.info.version || '')}</span><span class="heart">&#9829;</span></div>`;
}

const PAGES = () => ({ home: pageHome, inst: pageInst, versi: pageVersi, create: pageCreate, mods: pageMods, res: () => pagePacks('res'), shader: () => pagePacks('shader'), akun: pageAkun, set: pageSet, about: pageAbout });

function renderView() {
  $('#view').innerHTML = PAGES()[S.page]();
  if (S.page === 'create') bindCreate();
  if (S.page === 'set') bindSet();
}

function render() { renderChrome(); renderView(); }

function filtered() {
  const q = S.q.trim().toLowerCase();
  return S.instances.filter((i) => !q || i.name.toLowerCase().includes(q) || i.mc.includes(q));
}

function instRow(i, full) {
  const cur = active();
  const running = S.running === i.id;
  const busy = Boolean(S.dl);
  const loader = i.loader === 'vanilla' ? 'Vanilla' : `${LOADER_NAMES[i.loader]} • ${esc((i.loaderVersion || '').replace(i.mc + '-', ''))}`;
  const acts = full ? `<div class="rowacts">
      <button class="btn sm" data-act="inst-edit" data-id="${i.id}">Edit</button>
      <button class="btn sm" data-act="inst-folder" data-id="${i.id}">Folder</button>
      <button class="btn sm" data-act="inst-dup" data-id="${i.id}">Salin</button>
      <button class="btn sm" data-act="inst-log">Log</button>
      <button class="btn sm danger" data-act="inst-del" data-id="${i.id}">Hapus</button></div>` : '';
  return `<div class="irow ${cur && cur.id === i.id ? 'sel' : ''}" data-act="pick" data-id="${i.id}">
    <div class="tile"><img src="cube.svg" alt=""></div>
    <div class="info"><b>${esc(i.name)}</b><small>${esc(i.mc)} · ${loader} <span class="badge ${running ? 'run' : ''}">${running ? 'Berjalan' : 'Siap'}</span></small>${acts}</div>
    <div class="go"><button class="play" data-act="play" data-id="${i.id}" ${busy || S.running ? 'disabled' : ''}>${busy || S.running ? '' : '<svg viewBox="0 0 24 24"><path d="M6 3l15 9-15 9z" fill="currentColor"/></svg>'}${running ? 'Berjalan' : busy ? 'Menyiapkan…' : 'Mainkan'}</button>
    ${full ? '' : `<button class="more" data-act="inst-menu" data-id="${i.id}" title="Opsi">&#8943;</button>`}</div></div>`;
}

function pageHome() {
  if (!S.instances.length) {
    return `<div class="glass panel empty"><h1>Belum ada instance</h1><p class="muted" style="margin-bottom:22px">Buat instance pertama untuk mulai bermain.</p><button class="btn primary" data-act="goto" data-page="create">Buat instance</button></div>`;
  }
  const list = filtered().slice().sort((a, b) => (b.lastPlayed || b.createdAt || 0) - (a.lastPlayed || a.createdAt || 0)).slice(0, 4);
  return `<div class="glass panel"><h2><img src="cube.svg" alt="">Instansi<span class="grow"></span><button class="btn sm" data-act="goto" data-page="inst">Lihat semua</button><button class="btn sm primary" data-act="goto" data-page="create">+ Buat instance</button></h2>
    ${list.map((i) => instRow(i, false)).join('') || '<p class="muted">Tidak ada instance yang cocok dengan pencarian.</p>'}</div>`;
}

function pageInst() {
  const list = filtered();
  return `<div class="glass panel"><h2><img src="cube.svg" alt="">Semua instansi<span class="grow"></span><button class="btn sm primary" data-act="goto" data-page="create">+ Buat instance</button></h2>
    ${list.map((i) => instRow(i, true)).join('') || '<p class="muted">Belum ada instance.</p>'}</div>`;
}

const VTYPES = [['release', 'Rilis'], ['snapshot', 'Snapshot'], ['old', 'Lama']];
function pageVersi() {
  const q = S.q.trim().toLowerCase();
  const typeOk = (v) => (S.vtype === 'old' ? v.type.startsWith('old_') : v.type === S.vtype);
  const list = (S.versions || []).filter((v) => typeOk(v) && (!q || v.id.toLowerCase().includes(q))).slice(0, 150);
  const rows = S.versions ? list.map((v) => `<div class="vrow"><b>${esc(v.id)}</b><span>${esc(String(v.time || '').slice(0, 10))}</span><button class="btn sm primary" data-act="ver-use" data-v="${esc(v.id)}">Buat instance</button></div>`).join('') : '<p class="muted">Memuat daftar versi…</p>';
  return `<div class="glass panel"><h2><svg width="26" height="26" viewBox="0 0 24 24" style="color:var(--c2)">${ICONS.versi.replace(/<svg[^>]*>|<\/svg>/g, '')}</svg>Versi Minecraft<span class="grow"></span>
    <span class="tabs">${VTYPES.map(([id, n]) => `<button class="${S.vtype === id ? 'on' : ''}" data-act="vtype" data-v="${id}">${n}</button>`).join('')}</span></h2>${rows || '<p class="muted">Tidak ada versi yang cocok.</p>'}</div>`;
}

const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
function pagePacks(kind) {
  const cur = active();
  const title = kind === 'res' ? 'Resource Packs' : 'Shader Packs';
  if (!cur) return `<div class="glass panel empty"><h1>Belum ada instance</h1><p class="muted">Buat instance dulu.</p></div>`;
  const hz = cur.loader === 'horizon';
  const note = kind === 'shader' ? (hz ? '<p class="muted" style="margin-bottom:12px">Pilih paketnya di dalam game: Options &gt; Video Settings &gt; Shaders &gt; Shader Packs. Hanya satu yang aktif.</p>' : '<p class="muted" style="margin-bottom:12px">Shader butuh Iris (Fabric/NeoForge) atau OptiFine terpasang di instance ini.</p>') : '';
  const tabs = hz ? `<div class="tabs" style="margin-bottom:12px"><button class="${S.pk.tab === 'installed' ? 'on' : ''}" data-act="pktab" data-v="installed">Terpasang</button><button class="${S.pk.tab === 'browse' ? 'on' : ''}" data-act="pktab" data-v="browse">Jelajah Horizon</button></div>` : '';
  let rows;
  if (hz && S.pk.tab === 'browse') {
    rows = `<div class="toolbar"><input class="in-t" id="pk-q" placeholder="Cari di katalog Horizon…" value="${esc(S.pk.q)}"></div>` +
      (S.pk.loading ? '<p class="muted" style="padding:12px">Memuat katalog…</p>' : (S.pk.results.length ? '' : '<p class="muted" style="padding:12px">Tidak ada hasil untuk Minecraft ' + esc(cur.mc) + '.</p>')) +
      S.pk.results.map((x) => `<div class="mrow"><div class="ic">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : esc((x.name || '?')[0].toUpperCase())}</div><div class="nm"><b>${esc(x.name)}</b><span>${esc(x.summary)}</span></div><div class="vv">${x.compatible ? esc(x.version) : `untuk ${esc(x.game || '?')}`}${x.signed ? '' : ' · tanpa tanda tangan'}</div><button class="btn sm primary" data-act="pk-install" data-pid="${esc(x.id)}" ${x.compatible ? '' : 'disabled'}>Pasang</button></div>`).join('');
  } else {
    rows = S.packs.length ? S.packs.map((x) => `<div class="mrow"><div class="ic">${esc(x.name[0].toUpperCase())}</div><div class="nm"><b>${esc(x.name)}</b><span>${x.dir ? 'Folder' : fmtSize(x.size)}</span></div><button class="btn sm danger" data-act="pack-del" data-name="${esc(x.name)}">Hapus</button></div>`).join('')
      : '<p class="muted" style="padding:8px 4px">Belum ada paket. Tekan Tambah paket' + (hz ? ', buka tab Jelajah Horizon,' : '') + ' atau buka folder.</p>';
  }
  return `<div class="glass panel"><h2><span style="display:inline-flex;width:26px;height:26px;color:var(--c2)">${ICONS[kind]}</span>${title}<span class="grow"></span><span class="muted" style="font-size:13px;font-weight:500">${esc(cur.name)}</span>
    <button class="btn sm" data-act="pack-folder">Buka folder</button><button class="btn sm primary" data-act="pack-add">+ Tambah paket</button></h2>${note}${tabs}${rows}</div>`;
}

let pkTimer = null;
function searchPacks() {
  clearTimeout(pkTimer);
  pkTimer = setTimeout(async () => {
    const cur = active();
    const kind = PACK_NAME[S.page];
    if (!cur || cur.loader !== 'horizon' || !kind) return;
    S.pk.loading = true; renderView();
    try { S.pk.results = await api('registry.search', { id: cur.id, kind, query: S.pk.q }); } catch (e) { S.pk.results = []; fail(e); }
    S.pk.loading = false;
    if (PACK_NAME[S.page] === kind && S.pk.tab === 'browse') { renderView(); const q = $('#pk-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }, 300);
}

async function loadPacks() {
  const cur = active();
  const kind = PACK_NAME[S.page];
  if (!cur || !kind) return;
  try { S.packs = await api('packs.list', { id: cur.id, kind }); } catch (e) { fail(e); }
  if (PACK_NAME[S.page] === kind) renderView();
}

function aboutBody() {
  return `<div class="glass panel" style="line-height:1.7"><h2><img src="logo-rv.svg" alt="" style="height:34px">RV Launcher ${esc(S.info.version || '')}</h2>
    Versi PC dari keluarga RadeonLauncher. Proyek independen, tidak berafiliasi dengan Mojang Studios maupun Microsoft.<br>
    Minecraft adalah merek dagang Mojang AB / Microsoft Corporation. Game diunduh langsung dari server resmi Mojang.<br>
    Dibangun dengan Electron. Pencarian dan pemasangan mod memakai API Modrinth.</div>`;
}
function pageAbout() { return aboutBody(); }

function mcOptions() {
  if (!S.versions) return '<option>Memuat…</option>';
  const list = S.versions.filter((v) => v.type === 'release' || (S.form.snap && v.type === 'snapshot'));
  return list.map((v) => `<option value="${esc(v.id)}" ${v.id === S.form.mc ? 'selected' : ''}>${esc(v.id)}${v.type === 'release' ? ' (Rilis)' : ' (Snapshot)'}</option>`).join('');
}
function loaderOptions() {
  if (S.form.loader === 'vanilla') return '';
  if (S.loaderLoading) return '<option>Memuat…</option>';
  if (!S.loaderList.length) return '<option value="">Tidak tersedia untuk versi ini</option>';
  return S.loaderList.map((l) => `<option value="${esc(l.id)}" ${l.id === S.form.loaderVersion ? 'selected' : ''}>${esc(l.label)}</option>`).join('');
}
function ramLabel() { return S.form.ram ? fmtGB(S.form.ram) + ' GB' : `Otomatis (${fmtGB(S.info.autoRamMB || 2048)} GB)`; }

function createTabs() {
  return `<div class="tabs" style="margin-bottom:16px">${[['baru', 'Baru (manual)'], ['berkas', 'Impor modpack'], ['modrinth', 'Modpack Modrinth']].map(([id, n]) => `<button class="${S.cm.tab === id ? 'on' : ''}" data-act="cm-tab" data-v="${id}">${n}</button>`).join('')}</div>`;
}
function packInfoHtml(i) {
  return `<b>${esc(i.name)}</b><br><span class="muted">Minecraft ${esc(i.mc)} · ${esc(LOADER_NAMES[i.loader] || i.loader)}${i.loader !== 'vanilla' ? ' ' + esc(String(i.loaderVersion).replace(i.mc + '-', '')) : ''} · ${i.mods} mod</span>`;
}
function pagePackFile() {
  const p = S.cm.picked;
  return `<div class="glass" style="padding:18px;line-height:1.6;max-width:640px">
    <p style="margin-bottom:12px">Pilih berkas modpack <b>.mrpack</b> (format Modrinth). RV Launcher otomatis membuat instance, mengunduh versi Minecraft dan loader yang dibutuhkan, memasang semua mod, lalu menyalin konfigurasinya, tanpa langkah tambahan.</p>
    ${p ? `<div class="glass" style="padding:12px 14px;margin-bottom:14px">${packInfoHtml(p)}</div><button class="btn primary" data-act="cm-go">Pasang modpack ini</button> <button class="btn" data-act="cm-file">Pilih berkas lain</button>`
      : '<button class="btn primary" data-act="cm-file">Pilih berkas .mrpack</button>'}
    <p class="muted" style="margin-top:14px;font-size:12px">Modpack CurseForge (.zip) belum didukung karena CurseForge mewajibkan kunci API. Banyak modpack populer juga ada di tab Modpack Modrinth.</p></div>`;
}
function pagePackOnline() {
  const c = S.cm;
  return `<div class="toolbar"><input class="in-t" id="cm-q" placeholder="Cari modpack di Modrinth…" value="${esc(c.q)}"></div>` +
    (c.loading ? '<p class="muted" style="padding:12px">Mencari…</p>' : '') +
    c.results.map((x) => `<div class="mrow"><div class="ic">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : esc((x.title || '?')[0])}</div><div class="nm"><b>${esc(x.title)}</b><span>${esc(x.description)}</span></div><div class="vv">${Intl.NumberFormat('id-ID', { notation: 'compact' }).format(x.downloads)} unduhan</div><button class="btn sm primary" data-act="cm-pick" data-pid="${esc(x.id)}" data-title="${esc(x.title)}">Pasang</button></div>`).join('');
}
let cmTimer = null;
function searchPackOnline() {
  clearTimeout(cmTimer);
  cmTimer = setTimeout(async () => {
    S.cm.loading = true; if (S.page === 'create' && S.cm.tab === 'modrinth') render();
    try { S.cm.results = await api('modpack.search', { query: S.cm.q }); } catch (e) { fail(e); }
    S.cm.loading = false;
    if (S.page === 'create' && S.cm.tab === 'modrinth') { render(); const q = $('#cm-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }, 350);
}
function msSetupDialog() {
  dialog(`<div class="dlg" style="width:min(640px,94vw)"><h3>Siapkan login Microsoft</h3>
    <p class="muted" style="margin-bottom:10px">Microsoft mewajibkan setiap launcher punya "App ID" sendiri. Dibuat sekali, gratis (Anda mungkin diminta membuat akun Azure gratis).</p>
    <ol style="line-height:1.7;padding-left:20px;margin-bottom:12px">
      <li>Buka portal Azure &gt; Microsoft Entra ID &gt; App registrations &gt; <b>New registration</b>.</li>
      <li>Nama bebas. Jenis akun: <b>Personal Microsoft accounts only</b>. Kolom Redirect URI dikosongkan.</li>
      <li>Menu <b>Authentication</b> &gt; Advanced settings &gt; <b>Allow public client flows = Yes</b> &gt; Save.</li>
      <li>Salin <b>Application (client) ID</b> dan tempel di bawah.</li>
      <li>Ajukan persetujuan Mojang di formulir resmi (tanpa ini login berakhir error 403 walau ID benar).</li>
    </ol>
    <div class="end" style="justify-content:flex-start;gap:8px;margin:0 0 14px"><button class="btn sm" data-x="portal">Buka portal Azure</button><button class="btn sm" data-x="form">Buka formulir Mojang</button></div>
    <div class="field"><span class="lbl">Application (client) ID</span><input class="in-t" id="ms-id" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" spellcheck="false"></div>
    <div class="end"><button class="btn" data-x="no">Batal</button><button class="btn primary" data-x="save">Simpan dan masuk</button></div></div>`);
  $('#overlay').onclick = async (e) => {
    const x = e.target.closest('[data-x]'); if (!x) return;
    const v = x.dataset.x;
    if (v === 'portal') { api('open.external', { url: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade' }); return; }
    if (v === 'form') { api('open.external', { url: 'https://aka.ms/AppRegistration' }); return; }
    if (v === 'no') { closeDialog(); $('#overlay').onclick = null; return; }
    const id = $('#ms-id').value.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) { toast('App ID tidak valid. Salin persis dari "Application (client) ID".', true); return; }
    S.settings = await api('settings.set', { msClientId: id });
    closeDialog(); $('#overlay').onclick = null;
    toast('App ID disimpan. Tekan "Masuk Microsoft" lagi.');
    actions['acc-add']();
  };
}
async function runPackFlow(label, fn) {
  S.dl = { stage: 'Menyiapkan modpack…', percent: 0, name: label, mc: '', noPause: true }; renderDl();
  try {
    const r = await fn();
    S.instances = await api('instances.list');
    S.settings = await api('settings.get');
    S.cm.picked = null; S.page = 'home';
    toast(`Modpack siap: ${r.name} (Minecraft ${r.mc}, ${r.mods} mod).`);
  } catch (e) { if (!e.aborted) fail(e); S.instances = await api('instances.list').catch(() => S.instances); }
  S.dl = null; renderDl(); render();
}

function pageCreate() {
  const f = S.form;
  const maxRam = Math.max(2048, Math.min(16384, Math.floor((S.info.totalRamMB || 8192) / 512) * 512));
  const loaderVer = f.loader === 'vanilla' ? '-' : (f.loaderVersion || '-').replace(f.mc + '-', '');
  const ok = f.name.trim() && f.mc && (f.loader === 'vanilla' || f.loaderVersion);
  if (S.cm.tab !== 'baru') return `<h2 class="pt">Buat instance</h2>${createTabs()}${S.cm.tab === 'berkas' ? pagePackFile() : pagePackOnline()}`;
  return `<h2 class="pt">Buat instance</h2>${createTabs()}
  <div class="cols"><div>
    <div class="field"><span class="lbl">Nama</span><input class="in-t" id="f-name" maxlength="40" value="${esc(f.name)}" placeholder="Survival baru"></div>
    <div class="field"><span class="lbl">Versi Minecraft</span>
      <select class="in-s" id="f-mc">${mcOptions()}</select>
      <label class="muted" style="display:flex;gap:8px;margin-top:8px;align-items:center"><input type="checkbox" id="f-snap" ${f.snap ? 'checked' : ''}> Tampilkan snapshot</label></div>
    <div class="field"><span class="lbl">Loader</span><div class="pills">${Object.entries(LOADER_NAMES).map(([id, n]) => `<button class="pill ${f.loader === id ? 'on' : ''}" data-act="f-loader" data-v="${id}">${n}</button>`).join('')}</div></div>
    ${f.loader === 'horizon' ? `<div class="field"><div class="glass" style="padding:12px 14px;line-height:1.5"><b>Mesin Rust Horizon</b><br><span class="muted">Satu klik: unduh Minecraft ${esc(f.horizonMc || 'terbaru dari Horizon')}, Java, mesin Horizon, lalu siapkan datanya otomatis. Wajib akun Microsoft yang memiliki Minecraft Java (mode offline dan mod Fabric/Forge tidak didukung). Pertama kali butuh beberapa menit dan beberapa GB ruang.</span></div></div>` : ''}
    ${f.loader !== 'vanilla' ? `<div class="field"><span class="lbl">Versi ${LOADER_NAMES[f.loader]}</span><select class="in-s" id="f-lv">${loaderOptions()}</select></div>` : ''}
    <div class="field"><span class="lbl">RAM game: <b id="f-ram-l" style="color:#fff">${ramLabel()}</b></span><input type="range" id="f-ram" min="0" max="${maxRam}" step="512" value="${f.ram}"></div>
  </div>
  <div class="glass sum"><h3>Ringkasan</h3>
    <div class="r"><span>Versi</span><b>${esc(f.mc || '-')}</b></div>
    <div class="r"><span>Loader</span><b>${LOADER_NAMES[f.loader]} ${esc(loaderVer === '-' ? '' : loaderVer)}</b></div>
    <div class="r"><span>Java</span><b>${f.mc ? javaFor(f.mc) + ' (otomatis)' : '-'}</b></div>
    <div class="r"><span>Unduhan</span><b>dihitung saat mulai</b></div>
    <button class="btn primary" data-act="f-create" ${ok ? '' : 'disabled'}>Buat instance</button>
  </div></div>`;
}

function bindCreate() {
  const f = S.form;
  if (!$('#f-name')) return;
  $('#f-name').oninput = (e) => { f.name = e.target.value; refreshCreateBtn(); };
  $('#f-mc').onchange = (e) => { f.mc = e.target.value; f.loaderVersion = ''; loadLoaders(); render(); };
  $('#f-snap').onchange = (e) => { f.snap = e.target.checked; render(); };
  $('#f-ram').oninput = (e) => { f.ram = Number(e.target.value); $('#f-ram-l').textContent = ramLabel(); };
  const lv = $('#f-lv');
  if (lv) lv.onchange = (e) => { f.loaderVersion = e.target.value; render(); };
}
function refreshCreateBtn() {
  const f = S.form;
  const b = $('[data-act="f-create"]');
  if (b) b.disabled = !(f.name.trim() && f.mc && (f.loader === 'vanilla' || f.loaderVersion));
}

async function loadLoaders() {
  const f = S.form;
  S.loaderList = [];
  if (f.loader === 'vanilla' || !f.mc) { S.loaderLoading = false; return; }
  S.loaderLoading = true;
  const want = `${f.loader}|${f.mc}`;
  try {
    const l = await api('loaders.list', { loader: f.loader, mc: f.mc });
    if (`${f.loader}|${f.mc}` !== want) return;
    S.loaderList = l;
    f.loaderVersion = l[0]?.id || '';
  } catch (e) { fail(e); }
  S.loaderLoading = false;
  if (S.page === 'create') render();
}

function pageMods() {
  const cur = active();
  if (!cur) return `<div class="empty"><h1>Belum ada instance</h1><p class="muted">Buat instance dulu untuk mengelola mod.</p></div>`;
  if (cur.loader === 'vanilla') {
    return `<div class="empty"><h1>${esc(cur.name)} memakai Vanilla</h1><p class="muted" style="margin-bottom:20px">Vanilla tidak menjalankan mod. Buat instance baru dengan Fabric, Forge, atau NeoForge.</p><button class="btn primary" data-act="goto" data-page="create">Buat instance</button></div>`;
  }
  if (cur.loader === 'horizon') {
    return `<div class="empty"><h1>${esc(cur.name)} memakai mesin Rust Horizon</h1><p class="muted" style="margin-bottom:20px">Horizon tidak memakai mod Fabric/Forge/NeoForge. Pakai resource pack lewat menu Resource Packs, atau buat instance Fabric/Forge untuk mod.</p><button class="btn primary" data-act="goto" data-page="create">Buat instance</button></div>`;
  }
  const m = S.mods;
  const tabs = `<div class="tabs"><button class="${m.tab === 'installed' ? 'on' : ''}" data-act="mtab" data-v="installed">Terpasang</button><button class="${m.tab === 'browse' ? 'on' : ''}" data-act="mtab" data-v="browse">Jelajah</button></div>`;
  let body;
  if (m.tab === 'installed') {
    body = m.list.length ? m.list.map((x) => `<div class="mrow"><div class="ic">${esc((x.name || '?')[0].toUpperCase())}</div><div class="nm"><b>${esc(x.name)}</b><span>${esc(x.file)}</span></div><div class="vv">${esc(x.version)}</div><button class="tg ${x.enabled ? 'on' : ''}" data-act="mod-toggle" data-file="${esc(x.file)}" title="Aktif / nonaktif"></button><button class="btn sm danger" data-act="mod-del" data-file="${esc(x.file)}">Hapus</button></div>`).join('')
      : '<p class="muted" style="padding:20px">Belum ada mod. Pakai tab Jelajah atau tombol Tambah mod.</p>';
  } else {
    body = `<div class="toolbar"><input class="in-t" id="m-q" placeholder="Cari mod di Modrinth…" value="${esc(m.q)}"></div>` +
      (m.loading ? '<p class="muted" style="padding:12px">Mencari…</p>' : '') +
      m.results.map((x) => `<div class="mrow"><div class="ic">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : esc(x.title[0])}</div><div class="nm"><b>${esc(x.title)}</b><span>${esc(x.description)}</span></div><div class="vv">${Intl.NumberFormat('id-ID', { notation: 'compact' }).format(x.downloads)} unduhan</div><button class="btn sm primary" data-act="mod-install" data-pid="${esc(x.id)}">Pasang</button></div>`).join('');
  }
  const on = m.list.filter((x) => x.enabled).length;
  return `<div class="cols"><div>${tabs}<div style="margin-top:14px">${body}</div></div>
  <div class="glass side"><div class="lbl" style="margin-bottom:12px">Aksi</div>
    <button class="btn primary" data-act="mod-add">+ Tambah mod</button>
    <button class="btn" data-act="mod-update">Cek pembaruan</button>
    <button class="btn" data-act="mod-folder">Buka folder mod</button>
    <div class="info">${m.list.length} mod · ${on} aktif<br>Instance: ${esc(cur.name)} (${esc(cur.mc)} · ${LOADER_NAMES[cur.loader]})</div>
  </div></div>`;
}

async function loadMods() {
  const cur = active();
  if (!cur || cur.loader === 'vanilla' || cur.loader === 'horizon') return;
  try { S.mods.list = await api('mods.installed', { id: cur.id }); } catch (e) { fail(e); }
  if (S.page === 'mods') render();
}
let searchTimer = null;
function searchMods() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const cur = active();
    if (!cur) return;
    S.mods.loading = true; render();
    try { S.mods.results = await api('mods.search', { query: S.mods.q, mc: cur.mc, loader: cur.loader }); } catch (e) { fail(e); }
    S.mods.loading = false;
    if (S.page === 'mods' && S.mods.tab === 'browse') { render(); const q = $('#m-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }, 350);
}

function pageAkun() {
  const list = S.accounts.list;
  const cur = selAcc();
  const items = list.map((a) => `<button class="acc-item ${a.id === (cur && cur.id) ? 'sel' : ''}" data-act="acc-pick" data-id="${a.id}">${avatar(a)}<div><b>${esc(a.name)}</b><small>${a.type === 'msa' ? 'Microsoft' : 'Offline'}</small></div></button>`).join('');
  const detail = cur ? `<div class="glass acc-detail">${avatar(cur, true)}<div><h2>${esc(cur.name)}</h2>
      <div class="lbl" style="margin-top:6px">${cur.type === 'msa' ? 'Microsoft · aktif' : 'Offline · aktif'}</div>
      <div class="col">
        ${cur.type === 'msa' ? '<button class="btn" data-act="acc-skin">Edit skin</button><button class="btn" data-act="acc-refresh">Segarkan login</button>' : '<p class="muted" style="font-size:12px">Akun offline tidak bisa masuk ke server online.</p>'}
        <button class="btn danger" data-act="acc-del" data-id="${cur.id}">Hapus akun</button>
      </div></div></div>` : '<div class="glass acc-detail"><p class="muted">Belum ada akun. Tambahkan akun offline atau Microsoft.</p></div>';
  return `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px"><h2 class="pt" style="margin:0">Akun</h2><button class="btn primary sm" data-act="acc-add">+ Tambah akun</button></div>
  <div style="display:grid;grid-template-columns:320px 1fr;gap:24px"><div>${items}</div>${detail}</div>`;
}

function tg(key, on) { return `<button class="tg ${on ? 'on' : ''}" data-act="set-toggle" data-k="${key}"></button>`; }
function pageSet() {
  const s = S.settings;
  const tabs = [['umum', 'Umum'], ['tampilan', 'Tampilan'], ['java', 'Java & memori'], ['simpan', 'Penyimpanan']];
  let body = '';
  if (S.setTab === 'tampilan') {
    body = `<h2 class="pt">Tampilan</h2><div class="lbl" style="margin-bottom:8px">Warna aksen</div>
    <div class="swatches">${ACCENTS.map((a) => `<button class="sw ${s.accent === a.id ? 'on' : ''}" title="${esc(a.name)}" data-act="set-accent" data-id="${a.id}" style="background:linear-gradient(135deg,${a.c[0]},${a.c[1]} 55%,${a.c[2]})"></button>`).join('')}</div>
    <div class="row-t"><div>Efek kaca pada panel<small>Mati = lebih ringan di PC lemah</small></div>${tg('glass', s.glass)}</div>
    <div class="row-t"><div>Animasi antarmuka<small>Mati = hemat CPU dan GPU</small></div>${tg('animations', s.animations)}</div>
    <div class="row-t"><div>Tampilkan RAM di Home</div>${tg('showRam', s.showRam)}</div>
    <div class="field" style="margin-top:14px"><span class="lbl">Kegelapan latar: ${s.dim}%</span><input type="range" id="s-dim" min="40" max="120" value="${s.dim}"></div>
    <div class="inline" style="flex-wrap:wrap"><button class="btn sm" data-act="bg-pick">Pilih gambar latar…</button>${s.background ? '<button class="btn sm" data-act="bg-clear">Latar bawaan</button>' : ''}
      <button class="btn sm" data-act="art-pick">Pilih gambar popup unduhan…</button>${s.popupArt ? '<button class="btn sm" data-act="art-clear">Popup bawaan</button>' : ''}</div>`;
  } else if (S.setTab === 'umum') {
    body = `<h2 class="pt">Umum</h2>
    <div class="row-t"><div>Sembunyikan launcher saat game berjalan<small>Muncul lagi setelah game ditutup</small></div>${tg('closeOnPlay', s.closeOnPlay)}</div>
    <div class="field" style="margin-top:14px"><span class="lbl">Azure App ID (untuk login Microsoft)</span>
      <input class="in-t" id="s-ms" value="${esc(s.msClientId)}" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" spellcheck="false">
      <p class="faint" style="margin-top:8px;font-size:12px">Buat di portal.azure.com (Microsoft Entra ID &gt; App registrations, akun pribadi, public client). Tanpa ini hanya akun offline yang bisa dipakai.</p></div>`;
  } else if (S.setTab === 'java') {
    body = `<h2 class="pt">Java &amp; memori</h2>
    <div class="field"><span class="lbl">RAM bawaan instance: <b style="color:#fff" id="s-ram-l">${s.defaultRam ? fmtGB(s.defaultRam) + ' GB' : 'Otomatis (' + fmtGB(S.info.autoRamMB || 2048) + ' GB)'}</b></span>
      <input type="range" id="s-ram" min="0" max="${Math.max(2048, Math.min(16384, Math.floor((S.info.totalRamMB || 8192) / 512) * 512))}" step="512" value="${s.defaultRam}">
      <p class="faint" style="margin-top:8px;font-size:12px">RAM total PC: ${fmtGB(S.info.totalRamMB || 0)} GB. Sisakan minimal 2 GB untuk Windows.</p></div>
    <div class="field"><span class="lbl">Java sendiri (opsional)</span><div class="inline"><input class="in-t" id="s-java" value="${esc(s.javaPath)}" placeholder="Otomatis: Java resmi Mojang (disarankan)" spellcheck="false"><button class="btn sm" data-act="java-pick">Pilih…</button></div></div>
    <div class="field"><span class="lbl">Argumen JVM tambahan</span><input class="in-t" id="s-jvm" value="${esc(s.jvmArgs)}" placeholder="-XX:+UseZGC" spellcheck="false"></div>
    <div class="field"><span class="lbl">Ukuran jendela game (0 = bawaan)</span><div class="inline"><input class="in-t" id="s-rw" type="number" min="0" value="${s.resWidth}"><span>×</span><input class="in-t" id="s-rh" type="number" min="0" value="${s.resHeight}"></div></div>`;
  } else if (S.setTab === 'simpan') {
    body = `<h2 class="pt">Penyimpanan</h2><p class="muted" style="margin-bottom:14px">Semua data (instance, dunia, mod, Java) ada di:</p><div class="code" style="font-size:14px;letter-spacing:0;text-align:left;user-select:text">${esc(S.info.dataDir)}</div><button class="btn sm" data-act="open-data">Buka folder data</button>`;
  }
  return `<div class="set"><nav>${tabs.map(([id, n]) => `<button class="${S.setTab === id ? 'on' : ''}" data-act="set-tab" data-id="${id}">${n}</button>`).join('')}</nav><div class="sec">${body}</div></div>`;
}

function bindSet() {
  const save = (patch) => api('settings.set', patch).then((d) => { S.settings = d; applyTheme(); }).catch(fail);
  const on = (id, ev, fn) => { const el = $(id); if (el) el[ev] = fn; };
  on('#s-dim', 'oninput', (e) => { S.settings.dim = Number(e.target.value); applyTheme(); });
  on('#s-dim', 'onchange', (e) => save({ dim: Number(e.target.value) }).then(render));
  on('#s-ram', 'oninput', (e) => { const v = Number(e.target.value); $('#s-ram-l').textContent = v ? fmtGB(v) + ' GB' : `Otomatis (${fmtGB(S.info.autoRamMB || 2048)} GB)`; });
  on('#s-ram', 'onchange', (e) => save({ defaultRam: Number(e.target.value) }));
  on('#s-java', 'onchange', (e) => save({ javaPath: e.target.value.trim() }));
  on('#s-jvm', 'onchange', (e) => save({ jvmArgs: e.target.value }));
  on('#s-rw', 'onchange', (e) => save({ resWidth: Number(e.target.value) || 0 }));
  on('#s-rh', 'onchange', (e) => save({ resHeight: Number(e.target.value) || 0 }));
  on('#s-ms', 'onchange', (e) => save({ msClientId: e.target.value.trim() }));
}

/* ---------- popup unduhan ---------- */
const fmtEta = (sec) => {
  if (!isFinite(sec) || sec <= 0) return 'menghitung…';
  const m = Math.floor(sec / 60); const r = Math.round(sec % 60);
  return m ? `${m} menit ${r} detik` : `${r} detik`;
};
function renderDl() {
  const d = S.dl;
  renderStatus();
  if (!d) { if ($('#overlay .dl')) closeDialog(); return; }
  const p = Math.round(d.percent || 0);
  if (!$('#overlay .dl')) {
    const art = S.artUrl ? ` custom" style="background-image:url('${esc(S.artUrl)}')` : '';
    dialog(`<div class="dl"><div class="art${art}"></div><div class="main">
      <div class="hd">${ICONS.dl}<b>Mengunduh Minecraft</b><button data-act="dl-cancel" title="Batal">&#10005;</button></div>
      <div class="kv"><span>Versi:</span><span id="dl-v"></span><span>Ukuran:</span><span id="dl-s"></span><span>Kecepatan:</span><span id="dl-sp"></span><span>Waktu tersisa:</span><span id="dl-eta"></span></div>
      <div class="pb"><div class="bar"><i id="dl-bar"></i></div><b id="dl-pct"></b></div>
      <div class="ft"><small id="dl-st"></small><button class="btn" data-act="dl-pause" id="dl-pause"></button></div></div></div>`);
  }
  const left = d.totalBytes ? d.totalBytes - d.doneBytes : 0;
  $('#dl-v').textContent = d.mc || '';
  $('#dl-s').textContent = d.totalBytes ? '\u2248 ' + fmtMB(d.totalBytes).toString() + ' MB' : (d.totalFiles ? `${d.totalFiles} berkas` : '-');
  $('#dl-sp').textContent = d.paused ? 'Dijeda' : `${((d.speed || 0) / 1048576).toFixed(1).replace('.', ',')} MB/s`;
  $('#dl-eta').textContent = d.paused ? '-' : fmtEta(d.speed > 0 ? left / d.speed : NaN);
  $('#dl-bar').style.setProperty('--p', p + '%');
  $('#dl-pct').textContent = p + '%';
  $('#dl-st').textContent = (d.stage || 'Mengunduh file game') + (d.stage && !d.stage.endsWith('…') ? '…' : '');
  $('#dl-pause').style.display = d.noPause ? 'none' : '';
  $('#dl-pause').innerHTML = d.paused ? '&#9654; Lanjut' : '&#10074;&#10074; Jeda';
}

/* ---------- aksi ---------- */
async function refreshAll() {
  const [settings, info, instances, accounts] = await Promise.all([api('settings.get'), api('app.info'), api('instances.list'), api('accounts.list')]);
  S.settings = settings; S.info = info; S.instances = instances; S.accounts = accounts;
}

async function startPlay(id) {
  const inst = S.instances.find((i) => i.id === id);
  S.dl = { stage: 'Memeriksa versi…', percent: 0, name: inst ? inst.name : '', mc: inst ? inst.mc : '' };
  render(); renderDl();
  try {
    await api('game.play', { id });
  } catch (e) { S.dl = null; renderDl(); render(); fail(e); }
}

const actions = {
  'win-min': () => api('win.minimize'),
  'win-max': () => api('win.maximize'),
  'win-close': () => api('win.close'),
  'inst-menu': (d, el) => {
    const r = el.getBoundingClientRect();
    $('#menu').innerHTML = `<div class="menu pop" style="top:${Math.round(r.bottom + 6)}px;left:${Math.max(8, Math.round(r.right - 200))}px">
      <button data-act="inst-edit" data-id="${d.id}">Edit</button><button data-act="inst-folder" data-id="${d.id}">Buka folder</button>
      <button data-act="inst-dup" data-id="${d.id}">Salin</button><button data-act="inst-log">Log game</button><hr>
      <button data-act="inst-del" data-id="${d.id}" style="color:#ff8a8a">Hapus</button></div>`;
  },
  'ver-use': async (d) => { S.form.mc = d.v; S.form.name = 'Minecraft ' + d.v; S.form.loader = 'vanilla'; S.form.loaderVersion = ''; await actions.goto({ page: 'create' }); },
  vtype: (d) => { S.vtype = d.v; renderView(); },
  pktab: (d) => { S.pk.tab = d.v; if (d.v === 'browse') searchPacks(); renderView(); },
  'pk-install': async (d, el) => {
    el.disabled = true; el.textContent = 'Memasang…';
    try { const r = await api('registry.install', { id: active().id, kind: PACK_NAME[S.page], projectId: d.pid }); toast(`Terpasang: ${r.name}`); loadPacks(); } catch (e) { fail(e); }
    el.disabled = false; el.textContent = 'Pasang';
  },
  'pack-add': async () => { const n = await api('packs.add', { id: active().id, kind: PACK_NAME[S.page] }); if (n) toast(`${n} paket ditambahkan.`); loadPacks(); },
  'pack-folder': () => api('packs.openFolder', { id: active().id, kind: PACK_NAME[S.page] }),
  'pack-del': async (d) => { if (await confirmBox('Hapus paket?', d.name, 'Hapus')) { await api('packs.remove', { id: active().id, kind: PACK_NAME[S.page], name: d.name }); loadPacks(); } },
  'dl-pause': async () => {
    if (!S.dl) return;
    S.dl.paused = !S.dl.paused;
    await api(S.dl.paused ? 'game.pause' : 'game.resume');
    renderDl();
  },
  'art-pick': async () => { S.settings = await api('art.pick'); await applyBg(); render(); },
  'art-clear': async () => { S.settings = await api('art.clear'); await applyBg(); render(); },
  goto: async (d) => {
    if (d.page === 'create' && S.page !== 'create') S.cm.tab = 'baru';
    S.page = d.page;
    if (d.page === 'versi' && !S.versions) { try { S.versions = await api('versions.list'); } catch (e) { fail(e); } }
    if (d.page === 'create') {
      if (!S.versions) { try { S.versions = await api('versions.list'); } catch (e) { fail(e); } }
      const rel = (S.versions || []).find((v) => v.type === 'release');
      if (!S.form.mc && rel) S.form.mc = rel.id;
      if (!S.form.name) S.form.name = 'Survival ' + (S.instances.length + 1);
    }
    if (d.page === 'home') api('app.info').then((i) => { S.info = i; if (S.page === 'home') render(); });
    $('#view').scrollTop = 0;
    render();
    if (d.page === 'mods') loadMods();
    if (PACK_NAME[d.page]) { S.packs = []; S.pk = { tab: 'installed', q: '', results: [], loading: false }; loadPacks(); }
  },
  pick: async (d) => { S.settings = await api('settings.set', { activeInstance: d.id }); S.mods = { ...S.mods, list: [], results: [] }; render(); },
  play: (d) => startPlay(d.id),
  'dl-cancel': () => api('game.cancel'),
  'inst-folder': (d) => api('instances.openFolder', { id: d.id }),
  'inst-dup': async (d) => { const c = await api('instances.duplicate', { id: d.id }); S.instances = await api('instances.list'); S.settings = await api('settings.set', { activeInstance: c.id }); render(); toast('Instance disalin.'); },
  'inst-del': async (d) => {
    const i = S.instances.find((x) => x.id === d.id);
    if (!(await confirmBox('Hapus instance?', `"${i.name}" beserta dunia dan modnya akan dihapus permanen.`, 'Hapus'))) return;
    await api('instances.remove', { id: d.id });
    await refreshAll(); render();
  },
  'inst-edit': (d) => {
    const i = S.instances.find((x) => x.id === d.id);
    dialog(`<div class="dlg"><h3>Edit instance</h3><div class="field"><span class="lbl">Nama</span><input class="in-t" id="e-name" maxlength="40" value="${esc(i.name)}"></div>
      <div class="field"><span class="lbl">RAM: <b style="color:#fff" id="e-ram-l">${i.ram ? fmtGB(i.ram) + ' GB' : 'ikut bawaan'}</b></span><input type="range" id="e-ram" min="0" max="${Math.max(2048, Math.min(16384, Math.floor((S.info.totalRamMB || 8192) / 512) * 512))}" step="512" value="${i.ram}"></div>
      <div class="end"><button class="btn" data-x="no">Batal</button><button class="btn primary" data-x="yes">Simpan</button></div></div>`);
    $('#e-ram').oninput = (e) => { const v = Number(e.target.value); $('#e-ram-l').textContent = v ? fmtGB(v) + ' GB' : 'ikut bawaan'; };
    $('#overlay').onclick = async (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      const name = $('#e-name').value; const ram = Number($('#e-ram').value);
      closeDialog(); $('#overlay').onclick = null;
      if (x.dataset.x === 'yes') { try { await api('instances.update', { id: d.id, patch: { name, ram } }); S.instances = await api('instances.list'); render(); } catch (er) { fail(er); } }
    };
  },
  'inst-log': () => {
    dialog(`<div class="dlg" style="width:min(820px,94vw)"><h3>Log game</h3><div class="logbox" id="logbox">${esc(S.logAll.join('\n') || 'Belum ada log. Mulai game dulu.')}</div><div class="end"><button class="btn primary" data-x="no">Tutup</button></div></div>`);
    $('#overlay').onclick = (e) => { if (e.target.closest('[data-x]')) { closeDialog(); $('#overlay').onclick = null; } };
    const b = $('#logbox'); b.scrollTop = b.scrollHeight;
  },
  'f-loader': (d) => {
    S.form.loader = d.v; S.form.loaderVersion = '';
    if (d.v === 'horizon') {
      api('horizon.version').then((mc) => {
        if (!mc || S.form.loader !== 'horizon') return;
        S.form.mc = mc; S.form.horizonMc = mc;
        if (!S.form.name.trim()) S.form.name = `Minecraft ${mc} (Rust)`;
        loadLoaders(); render();
      }).catch(() => {});
    } loadLoaders(); render(); },
  'cm-tab': (d) => { S.cm.tab = d.v; render(); if (d.v === 'modrinth' && !S.cm.results.length) searchPackOnline(); },
  'cm-file': async () => { const i = await api('modpack.pick'); if (i) { S.cm.picked = i; render(); } },
  'cm-go': () => runPackFlow(S.cm.picked ? S.cm.picked.name : 'Modpack', () => api('modpack.importPicked')),
  'cm-pick': async (d) => {
    dialog(`<div class="dlg"><h3>${esc(d.title)}</h3><p>Memuat daftar versi…</p><div class="end"><button class="btn" data-x="no">Batal</button></div></div>`);
    $('#overlay').onclick = (e) => { if (e.target.closest('[data-x="no"]')) { closeDialog(); $('#overlay').onclick = null; } };
    let vs;
    try { vs = await api('modpack.versions', { projectId: d.pid }); } catch (e) { closeDialog(); fail(e); return; }
    if (!vs.length) { closeDialog(); toast('Modpack ini tidak punya versi untuk Fabric, Forge, atau NeoForge.', true); return; }
    dialog(`<div class="dlg"><h3>${esc(d.title)}</h3><p style="margin-bottom:10px">Pilih versi. Minecraft, loader, dan semua mod dipasang otomatis.</p>
      <select class="in-s" id="cm-ver">${vs.map((v) => `<option value="${esc(v.id)}">${esc(v.name)} · MC ${esc(v.mc)} · ${esc(v.loaders.join('/'))}${v.type !== 'release' ? ' (' + esc(v.type) + ')' : ''}</option>`).join('')}</select>
      <div class="end"><button class="btn" data-x="no">Batal</button><button class="btn primary" data-x="go">Pasang</button></div></div>`);
    $('#overlay').onclick = (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      if (x.dataset.x === 'no') { closeDialog(); $('#overlay').onclick = null; return; }
      const vid = $('#cm-ver').value;
      closeDialog(); $('#overlay').onclick = null;
      runPackFlow(d.title, () => api('modpack.installOnline', { versionId: vid }));
    };
  },
  'f-create': async () => {
    const f = S.form;
    try {
      const inst = await api('instances.create', { name: f.name, mc: f.mc, loader: f.loader, loaderVersion: f.loaderVersion, ram: f.ram });
      S.instances = await api('instances.list');
      S.settings = await api('settings.set', { activeInstance: inst.id });
      S.form = { name: '', mc: f.mc, snap: f.snap, loader: 'vanilla', loaderVersion: '', ram: 0 };
      S.page = 'home'; render();
      S.dl = { stage: 'Memeriksa versi…', percent: 0, name: inst.name, mc: inst.mc }; renderDl();
      await api('game.install', { id: inst.id });
      S.instances = await api('instances.list');
      toast('Instance siap dimainkan.');
    } catch (e) { S.dl = null; renderDl(); fail(e); }
    S.dl = null; renderDl(); render();
  },
  mtab: (d) => { S.mods.tab = d.v; render(); if (d.v === 'browse' && !S.mods.results.length) searchMods(); },
  'mod-toggle': async (d) => { await api('mods.toggle', { id: active().id, file: d.file }); loadMods(); },
  'mod-del': async (d) => { if (await confirmBox('Hapus mod?', d.file, 'Hapus')) { await api('mods.remove', { id: active().id, file: d.file }); loadMods(); } },
  'mod-add': async () => { const n = await api('mods.addFiles', { id: active().id }); if (n) toast(`${n} mod ditambahkan.`); loadMods(); },
  'mod-folder': () => api('mods.openFolder', { id: active().id }),
  'mod-update': async (d, el) => { el.disabled = true; try { const n = await api('mods.update', { id: active().id }); toast(n ? `${n} mod diperbarui.` : 'Semua mod sudah terbaru.'); } finally { el.disabled = false; } loadMods(); },
  'mod-install': async (d, el) => {
    el.disabled = true; el.textContent = 'Memasang…';
    try { const r = await api('mods.install', { id: active().id, projectId: d.pid }); toast(`Terpasang: ${r.join(', ')}`); } catch (e) { fail(e); }
    el.disabled = false; el.textContent = 'Pasang'; loadMods();
  },
  'acc-pick': async (d) => { await api('accounts.select', { id: d.id }); S.accounts = await api('accounts.list'); render(); },
  'acc-del': async (d) => { if (await confirmBox('Hapus akun?', 'Akun dikeluarkan dari launcher ini.', 'Hapus')) { await api('accounts.remove', { id: d.id }); S.accounts = await api('accounts.list'); render(); } },
  'acc-skin': () => api('open.external', { url: 'https://www.minecraft.net/msaprofile/mygames/editskin' }),
  'acc-refresh': async () => { const a = selAcc(); try { await api('accounts.refresh', { id: a.id }); toast('Login disegarkan.'); } catch (e) { fail(e); } },
  'acc-add': () => {
    dialog(`<div class="dlg"><h3>Tambah akun</h3>
      <div class="field"><span class="lbl">Akun offline</span><input class="in-t" id="a-name" maxlength="16" placeholder="NamaPemain"></div>
      <div class="end" style="margin:0 0 20px"><button class="btn primary" data-x="off">Tambah offline</button></div>
      <div class="lbl" style="margin-bottom:8px">Akun Microsoft</div><p>Untuk server online dan skin resmi. Pertama kali, Anda akan diminta Azure App ID (panduannya ada di layar berikutnya).</p>
      <div class="end"><button class="btn" data-x="no">Batal</button><button class="btn primary" data-x="ms">Masuk Microsoft</button></div></div>`);
    $('#overlay').onclick = async (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      const v = x.dataset.x;
      if (v === 'no') { closeDialog(); $('#overlay').onclick = null; return; }
      try {
        if (v === 'off') { await api('accounts.addOffline', { name: $('#a-name').value }); closeDialog(); $('#overlay').onclick = null; }
        if (v === 'ms') {
          if (!S.settings.msClientId && !S.info.msReady) { msSetupDialog(); return; }
          dialog('<div class="dlg"><h3>Login Microsoft</h3><p>Menghubungi Microsoft…</p><div class="end"><button class="btn" data-x="stop">Batal</button></div></div>');
          $('#overlay').onclick = (ev) => { if (ev.target.closest('[data-x]')) { api('accounts.msCancel'); closeDialog(); $('#overlay').onclick = null; } };
          await api('accounts.msLogin'); closeDialog(); $('#overlay').onclick = null;
        }
        S.accounts = await api('accounts.list'); render();
      } catch (er) { if (v === 'ms') { closeDialog(); $('#overlay').onclick = null; } fail(er); }
    };
  },
  'set-tab': (d) => { S.setTab = d.id; render(); },
  'set-accent': async (d) => { S.settings = await api('settings.set', { accent: d.id }); applyTheme(); render(); },
  'set-toggle': async (d) => { S.settings = await api('settings.set', { [d.k]: !S.settings[d.k] }); applyTheme(); render(); },
  'bg-pick': async () => { S.settings = await api('bg.pick'); await applyBg(); render(); },
  'bg-clear': async () => { S.settings = await api('bg.clear'); await applyBg(); render(); },
  'java-pick': async () => { S.settings = await api('java.pick'); render(); },
  'open-data': () => api('storage.open')
};

document.addEventListener('click', async (e) => {
  const menu = $('#menu');
  if (menu.innerHTML && !e.target.closest('.menu') && !e.target.closest('[data-act="inst-menu"]')) menu.innerHTML = '';
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.dataset.act !== 'inst-menu') menu.innerHTML = '';
  try { await fn(el.dataset, el); } catch (err) { fail(err); }
});

// Avatar gagal dimuat (offline/diblokir): buang gambar, huruf awal tetap terlihat.
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.closest('.av')) e.target.remove(); }, true);

$('#q').addEventListener('input', (e) => { S.q = e.target.value; if (['home', 'inst', 'versi'].includes(S.page)) renderView(); });

document.addEventListener('input', (e) => {
  if (e.target.id === 'pk-q') { S.pk.q = e.target.value; searchPacks(); }
  if (e.target.id === 'm-q') { S.mods.q = e.target.value; searchMods(); }
  if (e.target.id === 'cm-q') { S.cm.q = e.target.value; searchPackOnline(); }
});

bridge.on((ev) => {
  if (ev.type === 'progress') {
    if (ev.done) { S.dl = null; renderDl(); render(); return; }
    S.dl = { ...(S.dl || {}), ...ev };
    renderDl();
  } else if (ev.type === 'log') {
    S.logAll.push(ev.line); if (S.logAll.length > 600) S.logAll.shift();
    const b = $('#logbox'); if (b) { b.textContent += '\n' + ev.line; b.scrollTop = b.scrollHeight; }
  } else if (ev.type === 'started') {
    S.running = ev.id; S.logAll = []; render();
  } else if (ev.type === 'exit') {
    S.running = null; render();
    if (ev.error) toast('Game gagal dijalankan: ' + ev.error, true);
    else if (ev.code !== 0) toast(`Game berhenti dengan kode ${ev.code}. Lihat tombol Log di Home.`, true);
  } else if (ev.type === 'msCode') {
    dialog(`<div class="dlg"><h3>Login Microsoft</h3><p>Buka halaman login, lalu masukkan kode ini:</p><div class="code">${esc(ev.userCode)}</div>
      <div class="end"><button class="btn" data-x="stop">Batal</button><button class="btn primary" data-x="open">Buka halaman login</button></div></div>`);
    $('#overlay').onclick = (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      if (x.dataset.x === 'open') api('open.external', { url: ev.url });
      else { api('accounts.msCancel'); closeDialog(); $('#overlay').onclick = null; }
    };
  }
});

(async function init() {
  try {
    await refreshAll();
    applyTheme();
    await applyBg();
    if (!S.settings.activeInstance && S.instances[0]) S.settings.activeInstance = S.instances[0].id;
  } catch (e) { toast(e.message, true); }
  render();
})();
