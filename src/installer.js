'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { getJSON, downloadFile, pool, abortError } = require('./net');
const { fileOK, readJSON, writeJSON } = require('./util');
const V = require('./versions');
const L = require('./loaders');
const J = require('./java');
const H = require('./horizon');

function dedupe(tasks) {
  const m = new Map();
  for (const t of tasks) if (!m.has(t.dest)) m.set(t.dest, t);
  return [...m.values()];
}

/** Unduh semua berkas yang belum ada, dengan laporan progres (byte, kecepatan). */
async function runDownloads(tasks, { signal, report, stage, gate }) {
  const todo = dedupe(tasks).filter((t) => !fileOK(t.dest, t.size));
  const total = todo.reduce((a, t) => a + (t.size || 0), 0);
  let done = 0;
  let files = 0;
  const start = Date.now();
  let lastEmit = 0;
  let lastBytes = 0;
  let lastTime = start;
  let speed = 0;
  const emit = (force) => {
    const now = Date.now();
    if (!force && now - lastEmit < 150) return;
    if (now - lastTime >= 500) {
      speed = ((done - lastBytes) / (now - lastTime)) * 1000;
      lastBytes = done;
      lastTime = now;
    }
    lastEmit = now;
    const percent = total > 0 ? Math.min(100, (done / total) * 100) : todo.length ? (files / todo.length) * 100 : 100;
    report({ stage, percent, doneBytes: done, totalBytes: total, speed, files, totalFiles: todo.length });
  };
  emit(true);
  if (!todo.length) return;
  await pool(todo, 16, async (t) => {
    await gate?.wait();
    await downloadFile(t.url, t.dest, { sha1: t.sha1, signal, gate, onBytes: (n) => { done += n; emit(false); } });
    files++;
  }, signal);
  emit(true);
}

async function gather(ctx, id, signal) {
  const ver = V.loadVersion(ctx, id);
  const jarId = ver.jar;
  const jarPaths = V.versionPaths(ctx, jarId);
  const tasks = [];
  if (ver.downloads?.client) {
    tasks.push({ url: ver.downloads.client.url, dest: jarPaths.jar, sha1: ver.downloads.client.sha1, size: ver.downloads.client.size });
  } else if (!fileOK(jarPaths.jar)) {
    throw new Error('Berkas game (client) tidak ditemukan untuk ' + id);
  }
  const libs = V.resolveLibraries(ctx, ver);
  tasks.push(...libs.downloads);

  const ai = ver.assetIndex;
  let assetIndex = null;
  if (ai) {
    const idxPath = path.join(ctx.dirs.assets, 'indexes', ai.id + '.json');
    if (!fileOK(idxPath, ai.size)) await downloadFile(ai.url, idxPath, { sha1: ai.sha1, signal });
    assetIndex = readJSON(idxPath, { objects: {} });
    for (const [name, o] of Object.entries(assetIndex.objects || {})) {
      const h2 = o.hash.slice(0, 2);
      tasks.push({ url: `https://resources.download.minecraft.net/${h2}/${o.hash}`, dest: path.join(ctx.dirs.assets, 'objects', h2, o.hash), sha1: o.hash, size: o.size, name });
    }
  }
  const lg = ver.logging?.client?.file;
  let logConfig = null;
  if (lg) {
    logConfig = path.join(ctx.dirs.assets, 'log_configs', lg.id);
    tasks.push({ url: lg.url, dest: logConfig, sha1: lg.sha1, size: lg.size });
  }
  return { ver, jarPath: jarPaths.jar, classpath: libs.classpath, natives: libs.natives, tasks, assetIndex, assetIndexName: ai?.id, logConfig };
}

async function runLoaderInstaller(ctx, inst, javaCmd, { signal, report }) {
  report({ stage: `Memasang ${inst.loader}…`, percent: 0 });
  const jar = await L.fetchInstaller(ctx, inst.loader, inst.loaderVersion, signal);
  const prof = path.join(ctx.dirs.mc, 'launcher_profiles.json');
  if (!fileOK(prof)) writeJSON(prof, { profiles: {}, version: 3 });
  const before = new Set(fs.readdirSync(ctx.dirs.versions));
  await new Promise((resolve, reject) => {
    const p = spawn(javaCmd, ['-jar', jar, '--installClient', ctx.dirs.mc], { cwd: ctx.dirs.mc, windowsHide: true });
    let out = '';
    const keep = (d) => { out = (out + d.toString()).slice(-4000); };
    p.stdout.on('data', keep);
    p.stderr.on('data', keep);
    const onAbort = () => p.kill();
    signal?.addEventListener('abort', onAbort, { once: true });
    p.on('error', reject);
    p.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) return reject(abortError());
      code === 0 ? resolve() : reject(new Error(`Pemasang ${inst.loader} gagal (kode ${code}).\n${out.split('\n').slice(-6).join('\n')}`));
    });
  });
  const ids = fs.readdirSync(ctx.dirs.versions);
  const cand = ids.filter((id) => {
    const j = readJSON(path.join(ctx.dirs.versions, id, id + '.json'), null);
    return j && j.inheritsFrom === inst.mc && (!before.has(id) || id.includes(inst.loaderVersion.split('-').pop()));
  });
  if (!cand.length) throw new Error('Versi hasil pemasangan loader tidak ditemukan.');
  return cand[0];
}

/**
 * Siapkan instance: unduh game, pustaka, aset, Java, dan loader.
 * Mengembalikan data peluncuran dan (bila baru) versionId.
 */
async function prepare(ctx, inst, { signal, onProgress = () => {}, gate } = {}) {
  const report = (o) => onProgress(o);
  const settings = ctx.settings();
  const isHorizon = inst.loader === 'horizon';
  let hBuild = null;
  if (isHorizon) {
    // Mesin Rust: ambil build dulu, karena ia yang menentukan versi Minecraft yang dipakai (mis. 26.3).
    hBuild = await H.ensureBuild(ctx, { signal, report, gate, keys: ctx.horizonKeys });
    const api = await H.launchApi(path.join(hBuild.dir, 'horizon-prepare' + H.EXE), signal);
    if (api.minecraft) inst = { ...inst, mc: String(api.minecraft) };
  }
  report({ stage: 'Memeriksa versi…', percent: 0 });
  await V.ensureVanillaJson(ctx, inst.mc, signal);

  const needLoaderInstall = (inst.loader === 'forge' || inst.loader === 'neoforge') &&
    !(inst.versionId && fileOK(V.versionPaths(ctx, inst.versionId).json));

  // Tahap 1: game dasar + aset + Java
  let g = await gather(ctx, inst.mc, signal);
  const component = g.ver.javaVersion?.component || 'jre-legacy';
  const useOwnJava = Boolean(settings.javaPath);
  let runtimePlan = null;
  if (!useOwnJava && !J.runtimeReady(ctx, component)) {
    report({ stage: 'Menyiapkan Java…', percent: 0 });
    runtimePlan = await J.planRuntime(ctx, component, signal);
    for (const d of runtimePlan.dirs) fs.mkdirSync(d, { recursive: true });
    g.tasks.push(...runtimePlan.tasks);
  }
  let serverJar = '';
  if (isHorizon) {
    const srv = g.ver.downloads?.server;
    if (!srv) throw new Error('Berkas server Minecraft tidak tersedia untuk ' + inst.mc);
    serverJar = path.join(ctx.dirs.cache, 'horizon', `server-${inst.mc}.jar`);
    g.tasks.push({ url: srv.url, dest: serverJar, sha1: srv.sha1, size: srv.size });
  }
  await runDownloads(g.tasks, { signal, report, stage: 'Mengunduh game', gate });
  if (runtimePlan) J.markRuntimeReady(ctx, component);

  const javaCmd = useOwnJava ? settings.javaPath : J.javaExe(ctx, component, true);
  const javaPath = useOwnJava ? settings.javaPath : J.javaExe(ctx, component, false);

  if (isHorizon) {
    const gameDirH = path.join(ctx.dirs.instances, inst.id, 'game');
    fs.mkdirSync(gameDirH, { recursive: true });
    const javaHome = useOwnJava ? path.dirname(path.dirname(settings.javaPath)) : J.runtimeDir(ctx, component);
    const prepared = await H.prepareResources(ctx, hBuild, { serverJar, javaHome }, { signal, report });
    report({ stage: 'Siap', percent: 100 });
    return { horizon: { build: hBuild, prepared }, mc: inst.mc, versionId: inst.mc, gameDir: gameDirH, javaPath };
  }

  // Tahap 2: loader
  let versionId = inst.versionId || inst.mc;
  if (inst.loader === 'fabric' && !(inst.versionId && fileOK(V.versionPaths(ctx, inst.versionId).json))) {
    report({ stage: 'Memasang Fabric…', percent: 0 });
    versionId = await L.installFabric(ctx, inst.mc, inst.loaderVersion, signal);
  } else if (needLoaderInstall) {
    versionId = await runLoaderInstaller(ctx, inst, javaCmd, { signal, report });
  }

  // Tahap 3: pustaka loader
  if (versionId !== inst.mc) {
    g = await gather(ctx, versionId, signal);
    await runDownloads(g.tasks, { signal, report, stage: 'Mengunduh pustaka loader', gate });
  }

  // Aset gaya lama (virtual / map_to_resources)
  let assetsRoot = ctx.dirs.assets;
  const gameDir = path.join(ctx.dirs.instances, inst.id, 'game');
  fs.mkdirSync(gameDir, { recursive: true });
  if (g.assetIndex && (g.assetIndex.virtual || g.assetIndex.map_to_resources)) {
    const target = g.assetIndex.map_to_resources ? path.join(gameDir, 'resources') : path.join(ctx.dirs.assets, 'virtual', 'legacy');
    for (const [name, o] of Object.entries(g.assetIndex.objects)) {
      const dest = path.join(target, ...name.split('/'));
      if (fileOK(dest, o.size)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(ctx.dirs.assets, 'objects', o.hash.slice(0, 2), o.hash), dest);
    }
    assetsRoot = g.assetIndex.map_to_resources ? target : target;
  }

  report({ stage: 'Siap', percent: 100 });
  return {
    versionId, ver: g.ver, jarPath: g.jarPath, classpath: g.classpath, natives: g.natives,
    assetIndexName: g.assetIndexName, assetsRoot, logConfig: g.logConfig, javaPath, gameDir
  };
}

module.exports = { prepare, runDownloads, gather };
