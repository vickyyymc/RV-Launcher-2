'use strict';
// Mesin Rust "Horizon" (https://github.com/horizon-rust/horizon, LGPL-3.0+) lewat Launch API resminya.
// Alur: build Windows x64 dari rilis "nightly" -> cek SHA-256 + tanda tangan Ed25519 -> buka zip ->
// horizon-prepare menyiapkan data dari file Minecraft milik pemain -> horizon-client dijalankan dengan sesi lewat stdin.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const AdmZip = require('adm-zip');
const { downloadFile, abortError, UA } = require('./net');
const { fileOK, readJSON, writeJSON, rmrf, safeJoin } = require('./util');

const REPO = 'horizon-rust/horizon';
const TAG = 'nightly';
const ASSET = 'horizon-windows-x64.zip';
const BASE = `https://github.com/${REPO}/releases/download/${TAG}`;
// Kunci publik rilis Horizon (crates/horizon-release-sign/release-keys.txt di repo Horizon/Starling).
const RELEASE_KEYS = ['MU4oiIQcCxkZvbwSjjXs7SySCuM6ywRQ3nGaJYZG0gw='];
const EXE = process.platform === 'win32' ? '.exe' : '';

async function fetchBuffer(url, signal) {
  let last;
  for (let i = 0; i < 3; i++) {
    if (signal?.aborted) throw abortError();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal });
      if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      last = e;
      if (signal?.aborted) throw abortError();
      await new Promise((res) => setTimeout(res, 500 * (i + 1)));
    }
  }
  throw last;
}

/** Baca SHA256SUMS (format sha256sum): { namaBerkas: hex }. */
function parseSums(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/);
    if (m) out[m[2].replace(/^\.\//, '')] = m[1].toLowerCase();
  }
  return out;
}

function ed25519Public(b64) {
  const raw = Buffer.from(b64, 'base64');
  if (raw.length !== 32) throw new Error('Kunci publik tidak valid.');
  return crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]), format: 'der', type: 'spki' });
}

/** Tanda tangan sah bila salah satu baris .sig cocok dengan salah satu kunci rilis. */
function verifySignature(sumsBuf, sigText, tag = TAG, keys = RELEASE_KEYS) {
  const message = Buffer.concat([Buffer.from(`horizon release ${tag}\n`), sumsBuf]);
  const pubs = keys.map(ed25519Public);
  for (const line of String(sigText).split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    let sig;
    try { sig = Buffer.from(t, 'base64'); } catch { continue; }
    if (sig.length !== 64) continue;
    for (const k of pubs) if (crypto.verify(null, message, k, sig)) return true;
  }
  return false;
}

function sha256File(p) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(p).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** Cari folder yang berisi horizon-client dan horizon-prepare (zip bisa rata atau punya 1 folder induk). */
function findBuildDir(dir, depth = 0) {
  if (fileOK(path.join(dir, 'horizon-client' + EXE)) && fileOK(path.join(dir, 'horizon-prepare' + EXE))) return dir;
  if (depth >= 2) return null;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const r = findBuildDir(path.join(dir, e.name), depth + 1);
    if (r) return r;
  }
  return null;
}

function extractZip(zipPath, dest) {
  const zip = new AdmZip(zipPath);
  fs.mkdirSync(dest, { recursive: true });
  for (const e of zip.getEntries()) {
    const target = safeJoin(dest, e.entryName);   // tolak zip-slip
    if (e.isDirectory) { fs.mkdirSync(target, { recursive: true }); continue; }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, e.getData());
    const mode = (e.attr >>> 16) & 0o777;
    if (mode && process.platform !== 'win32') fs.chmodSync(target, mode);
  }
}

/** Versi Minecraft yang dipasang pada build nightly Horizon saat ini (null bila tak terjangkau). */
async function supportedVersion(signal) {
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${TAG}/research-lock.json`, { headers: { 'User-Agent': UA }, signal });
    if (!r.ok) return null;
    const v = (await r.json())?.minecraft?.version;
    return typeof v === 'string' && /^[0-9A-Za-z._+-]{1,40}$/.test(v) ? v : null;
  } catch { return null; }
}

function paths(ctx) {
  const root = path.join(ctx.dirs.root, 'horizon');
  return { root, builds: path.join(root, 'builds'), prepared: path.join(root, 'prepared'), zips: path.join(ctx.dirs.cache, 'horizon') };
}

/** Pastikan build Horizon terpasang. Mengembalikan { id, dir }. Memakai build lama bila sudah ada dan update=false. */
async function ensureBuild(ctx, { signal, report, gate, update = false, fetchImpl = null, keys }) {
  const P = paths(ctx);
  const state = readJSON(path.join(P.root, 'build.json'), null);
  if (state && !update) {
    const dir = path.join(P.builds, state.id);
    if (findBuildDir(dir)) return { id: state.id, dir: findBuildDir(dir) };
  }
  report({ stage: 'Memeriksa build Horizon terbaru…', percent: 0 });
  const get = fetchImpl || ((u) => fetchBuffer(u, signal));
  const sumsBuf = await get(`${BASE}/SHA256SUMS`);
  const sigBuf = await get(`${BASE}/SHA256SUMS.sig`);
  if (!verifySignature(sumsBuf, sigBuf.toString('utf8'), TAG, keys || RELEASE_KEYS)) {
    throw new Error('Tanda tangan build Horizon tidak sah. Unduhan dibatalkan demi keamanan.');
  }
  const want = parseSums(sumsBuf.toString('utf8'))[ASSET];
  if (!want) throw new Error(`${ASSET} tidak ada di daftar rilis Horizon.`);
  const id = want.slice(0, 12);
  const existing = findBuildDir(path.join(P.builds, id));
  if (existing) { writeJSON(path.join(P.root, 'build.json'), { id, tag: TAG, sha256: want, at: Date.now() }); return { id, dir: existing }; }

  const zipPath = path.join(P.zips, `${id}.zip`);
  let ok = false;
  if (fileOK(zipPath)) ok = (await sha256File(zipPath)) === want;
  if (!ok) {
    rmrf(zipPath);
    await downloadWithProgress(`${BASE}/${ASSET}`, zipPath, { signal, report, gate, stage: 'Mengunduh mesin Horizon' });
    if ((await sha256File(zipPath)) !== want) { rmrf(zipPath); throw new Error('SHA-256 build Horizon tidak cocok. Unduhan dibuang.'); }
  }
  report({ stage: 'Membuka mesin Horizon…', percent: 0 });
  const tmp = path.join(P.builds, id + '.tmp');
  rmrf(tmp);
  extractZip(zipPath, tmp);
  if (!findBuildDir(tmp)) { rmrf(tmp); throw new Error('Isi zip Horizon tidak berisi horizon-client dan horizon-prepare.'); }
  rmrf(path.join(P.builds, id));
  fs.renameSync(tmp, path.join(P.builds, id));
  writeJSON(path.join(P.root, 'build.json'), { id, tag: TAG, sha256: want, at: Date.now() });
  return { id, dir: findBuildDir(path.join(P.builds, id)) };
}

async function downloadWithProgress(url, dest, { signal, report, gate, stage }) {
  let done = 0;
  let total = 0;
  try {
    const head = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, signal });
    total = Number(head.headers.get('content-length')) || 0;
  } catch { /* ukuran tak diketahui */ }
  const start = Date.now();
  let last = 0;
  await downloadFile(url, dest, {
    signal, gate,
    onBytes: (n) => {
      done += n;
      const now = Date.now();
      if (now - last < 150) return;
      last = now;
      report({ stage, percent: total ? Math.min(100, (done / total) * 100) : 0, doneBytes: done, totalBytes: total, speed: (done / Math.max(1, now - start)) * 1000, files: 1, totalFiles: 1 });
    }
  });
}

function runCapture(exe, args, { signal, cwd, onLine, input } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd, windowsHide: true });
    let out = '';
    let err = '';
    let buf = '';
    const onAbort = () => p.kill();
    signal?.addEventListener('abort', onAbort, { once: true });
    p.stdout.on('data', (d) => {
      const s = d.toString();
      out += s;
      buf += s;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) onLine?.(line); }
    });
    p.stderr.on('data', (d) => { err = (err + d.toString()).slice(-4000); });
    p.on('error', reject);
    p.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) return reject(abortError());
      resolve({ code, out, err });
    });
    if (input != null) p.stdin.end(input); else p.stdin.end();
  });
}

async function launchApi(exe, signal) {
  const r = await runCapture(exe, ['--launch-api'], { signal });
  if (r.code !== 0) throw new Error('--launch-api gagal: ' + (r.err.trim().split('\n').pop() || 'kode ' + r.code));
  try { return JSON.parse(r.out); } catch { throw new Error('Jawaban --launch-api tidak terbaca.'); }
}

function optionNames(api) {
  return new Set((api.options || []).map((o) => (typeof o === 'string' ? o : o.name)));
}

/** Siapkan data Horizon dari file Minecraft yang sudah diunduh launcher. Mengembalikan folder prepared. */
async function prepareResources(ctx, build, prep, { signal, report }) {
  const P = paths(ctx);
  const preparer = path.join(build.dir, 'horizon-prepare' + EXE);
  const prepared = path.join(P.prepared, build.id);
  fs.mkdirSync(prepared, { recursive: true });
  const chk = await runCapture(preparer, ['--check', '--output', prepared], { signal });
  if (chk.code === 0) return prepared;

  const api = await launchApi(preparer, signal);
  const names = optionNames(api);
  for (const need of ['--prepare', '--output', '--minecraft-dir', '--server-jar', '--complete', '--progress']) {
    if (!names.has(need)) throw new Error(`Build Horizon ini tidak mendukung ${need}. Perbarui RV Launcher.`);
  }
  const args = ['--prepare', '--server-jar', prep.serverJar, '--minecraft-dir', ctx.dirs.mc, '--output', prepared, '--complete', '--progress', 'json'];
  if (prep.javaHome && names.has('--java-home')) args.push('--java-home', prep.javaHome);
  const rp = (o) => report({ totalBytes: 0, doneBytes: 0, speed: 0, totalFiles: 0, noPause: true, ...o });
  rp({ stage: 'Menyiapkan data game Rust (butuh beberapa menit)…', percent: 0 });
  let errorLine = '';
  const r = await runCapture(preparer, args, {
    signal, cwd: build.dir,
    onLine: (line) => {
      let j;
      try { j = JSON.parse(line); } catch { return; }
      if (typeof j.fraction === 'number') rp({ stage: 'Menyiapkan data game Rust', percent: Math.max(0, Math.min(100, j.fraction * 100)) });
      if (j.error) errorLine = String(j.error);
    }
  });
  if (r.code !== 0) throw new Error('Persiapan Horizon gagal: ' + (errorLine || r.err.trim().split('\n').pop() || 'kode ' + r.code));
  return prepared;
}

/** Sesi akun untuk stdin game. Horizon hanya mau untuk akun Microsoft pemilik Minecraft. */
function sessionJson(auth) {
  if (!auth || auth.type !== 'msa') throw new Error('Horizon hanya bisa dimainkan dengan akun Microsoft yang memiliki Minecraft Java. Masuk lewat menu Akun (mode offline tidak didukung mesin ini).');
  return JSON.stringify({ name: auth.name, uuid: String(auth.uuid).replace(/-/g, ''), access_token: auth.token, user_type: 'msa' });
}

async function buildClientArgs(build, { prepared, gameDir, homeDir, settings }, signal) {
  const client = path.join(build.dir, 'horizon-client' + EXE);
  const api = await launchApi(client, signal);
  const names = optionNames(api);
  for (const need of ['--resources', '--game-dir', '--session-stdin']) {
    if (!names.has(need)) throw new Error(`Build Horizon ini tidak mendukung ${need}.`);
  }
  const args = ['--resources', prepared, '--game-dir', gameDir];
  if (names.has('--home')) args.push('--home', homeDir);
  const w = Number(settings.resWidth) || 0;
  const h = Number(settings.resHeight) || 0;
  if (w >= 320 && h >= 240 && names.has('--width') && names.has('--height')) args.push('--width', String(w), '--height', String(h));
  args.push('--session-stdin');
  return { command: client, args, cwd: build.dir };
}

module.exports = { supportedVersion, ensureBuild, prepareResources, sessionJson, buildClientArgs, verifySignature, parseSums, findBuildDir, extractZip, paths, launchApi, runCapture, RELEASE_KEYS, ASSET, TAG, EXE };
