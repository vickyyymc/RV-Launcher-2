'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { getJSON } = require('./net');
const { fileOK } = require('./util');

const RUNTIME_INDEX = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';

function platformKey() {
  return process.arch === 'arm64' ? 'windows-arm64' : process.arch === 'ia32' ? 'windows-x86' : 'windows-x64';
}

function runtimeDir(ctx, component) { return path.join(ctx.dirs.runtime, component); }

function javaExe(ctx, component, console_ = false) {
  return path.join(runtimeDir(ctx, component), 'bin', console_ ? 'java.exe' : 'javaw.exe');
}

/** Rencana unduhan runtime Java resmi Mojang (tanpa perlu memasang Java sendiri). */
async function planRuntime(ctx, component, signal) {
  const idx = await getJSON(RUNTIME_INDEX, { signal });
  const entry = idx[platformKey()]?.[component]?.[0];
  if (!entry) throw new Error('Runtime Java tidak tersedia untuk ' + component);
  const manifest = await getJSON(entry.manifest.url, { signal });
  const base = runtimeDir(ctx, component);
  const tasks = [];
  const dirs = [];
  for (const [rel, f] of Object.entries(manifest.files)) {
    const dest = path.join(base, rel);
    if (f.type === 'directory') dirs.push(dest);
    else if (f.type === 'file' && f.downloads?.raw) {
      tasks.push({ url: f.downloads.raw.url, dest, sha1: f.downloads.raw.sha1, size: f.downloads.raw.size });
    }
  }
  return { tasks, dirs };
}

function markerPath(ctx, component) { return path.join(runtimeDir(ctx, component), '.rv-ok'); }

function runtimeReady(ctx, component) {
  return fileOK(markerPath(ctx, component)) && fileOK(javaExe(ctx, component, true));
}

function markRuntimeReady(ctx, component) {
  fs.mkdirSync(runtimeDir(ctx, component), { recursive: true });
  fs.writeFileSync(markerPath(ctx, component), new Date().toISOString());
}

module.exports = { planRuntime, javaExe, runtimeDir, runtimeReady, markRuntimeReady, platformKey, RUNTIME_INDEX };
