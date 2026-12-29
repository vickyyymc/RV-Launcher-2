/* Jembatan palsu untuk uji tampilan: dipasang lewat page.addInitScript, tanpa Electron. */
(() => {
  const db = {
    settings: { accent: 'radeon', glass: true, animations: false, showRam: true, dim: 55, closeOnPlay: false, defaultRam: 0, javaPath: '', jvmArgs: '', resWidth: 0, resHeight: 0, msClientId: '', activeInstance: 'a1', background: '', popupArt: '' },
    instances: [
      { id: 'a1', name: 'Survival Fabric', mc: '1.21.11', loader: 'fabric', loaderVersion: '0.19.2', versionId: '', ram: 3072 },
      { id: 'a2', name: '1.20.1', mc: '1.20.1', loader: 'forge', loaderVersion: '1.20.1-47.3.0', versionId: '', ram: 0 },
      { id: 'a4', name: 'Rust 26.4.1', mc: '26.4.1', loader: 'horizon', loaderVersion: 'nightly', versionId: '', ram: 0 },
      { id: 'a3', name: 'Vanilla Test', mc: '1.21.4', loader: 'vanilla', loaderVersion: '', versionId: '', ram: 0 }
    ],
    accounts: { selected: 'u1', list: [{ id: 'u1', type: 'msa', name: 'vickyy', uuid: 'abc' }, { id: 'u2', type: 'offline', name: 'Tamu', uuid: 'def' }] }
  };
  const listeners = [];
  window.__emit = (e) => listeners.forEach((f) => f(e));
  const mods = [
    { file: 'sodium.jar', name: 'Sodium', version: '0.6.0', enabled: true }, { file: 'lithium.jar', name: 'Lithium', version: '0.14.3', enabled: true },
    { file: 'iris.jar', name: 'Iris Shaders', version: '1.8.0', enabled: true }, { file: 'fabric-api.jar', name: 'Fabric API', version: '0.110.0', enabled: true },
    { file: 'modmenu.jar.disabled', name: 'Mod Menu', version: '11.0.2', enabled: false }
  ];
  const H = {
    'app.info': () => ({ version: '1.0.0', dataDir: 'C:\\Users\\vicky\\AppData\\Roaming\\RVLauncher', totalRamMB: 8192, autoRamMB: 3072, freeRamMB: 2560, cores: 8 }),
    'settings.get': () => db.settings,
    'settings.set': (p) => Object.assign(db.settings, p),
    'registry.search': () => [{ id: 'golden_hour', name: 'Golden Hour', summary: 'Langit hangat dan dua efek post.', icon: '', downloads: 120, version: '1.0.0', game: '26.4.1', compatible: true, signed: true }, { id: 'old', name: 'Old Shade', summary: 'Versi lama.', icon: '', downloads: 900, version: '1.2', game: '26.3', compatible: false, signed: false }],
    'modpack.pick': () => ({ name: 'Fabulously Optimized', version: '9.0', mc: '1.21.4', loader: 'fabric', loaderVersion: '0.16.9', mods: 62 }),
    'modpack.importPicked': () => ({ id: 'a1', name: 'Fabulously Optimized', mc: '1.21.4', mods: 62 }),
    'modpack.search': () => [{ id: 'fo', title: 'Fabulously Optimized', description: 'Performa tinggi untuk Fabric.', icon: '', downloads: 9000000, author: 'Fabulously' }, { id: 'ae', title: 'Adrenaline', description: 'Optimasi FPS.', icon: '', downloads: 700000, author: 'x' }],
    'modpack.versions': () => [{ id: 'v1', name: 'Fabulously Optimized 9.0', number: '9.0', type: 'release', mc: '1.21.4', loaders: ['fabric'] }, { id: 'v0', name: 'Fabulously Optimized 8.5', number: '8.5', type: 'release', mc: '1.21.1', loaders: ['fabric'] }],
    'modpack.installOnline': () => ({ id: 'a1', name: 'Fabulously Optimized', mc: '1.21.4', mods: 62 }),
    'registry.install': () => ({ name: 'golden.hshader', version: '1.0.0' }),
    'instances.list': () => db.instances,
    'accounts.list': () => db.accounts,
    'accounts.select': ({ id }) => { db.accounts.selected = id; },
    'bg.url': () => '',
    'versions.list': () => [{ id: '1.21.11', type: 'release', time: '2026-06-02T10:00:00+00:00' }, { id: '1.21.4', type: 'release', time: '2024-12-03T10:00:00+00:00' }, { id: '1.20.1', type: 'release', time: '2023-06-12T10:00:00+00:00' }, { id: '25w10a', type: 'snapshot', time: '2025-03-05T10:00:00+00:00' }, { id: 'b1.7.3', type: 'old_beta', time: '2011-07-08T00:00:00+00:00' }],
    'art.url': () => '',
    'packs.list': ({ kind }) => (kind === 'shaderpacks' ? [{ name: 'BSL_v8.2.zip', dir: false, size: 2400000 }, { name: 'ComplementaryReimagined.zip', dir: false, size: 1800000 }] : [{ name: 'Faithful 32x.zip', dir: false, size: 9800000 }, { name: 'Fresh Animations', dir: true, size: 0 }]),
    'loaders.list': ({ loader }) => (loader === 'horizon' ? [{ id: 'nightly', label: 'Nightly (terbaru)' }] : loader === 'fabric' ? [{ id: '0.19.2', label: '0.19.2' }, { id: '0.19.1', label: '0.19.1' }] : [{ id: 'x', label: '47.3.0' }]),
    'mods.installed': () => mods,
    'mods.search': () => [
      { id: 'p1', title: 'Sodium', description: 'Mesin render modern yang membuat game jauh lebih cepat.', icon: '', downloads: 52000000, author: 'jellysquid3' },
      { id: 'p2', title: 'Lithium', description: 'Optimasi logika game tanpa mengubah perilaku.', icon: '', downloads: 31000000, author: 'jellysquid3' }
    ],
    'game.cancel': () => {}, 'game.pause': () => {}, 'game.resume': () => {}, 'game.install': () => {}, 'game.play': () => {}
  };
  window.rv = {
    call: async (m, a) => {
      const f = H[m];
      if (!f) return { ok: true, data: null };
      return { ok: true, data: JSON.parse(JSON.stringify((await f(a || {})) ?? null)) };
    },
    on: (cb) => listeners.push(cb)
  };
})();
