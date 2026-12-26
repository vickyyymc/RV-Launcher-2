'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { getJSON, downloadFile } = require('./net');
const { readJSON, writeJSON, fileOK, mavenPath, allowed, defaultEnv } = require('./util');

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';

async function listVersions(ctx) {
  const cache = path.join(ctx.dirs.cache, 'version_manifest.json');
  try {
    const m = await getJSON(MANIFEST);
    writeJSON(cache, m);
    return m.versions;
  } catch (e) {
    const m = readJSON(cache, null);
    if (m) return m.versions;
    throw new Error('Tidak bisa mengambil daftar versi. Periksa koneksi internet.');
  }
}

function versionPaths(ctx, id) {
  const dir = path.join(ctx.dirs.versions, id);
  return { dir, json: path.join(dir, id + '.json'), jar: path.join(dir, id + '.jar') };
}

async function ensureVanillaJson(ctx, id, signal) {
  const p = versionPaths(ctx, id);
  if (fileOK(p.json)) return;
  const list = await listVersions(ctx);
  const v = list.find((x) => x.id === id);
  if (!v) throw new Error('Versi tidak ditemukan: ' + id);
  await downloadFile(v.url, p.json, { sha1: v.sha1, signal });
}

function libKey(lib) {
  const [g, a, , c] = String(lib.name).split(':');
  return `${g}:${a}${c ? ':' + c : ''}`;
}

function mergeVersions(parent, child) {
  const m = { ...parent, ...child };
  const seen = new Set();
  m.libraries = [];
  for (const l of [...(child.libraries || []), ...(parent.libraries || [])]) {
    const k = libKey(l);
    if (seen.has(k)) continue;
    seen.add(k);
    m.libraries.push(l);
  }
  if (parent.arguments || child.arguments) {
    m.arguments = {
      game: [...(parent.arguments?.game || []), ...(child.arguments?.game || [])],
      jvm: [...(parent.arguments?.jvm || []), ...(child.arguments?.jvm || [])]
    };
  }
  if (child.minecraftArguments == null && parent.minecraftArguments) m.minecraftArguments = parent.minecraftArguments;
  m.jar = child.jar || parent.jar || parent.id;
  m.id = child.id;
  delete m.inheritsFrom;
  return m;
}

function loadVersion(ctx, id, depth = 0) {
  if (depth > 5) throw new Error('inheritsFrom terlalu dalam: ' + id);
  const raw = readJSON(versionPaths(ctx, id).json, null);
  if (!raw) throw new Error('Berkas versi tidak ada: ' + id);
  if (raw.inheritsFrom) return mergeVersions(loadVersion(ctx, raw.inheritsFrom, depth + 1), raw);
  if (!raw.jar) raw.jar = raw.id;
  return raw;
}

/** Daftar pustaka untuk Windows: classpath, unduhan, dan pustaka native gaya lama. */
function resolveLibraries(ctx, ver, env = defaultEnv()) {
  const classpath = [];
  const downloads = [];
  const natives = [];
  const archBits = env.arch === 'x86' ? '32' : '64';
  for (const lib of ver.libraries || []) {
    if (!allowed(lib.rules, {}, env)) continue;
    const d = lib.downloads;
    if (lib.natives && lib.natives[env.os]) {
      const cls = lib.natives[env.os].replace('${arch}', archBits);
      const a = d?.classifiers?.[cls];
      if (a) {
        const dest = path.join(ctx.dirs.libraries, a.path);
        downloads.push({ url: a.url, dest, sha1: a.sha1, size: a.size });
        natives.push({ file: dest, exclude: lib.extract?.exclude || ['META-INF/'] });
      }
      if (!d?.artifact) continue;
    }
    if (d?.artifact) {
      const a = d.artifact;
      const dest = path.join(ctx.dirs.libraries, a.path);
      if (a.url) downloads.push({ url: a.url, dest, sha1: a.sha1, size: a.size });
      classpath.push(dest);
    } else if (lib.name) {
      const rel = mavenPath(lib.name);
      const dest = path.join(ctx.dirs.libraries, rel);
      const base = lib.url || 'https://libraries.minecraft.net/';
      downloads.push({ url: base.replace(/\/?$/, '/') + rel, dest, sha1: lib.sha1, size: lib.size });
      classpath.push(dest);
    }
  }
  return { classpath, downloads, natives };
}

module.exports = {
  listVersions, versionPaths, ensureVanillaJson, mergeVersions, loadVersion, resolveLibraries, libKey
};
