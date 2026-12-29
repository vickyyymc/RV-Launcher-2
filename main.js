'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Settings } = require('./src/settings');
const { Instances } = require('./src/instances');
const { Accounts } = require('./src/accounts');
const { Game } = require('./src/game');
const { listVersions } = require('./src/versions');
const { listLoaderVersions } = require('./src/loaders');
const mods = require('./src/mods');
const packs = require('./src/packs');
const modpacks = require('./src/modpacks');
const { autoRamMB } = require('./src/util');
const { DEFAULT_MS_CLIENT_ID } = require('./src/config');

const root = path.join(app.getPath('appData'), 'RVLauncher');
app.setPath('userData', path.join(root, 'electron'));
fs.mkdirSync(root, { recursive: true });

const dirs = {
  root,
  mc: path.join(root, 'mc'),
  versions: path.join(root, 'mc', 'versions'),
  libraries: path.join(root, 'mc', 'libraries'),
  assets: path.join(root, 'mc', 'assets'),
  runtime: path.join(root, 'runtime'),
  cache: path.join(root, 'cache'),
  instances: path.join(root, 'instances')
};
Object.values(dirs).forEach((d) => fs.mkdirSync(d, { recursive: true }));

const settings = new Settings(root);
const ctx = { dirs, settings: () => settings.get() };
const instances = new Instances(ctx);
const crypt = {
  enc: (s) => (safeStorage.isEncryptionAvailable() ? 'e:' + safeStorage.encryptString(s).toString('base64') : 'p:' + Buffer.from(s).toString('base64')),
  dec: (s) => (s.startsWith('e:') ? safeStorage.decryptString(Buffer.from(s.slice(2), 'base64')) : Buffer.from(s.slice(2), 'base64').toString())
};
const msClientId = () => (settings.get().msClientId || DEFAULT_MS_CLIENT_ID || '').trim();
ctx.msClientId = msClientId;
const accounts = new Accounts(ctx, crypt);
const game = new Game(ctx, instances, accounts);

let win = null;
let msAbort = null;
let modAbort = null;
let packAbort = null;
let pendingPack = null; // jalur .mrpack pilihan pengguna: disimpan di sini, tidak pernah diterima dari UI
const send = (d) => { if (win && !win.isDestroyed()) win.webContents.send('rv:event', d); };

function gameDirOf(id) {
  if (!instances.get(id)) throw new Error('Instance tidak ditemukan.');
  return instances.gameDir(id);
}

async function runPackImport(getFile) {
  if (game.busy || packAbort) throw new Error('Masih ada proses berjalan.');
  packAbort = new AbortController();
  const signal = packAbort.signal;
  const onProgress = (p) => send({ type: 'progress', ...p });
  let inst = null;
  let temp = null;
  try {
    let f = await getFile(signal, onProgress);
    if (f && typeof f === 'object') { temp = f.temp ? f.file : null; f = f.file; }
    const r = await modpacks.importPack(ctx, instances, f, { signal, onProgress });
    inst = r.inst;
    settings.set({ activeInstance: inst.id });
    packAbort = null;
    try {
      await game.install(inst.id, { onProgress });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      throw new Error(`Instance "${inst.name}" sudah dibuat dan mod terpasang, tetapi Minecraft gagal disiapkan: ${e.message}. Tekan Main untuk mengulang.`);
    }
    send({ type: 'progress', done: true });
    return { id: inst.id, ...r.info };
  } catch (e) {
    send({ type: 'progress', done: true });
    throw e;
  } finally {
    packAbort = null;
    if (temp) { try { fs.rmSync(temp, { force: true }); } catch { /* abaikan */ } }
  }
}

const handlers = {
  'app.info': () => ({
    version: app.getVersion(), dataDir: root, totalRamMB: Math.round(os.totalmem() / 1048576),
    autoRamMB: autoRamMB(), msReady: Boolean(msClientId()), freeRamMB: Math.round(os.freemem() / 1048576), cores: os.cpus().length
  }),
  'settings.get': () => settings.get(),
  'settings.set': (p) => settings.set(p),
  'versions.list': async () => (await listVersions(ctx)).map((v) => ({ id: v.id, type: v.type, time: v.releaseTime })),
  'horizon.version': () => require('./src/horizon').supportedVersion(),
  'loaders.list': ({ loader, mc }) => listLoaderVersions(loader, mc),

  'instances.list': () => instances.all(),
  'instances.create': (p) => instances.create(p),
  'instances.update': ({ id, patch }) => instances.update(id, patch),
  'instances.remove': ({ id }) => { if (game.busy) throw new Error('Tunggu game selesai.'); instances.remove(id); if (settings.get().activeInstance === id) settings.set({ activeInstance: '' }); },
  'instances.duplicate': ({ id }) => instances.duplicate(id),
  'instances.openFolder': ({ id }) => shell.openPath(gameDirOf(id)),

  // Modpack: satu alur = buat instance + mod + overrides, lalu Minecraft dan loader (game.install).
  'modpack.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Pilih modpack', properties: ['openFile'], filters: [{ name: 'Modpack Modrinth (.mrpack)', extensions: ['mrpack'] }] });
    if (r.canceled) return null;
    const info = modpacks.summary(modpacks.readMrpack(r.filePaths[0]));
    pendingPack = r.filePaths[0];
    return info;
  },
  'modpack.importPicked': async () => {
    if (!pendingPack) throw new Error('Pilih berkas modpack dulu.');
    const file = pendingPack; pendingPack = null;
    return runPackImport(() => file);
  },
  'modpack.search': ({ query, offset }) => modpacks.searchPacks({ query: String(query || '').slice(0, 80), offset: Number(offset) || 0 }),
  'modpack.versions': ({ projectId }) => modpacks.packVersions(String(projectId)),
  'modpack.installOnline': ({ versionId }) => runPackImport(async (signal, onProgress) => {
    onProgress({ stage: 'Mengunduh modpack', percent: 0, noPause: true });
    return { file: await modpacks.downloadVersion(ctx, String(versionId), { signal }), temp: true };
  }),

  'game.install': async ({ id }) => {
    if (game.busy || packAbort) throw new Error('Masih ada proses berjalan.');
    await game.install(id, { onProgress: (p) => send({ type: 'progress', ...p }) });
    send({ type: 'progress', done: true });
  },
  'game.play': async ({ id }) => {
    if (game.busy || packAbort) throw new Error('Masih ada proses berjalan.');
    try {
      await game.play(id, {
        onProgress: (p) => send({ type: 'progress', ...p }),
        onLog: (line) => send({ type: 'log', line }),
        onStart: () => { send({ type: 'progress', done: true }); send({ type: 'started', id }); if (settings.get().closeOnPlay) win?.hide(); },
        onExit: (r) => { win?.show(); send({ type: 'exit', id, ...r }); }
      });
    } catch (e) {
      send({ type: 'progress', done: true });
      throw e;
    }
  },
  'game.cancel': () => { game.cancel(); packAbort?.abort(); },
  'game.pause': () => game.pause(),
  'game.resume': () => game.resume(),
  'game.log': () => game.logs,

  'accounts.list': () => accounts.publicList(),
  'accounts.addOffline': ({ name }) => accounts.addOffline(name),
  'accounts.select': ({ id }) => accounts.select(id),
  'accounts.remove': ({ id }) => accounts.remove(id),
  'accounts.msLogin': async () => {
    msAbort = new AbortController();
    try {
      return await accounts.loginMicrosoft({
        clientId: msClientId(), signal: msAbort.signal,
        onCode: (c) => send({ type: 'msCode', ...c })
      });
    } finally { msAbort = null; }
  },
  'accounts.msCancel': () => msAbort?.abort(),
  'accounts.refresh': ({ id }) => accounts.refresh(id, msClientId()),

  'mods.installed': ({ id }) => mods.listInstalled(gameDirOf(id)),
  'mods.search': ({ query, mc, loader, offset }) => mods.search({ query, mc, loader, offset }),
  'mods.install': async ({ id, projectId }) => {
    const inst = instances.get(id);
    if (!inst) throw new Error('Instance tidak ditemukan.');
    modAbort = new AbortController();
    try { return await mods.install({ gameDir: instances.gameDir(id), projectId, mc: inst.mc, loader: inst.loader, signal: modAbort.signal }); } finally { modAbort = null; }
  },
  'mods.toggle': ({ id, file }) => mods.toggle(gameDirOf(id), file),
  'mods.remove': ({ id, file }) => mods.remove(gameDirOf(id), file),
  'mods.update': async ({ id }) => {
    const inst = instances.get(id);
    if (!inst) throw new Error('Instance tidak ditemukan.');
    return mods.updateAll({ gameDir: instances.gameDir(id), mc: inst.mc, loader: inst.loader });
  },
  'mods.addFiles': async ({ id }) => {
    const r = await dialog.showOpenDialog(win, { title: 'Pilih berkas mod', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Mod (.jar)', extensions: ['jar'] }] });
    return r.canceled ? 0 : mods.addFiles(gameDirOf(id), r.filePaths);
  },
  'mods.openFolder': ({ id }) => { const d = path.join(gameDirOf(id), 'mods'); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); },

  'registry.search': async ({ id, kind, query }) => {
    const inst = instances.get(id);
    if (!inst || inst.loader !== 'horizon') throw new Error('Katalog Horizon hanya untuk instance Horizon.');
    const R = require('./src/registry');
    return R.search(await R.loadIndex(ctx), kind, { query: String(query || '').slice(0, 80), mc: inst.mc });
  },
  'registry.install': async ({ id, kind, projectId, allowOtherGame }) => {
    const inst = instances.get(id);
    if (!inst || inst.loader !== 'horizon') throw new Error('Katalog Horizon hanya untuk instance Horizon.');
    modAbort = new AbortController();
    try { return await require('./src/registry').install(ctx, { gameDir: instances.gameDir(id), kind, projectId: String(projectId), mc: inst.mc, signal: modAbort.signal, allowOtherGame: Boolean(allowOtherGame) }); } finally { modAbort = null; }
  },
  'packs.list': ({ id, kind }) => packs.list(gameDirOf(id), kind),
  'packs.add': async ({ id, kind }) => {
    const r = await dialog.showOpenDialog(win, { title: 'Pilih berkas paket', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Paket (.zip, .hshader)', extensions: kind === 'shaderpacks' ? ['zip', 'hshader'] : ['zip'] }] });
    return r.canceled ? 0 : packs.add(gameDirOf(id), kind, r.filePaths);
  },
  'packs.remove': ({ id, kind, name }) => packs.remove(gameDirOf(id), kind, name),
  'packs.openFolder': ({ id, kind }) => { const d = packs.dirOf(gameDirOf(id), kind); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); },
  'art.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Pilih gambar popup unduhan', properties: ['openFile'], filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled) return settings.get();
    const name = 'popup' + path.extname(r.filePaths[0]).toLowerCase();
    fs.copyFileSync(r.filePaths[0], path.join(root, name));
    return settings.set({ popupArt: name + '?' + Date.now() });
  },
  'art.clear': () => settings.set({ popupArt: '' }),
  'art.url': () => {
    const b = settings.get().popupArt;
    return b ? pathToFileURL(path.join(root, b.split('?')[0])).href + '?' + b.split('?')[1] : '';
  },
  'bg.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Pilih gambar latar', properties: ['openFile'], filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled) return settings.get();
    const ext = path.extname(r.filePaths[0]).toLowerCase();
    const name = 'background' + ext;
    fs.copyFileSync(r.filePaths[0], path.join(root, name));
    return settings.set({ background: name + '?' + Date.now() });
  },
  'bg.clear': () => settings.set({ background: '' }),
  'bg.url': () => {
    const b = settings.get().background;
    return b ? pathToFileURL(path.join(root, b.split('?')[0])).href + '?' + b.split('?')[1] : '';
  },

  'storage.open': () => shell.openPath(root),
  'java.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Pilih javaw.exe', properties: ['openFile'], filters: [{ name: 'Java', extensions: ['exe'] }] });
    return r.canceled ? settings.get() : settings.set({ javaPath: r.filePaths[0] });
  },
  'open.external': ({ url }) => { if (!/^https:\/\//i.test(String(url))) throw new Error('Alamat tidak diizinkan.'); return shell.openExternal(url); },
  'win.minimize': () => win?.minimize(),
  'win.maximize': () => { if (win?.isMaximized()) win.unmaximize(); else win?.maximize(); },
  'win.close': () => win?.close()
};

ipcMain.handle('rv:call', async (e, method, args) => {
  if (!e.senderFrame || !e.senderFrame.url.startsWith('file://')) return { ok: false, error: 'Ditolak.' };
  const h = handlers[method];
  if (!h) return { ok: false, error: 'Perintah tidak dikenal: ' + method };
  try {
    return { ok: true, data: await h(args || {}) };
  } catch (err) {
    if (err?.name === 'AbortError') return { ok: false, error: 'Dibatalkan.', aborted: true };
    return { ok: false, error: err?.message || String(err) };
  }
});

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 1040, minHeight: 640,
    frame: false, backgroundColor: '#0c0606', show: false, title: 'RV Launcher',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('maximize', () => send({ type: 'maximized', value: true }));
  win.on('unmaximize', () => send({ type: 'maximized', value: false }));
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
