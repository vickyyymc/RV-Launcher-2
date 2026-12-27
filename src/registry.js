'use strict';
// Katalog resmi Horizon (shader, resource pack, dst.): https://horizon-rust.github.io/horizon-mods/index.json
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { downloadFile, UA, abortError } = require('./net');
const { fileOK, readJSON, rmrf } = require('./util');

const INDEX_URL = 'https://horizon-rust.github.io/horizon-mods/index.json';
const MAX_AGE = 3600 * 1000;
// jenis folder game -> jenis katalog -> (folder tujuan, ekstensi sah)
const KINDS = {
  shaderpacks: { kinds: ['shader', 'shaderpack'], dir: 'shaderpacks', ext: /\.(zip|hshader)$/i },
  resourcepacks: { kinds: ['resourcepack'], dir: 'resourcepacks', ext: /\.zip$/i }
};

async function loadIndex(ctx, signal, fetchImpl = fetch) {
  const cache = path.join(ctx.dirs.cache, 'horizon-index.json');
  let age = Infinity;
  try { age = Date.now() - fs.statSync(cache).mtimeMs; } catch { /* belum ada */ }
  if (age < MAX_AGE) { const c = readJSON(cache, null); if (c?.projects) return c; }
  try {
    const r = await fetchImpl(INDEX_URL, { headers: { 'User-Agent': UA }, signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const text = await r.text();
    const idx = JSON.parse(text);
    if (idx.schema !== 1 || !Array.isArray(idx.projects)) throw new Error('Skema katalog tidak dikenal. Perbarui RV Launcher.');
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    fs.writeFileSync(cache, text);
    return idx;
  } catch (e) {
    if (signal?.aborted) throw abortError();
    const c = readJSON(cache, null);
    if (c?.projects) return c;
    throw new Error('Tidak bisa mengambil katalog Horizon: ' + e.message);
  }
}

function pickVersion(p, mc) {
  const vs = Array.isArray(p.versions) ? p.versions : [];
  const ok = vs.find((v) => v.game === mc && v.file);
  if (ok) return { v: ok, compatible: true };
  const any = vs.find((v) => v.file);
  return any ? { v: any, compatible: false } : null;
}

function revokedSet(idx) {
  const byHash = new Set();
  const byId = new Set();
  for (const r of idx.revoked || []) { if (r.sha256) byHash.add(String(r.sha256).toLowerCase()); else if (r.id) byId.add(r.id); }
  return { byHash, byId };
}

function search(idx, kind, { query = '', mc = '', limit = 60 } = {}) {
  const K = KINDS[kind];
  if (!K) throw new Error('Jenis tidak dikenal.');
  const q = String(query).trim().toLowerCase();
  const rev = revokedSet(idx);
  const out = [];
  for (const p of idx.projects) {
    if (!K.kinds.includes(p.kind) || rev.byId.has(p.id)) continue;
    if (q && !`${p.name} ${p.id} ${p.summary} ${(p.tags || []).join(' ')}`.toLowerCase().includes(q)) continue;
    const pv = pickVersion(p, mc);
    if (!pv || !K.ext.test(pv.v.file.name || '') || rev.byHash.has(String(pv.v.file.sha256 || '').toLowerCase())) continue;
    out.push({
      id: p.id, kind: p.kind, name: p.name, summary: p.summary || '', icon: /^https:\/\//.test(p.icon || '') ? p.icon : '',
      downloads: p.downloads || 0, stars: p.stars || 0, authors: (p.authors || []).join(', '),
      version: pv.v.version, game: pv.v.game || '', compatible: pv.compatible, size: pv.v.file.size || 0,
      signed: Boolean(p.key && pv.v.file.signature)
    });
  }
  out.sort((a, b) => (b.compatible - a.compatible) || (b.downloads - a.downloads) || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

function sha256File(p) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(p).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** Pasang satu proyek. Tautan dan hash diambil dari katalog sendiri, bukan dari layar. */
async function install(ctx, { gameDir, kind, projectId, mc, signal, allowOtherGame = false, idx = null }) {
  const K = KINDS[kind];
  if (!K) throw new Error('Jenis tidak dikenal.');
  idx = idx || await loadIndex(ctx, signal);
  const p = idx.projects.find((x) => x.id === projectId && K.kinds.includes(x.kind));
  if (!p) throw new Error('Proyek tidak ditemukan di katalog.');
  const rev = revokedSet(idx);
  if (rev.byId.has(p.id)) throw new Error('Proyek ini dicabut oleh katalog Horizon.');
  const pv = pickVersion(p, mc);
  if (!pv) throw new Error('Proyek ini belum punya berkas.');
  if (!pv.compatible && !allowOtherGame) throw new Error(`Hanya tersedia untuk Minecraft ${pv.v.game || '?'}, bukan ${mc}.`);
  const f = pv.v.file;
  const name = String(f.name || '');
  if (!/^[\w.\- ()]{1,100}$/.test(name) || !K.ext.test(name)) throw new Error('Nama berkas dari katalog tidak valid.');
  if (!/^https:\/\//.test(String(f.url || ''))) throw new Error('Tautan unduhan harus https.');
  const want = String(f.sha256 || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(want)) throw new Error('Katalog tidak memberi SHA-256; pemasangan dibatalkan.');
  if (rev.byHash.has(want)) throw new Error('Berkas ini dicabut oleh katalog Horizon.');
  const tmp = path.join(ctx.dirs.cache, 'horizon-dl', want + '.tmp');
  rmrf(tmp);
  await downloadFile(f.url, tmp, { signal });
  if ((await sha256File(tmp)) !== want) { rmrf(tmp); throw new Error('SHA-256 tidak cocok. Berkas dibuang.'); }
  const dir = path.join(gameDir, K.dir);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, name);
  fs.copyFileSync(tmp, dest);
  rmrf(tmp);
  return { name, version: pv.v.version };
}

module.exports = { loadIndex, search, install, pickVersion, KINDS, INDEX_URL };
