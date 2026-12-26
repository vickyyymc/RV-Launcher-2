'use strict';
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { getJSON, downloadFile } = require('./net');
const { sha1File, safeJoin } = require('./util');

const API = 'https://api.modrinth.com/v2';

function loaderCat(loader) { return loader === 'neoforge' ? 'neoforge' : loader; }

async function search({ query, mc, loader, offset = 0, signal }) {
  const facets = [['project_type:mod'], [`versions:${mc}`]];
  if (loader && loader !== 'vanilla') facets.push([`categories:${loaderCat(loader)}`]);
  const q = new URLSearchParams({ query: query || '', facets: JSON.stringify(facets), limit: '20', offset: String(offset) });
  const r = await getJSON(`${API}/search?${q}`, { signal });
  return r.hits.map((h) => ({
    id: h.project_id, slug: h.slug, title: h.title, description: h.description,
    icon: h.icon_url || '', downloads: h.downloads, author: h.author
  }));
}

function cleanName(file) { return file.replace(/\.disabled$/, ''); }

function modsDir(gameDir) { return path.join(gameDir, 'mods'); }

function readMeta(jarPath) {
  try {
    const zip = new AdmZip(jarPath);
    const fab = zip.getEntry('fabric.mod.json');
    if (fab) {
      const j = JSON.parse(fab.getData().toString('utf8'));
      return { name: j.name || j.id, version: j.version || '' };
    }
    const toml = zip.getEntry('META-INF/neoforge.mods.toml') || zip.getEntry('META-INF/mods.toml');
    if (toml) {
      const t = toml.getData().toString('utf8');
      const name = /displayName\s*=\s*"([^"]+)"/.exec(t)?.[1];
      let version = /^\s*version\s*=\s*"([^"]+)"/m.exec(t)?.[1] || '';
      if (version.includes('${')) version = '';
      return { name: name || '', version };
    }
  } catch { /* jar rusak: pakai nama berkas */ }
  return { name: '', version: '' };
}

function listInstalled(gameDir) {
  const dir = modsDir(gameDir);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => /\.jar(\.disabled)?$/i.test(f))
    .map((f) => {
      const meta = readMeta(path.join(dir, f));
      const base = cleanName(f).replace(/\.jar$/i, '');
      return { file: f, name: meta.name || base, version: meta.version, enabled: !f.endsWith('.disabled') };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function toggle(gameDir, file) {
  const dir = modsDir(gameDir);
  const from = safeJoin(dir, file);
  const to = file.endsWith('.disabled') ? from.slice(0, -'.disabled'.length) : from + '.disabled';
  fs.renameSync(from, to);
}

function remove(gameDir, file) { fs.rmSync(safeJoin(modsDir(gameDir), file), { force: true }); }

function addFiles(gameDir, files) {
  const dir = modsDir(gameDir);
  fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const f of files) {
    if (!/\.jar$/i.test(f)) continue;
    fs.copyFileSync(f, path.join(dir, path.basename(f)));
    n++;
  }
  return n;
}

async function versionFor(projectId, mc, loader, signal) {
  const q = new URLSearchParams({ game_versions: JSON.stringify([mc]) });
  if (loader && loader !== 'vanilla') q.set('loaders', JSON.stringify([loaderCat(loader)]));
  const vs = await getJSON(`${API}/project/${encodeURIComponent(projectId)}/version?${q}`, { signal });
  return vs.find((v) => v.version_type === 'release') || vs[0] || null;
}

async function installVersion(gameDir, v, signal) {
  const f = v.files.find((x) => x.primary) || v.files[0];
  if (!f) throw new Error('Berkas mod tidak ditemukan.');
  const dest = safeJoin(modsDir(gameDir), path.basename(f.filename));
  await downloadFile(f.url, dest, { sha1: f.hashes?.sha1, signal });
  return path.basename(dest);
}

/** Pasang mod beserta dependensi wajibnya (satu tingkat dalam). */
async function install({ gameDir, projectId, mc, loader, signal }) {
  const v = await versionFor(projectId, mc, loader, signal);
  if (!v) throw new Error('Tidak ada versi mod yang cocok dengan instance ini.');
  const installed = [await installVersion(gameDir, v, signal)];
  for (const dep of v.dependencies || []) {
    if (dep.dependency_type !== 'required' || !dep.project_id) continue;
    const dv = await versionFor(dep.project_id, mc, loader, signal);
    if (dv) installed.push(await installVersion(gameDir, dv, signal));
  }
  return installed;
}

/** Cek pembaruan lewat hash berkas, lalu ganti berkas lama. Mengembalikan jumlah yang diperbarui. */
async function updateAll({ gameDir, mc, loader, signal }) {
  const dir = modsDir(gameDir);
  if (!fs.existsSync(dir)) return 0;
  const files = fs.readdirSync(dir).filter((f) => /\.jar$/i.test(f));
  if (!files.length) return 0;
  const byHash = {};
  for (const f of files) byHash[await sha1File(path.join(dir, f))] = f;
  const body = { hashes: Object.keys(byHash), algorithm: 'sha1', loaders: loader === 'vanilla' ? [] : [loaderCat(loader)], game_versions: [mc] };
  const res = await getJSON(`${API}/version_files/update`, { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, signal });
  let n = 0;
  for (const [hash, v] of Object.entries(res)) {
    const f = v.files.find((x) => x.primary) || v.files[0];
    if (!f || f.hashes?.sha1 === hash) continue;
    await installVersion(gameDir, v, signal);
    fs.rmSync(path.join(dir, byHash[hash]), { force: true });
    n++;
  }
  return n;
}

module.exports = { search, listInstalled, toggle, remove, addFiles, install, updateAll, readMeta };
