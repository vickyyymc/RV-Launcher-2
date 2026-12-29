'use strict';
// Modpack Modrinth (.mrpack): satu klik membuat instance + versi Minecraft + loader + semua mod.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const AdmZip = require('adm-zip');
const { getJSON, downloadFile, pool, abortError } = require('./net');
const { safeJoin, rmrf } = require('./util');

const API = 'https://api.modrinth.com/v2';
// Hanya host ini yang boleh dipakai berkas dalam .mrpack (sama seperti aturan resmi format Modrinth).
const HOSTS = new Set(['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com']);
const LOADER_KEYS = { 'fabric-loader': 'fabric', forge: 'forge', neoforge: 'neoforge' };
const SUPPORTED = ['fabric', 'forge', 'neoforge'];
const MAX_INDEX = 20 * 1024 * 1024;
const MAX_UNPACKED = 3 * 1024 * 1024 * 1024;

function hostOK(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.has(x.hostname); } catch { return false; }
}

function relOK(p) {
  return typeof p === 'string' && p.length > 0 && p.length < 260 && !/^[\\/]/.test(p) && !p.includes(':');
}

/** Baca dan periksa isi .mrpack. Tidak mengunduh apa pun. */
function readMrpack(file) {
  let zip;
  try { zip = new AdmZip(file); } catch { throw new Error('Berkas ini bukan modpack .mrpack yang valid.'); }
  const e = zip.getEntry('modrinth.index.json');
  if (!e) {
    if (zip.getEntry('manifest.json')) throw new Error('Ini modpack CurseForge. RV Launcher mendukung format Modrinth (.mrpack). Cari modpack yang sama di tab Modpack Modrinth.');
    throw new Error('Berkas ini bukan modpack .mrpack (modrinth.index.json tidak ada).');
  }
  if (e.header.size > MAX_INDEX) throw new Error('Isi modpack tidak wajar (indeks terlalu besar).');
  let idx;
  try { idx = JSON.parse(e.getData().toString('utf8')); } catch { throw new Error('modrinth.index.json rusak.'); }
  if (idx.formatVersion !== 1 || idx.game !== 'minecraft') throw new Error('Format modpack tidak didukung.');
  const deps = idx.dependencies || {};
  const mc = String(deps.minecraft || '');
  if (!/^[0-9A-Za-z._+-]{1,40}$/.test(mc)) throw new Error('Versi Minecraft di modpack tidak valid.');
  if ('quilt-loader' in deps) throw new Error('Modpack ini butuh Quilt, yang belum didukung RV Launcher.');
  let loader = 'vanilla';
  let loaderVersion = '';
  for (const [k, name] of Object.entries(LOADER_KEYS)) {
    if (!(k in deps)) continue;
    const v = String(deps[k]);
    if (!/^[0-9A-Za-z._+-]{1,60}$/.test(v)) throw new Error('Versi loader di modpack tidak valid.');
    loader = name;
    loaderVersion = name === 'forge' ? `${mc}-${v}` : v;
  }
  const files = [];
  for (const f of Array.isArray(idx.files) ? idx.files : []) {
    if (f?.env?.client === 'unsupported') continue;
    if (!relOK(f.path)) throw new Error('Modpack berisi jalur berkas yang tidak aman: ' + String(f.path).slice(0, 80));
    const sha1 = String(f.hashes?.sha1 || '').toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(sha1)) throw new Error('Modpack tidak memberi SHA-1 untuk ' + f.path);
    const url = (f.downloads || []).find(hostOK);
    if (!url) throw new Error('Tautan unduhan tidak diizinkan untuk ' + f.path);
    files.push({ path: f.path, url, sha1, sha512: String(f.hashes?.sha512 || '').toLowerCase(), size: Number(f.fileSize) || 0 });
  }
  const name = String(idx.name || path.basename(file, '.mrpack') || 'Modpack').replace(/[\r\n]+/g, ' ').trim().slice(0, 40) || 'Modpack';
  return { name, version: String(idx.versionId || ''), mc, loader, loaderVersion, files, zip };
}

function summary(p) {
  return { name: p.name, version: p.version, mc: p.mc, loader: p.loader, loaderVersion: p.loaderVersion, mods: p.files.length };
}

function sha512File(p) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('sha512');
    fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
  });
}

function extractOverrides(zip, gameDir) {
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  let total = 0;
  for (const e of entries) total += e.header.size;
  if (total > MAX_UNPACKED) throw new Error('Isi modpack terlalu besar setelah dibuka.');
  let n = 0;
  // overrides dulu, lalu client-overrides (menimpa); server-overrides tidak dipakai di klien
  for (const prefix of ['overrides/', 'client-overrides/']) {
    for (const e of entries) {
      if (!e.entryName.startsWith(prefix)) continue;
      const rel = e.entryName.slice(prefix.length);
      if (!relOK(rel)) throw new Error('Modpack berisi jalur tidak aman: ' + rel.slice(0, 80));
      const dest = safeJoin(gameDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.getData());
      n++;
    }
  }
  return n;
}

/**
 * Buat instance dari modpack dan pasang semua mod + overrides.
 * Minecraft dan loader diunduh sesudahnya oleh pemanggil (game.install), jadi hasilnya satu alur.
 * Bila gagal atau dibatalkan, instance setengah jadi dibuang.
 */
async function importPack(ctx, instances, file, { signal, onProgress = () => {}, name } = {}) {
  const pack = readMrpack(file);
  const inst = instances.create({
    name: name || pack.name, mc: pack.mc, loader: pack.loader, loaderVersion: pack.loaderVersion
  });
  const gameDir = instances.gameDir(inst.id);
  try {
    const total = pack.files.reduce((a, f) => a + f.size, 0);
    let done = 0;
    let count = 0;
    let lastBytes = 0;
    let lastTime = Date.now();
    let speed = 0;
    const emit = () => {
      const now = Date.now();
      if (now - lastTime >= 500) { speed = ((done - lastBytes) / (now - lastTime)) * 1000; lastBytes = done; lastTime = now; }
      const percent = total > 0 ? Math.min(100, (done / total) * 100) : pack.files.length ? (count / pack.files.length) * 100 : 100;
      onProgress({ stage: `Mengunduh mod ${count}/${pack.files.length}`, percent, doneBytes: done, totalBytes: total, speed, mc: pack.mc, noPause: true });
    };
    emit();
    await pool(pack.files, 6, async (f) => {
      const dest = safeJoin(gameDir, f.path);
      await downloadFile(f.url, dest, { sha1: f.sha1, signal, onBytes: (n) => { done += n; emit(); } });
      if (/^[0-9a-f]{128}$/.test(f.sha512) && (await sha512File(dest)) !== f.sha512) {
        rmrf(dest);
        throw new Error('SHA-512 tidak cocok: ' + path.basename(f.path));
      }
      count++; emit();
    }, signal);
    if (signal?.aborted) throw abortError();
    onProgress({ stage: 'Menyalin konfigurasi modpack', percent: 100, mc: pack.mc, noPause: true });
    extractOverrides(pack.zip, gameDir);
  } catch (e) {
    instances.remove(inst.id);
    throw e;
  }
  return { inst, info: summary(pack) };
}

/* ---------- Modrinth online ---------- */

async function searchPacks({ query, offset = 0, signal } = {}) {
  const facets = [['project_type:modpack'], SUPPORTED.map((l) => `categories:${l}`)];
  const q = new URLSearchParams({ query: query || '', facets: JSON.stringify(facets), limit: '20', offset: String(offset), index: query ? 'relevance' : 'downloads' });
  const r = await getJSON(`${API}/search?${q}`, { signal });
  return r.hits.map((h) => ({
    id: h.project_id, title: h.title, description: h.description, icon: h.icon_url || '', downloads: h.downloads, author: h.author
  }));
}

async function packVersions(projectId, signal) {
  const q = new URLSearchParams({ loaders: JSON.stringify(SUPPORTED) });
  const vs = await getJSON(`${API}/project/${encodeURIComponent(projectId)}/version?${q}`, { signal });
  return vs.slice(0, 30).map((v) => ({
    id: v.id, name: v.name || v.version_number, number: v.version_number, type: v.version_type,
    mc: (v.game_versions || []).slice(-2).join(', '), loaders: (v.loaders || []).filter((l) => SUPPORTED.includes(l))
  }));
}

/** Unduh berkas .mrpack sebuah versi ke cache; hanya dari cdn.modrinth.com dan dicek SHA-1. */
async function downloadVersion(ctx, versionId, { signal } = {}) {
  const v = await getJSON(`${API}/version/${encodeURIComponent(versionId)}`, { signal });
  const f = (v.files || []).find((x) => x.primary) || (v.files || [])[0];
  if (!f || !/\.mrpack$/i.test(String(f.filename || ''))) throw new Error('Versi ini tidak punya berkas modpack (.mrpack).');
  if (!hostOK(f.url) || new URL(f.url).hostname !== 'cdn.modrinth.com') throw new Error('Tautan unduhan modpack tidak diizinkan.');
  const sha1 = String(f.hashes?.sha1 || '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(sha1)) throw new Error('Modrinth tidak memberi SHA-1 untuk modpack ini.');
  const dest = path.join(ctx.dirs.cache, 'modpacks', sha1 + '.mrpack');
  await downloadFile(f.url, dest, { sha1, signal });
  return dest;
}

module.exports = { readMrpack, importPack, searchPacks, packVersions, downloadVersion, summary, hostOK };
