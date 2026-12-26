'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { sleep } = require('./util');

const UA = 'RVLauncher/1.0 (+https://github.com/vickyyymc/RVLauncher)';

/** Gerbang jeda/lanjut untuk unduhan. */
class Gate {
  constructor() { this.paused = false; this.waiters = []; }
  pause() { this.paused = true; }
  resume() { this.paused = false; this.waiters.splice(0).forEach((f) => f()); }
  wait() { return this.paused ? new Promise((r) => this.waiters.push(r)) : Promise.resolve(); }
}

function abortError() { const e = new Error('Dibatalkan'); e.name = 'AbortError'; return e; }

async function getJSON(url, opts = {}) {
  let last;
  for (let i = 0; i < 3; i++) {
    if (opts.signal?.aborted) throw abortError();
    try {
      const r = await fetch(url, {
        method: opts.body ? 'POST' : 'GET',
        headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers || {}) },
        body: opts.body,
        signal: opts.signal
      });
      if (!r.ok) {
        const err = new Error(`HTTP ${r.status}`);
        err.status = r.status;
        try { err.body = await r.json(); } catch { /* abaikan */ }
        throw err;
      }
      return await r.json();
    } catch (e) {
      last = e;
      if (opts.signal?.aborted) throw abortError();
      if (e.status && e.status >= 400 && e.status < 500 && e.status !== 429) throw e;
      await sleep(400 * (i + 1));
    }
  }
  throw last;
}

/** Unduh ke dest lewat berkas .part, cek SHA-1 bila ada. onBytes(n) dipanggil per potongan. */
async function downloadFile(url, dest, opts = {}) {
  const { sha1, signal, onBytes, gate } = opts;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal?.aborted) throw abortError();
    let counted = 0;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} ${url}`);
      const hash = sha1 ? crypto.createHash('sha1') : null;
      const gateStream = new Transform({
        async transform(c, _enc, cb) {
          try {
            counted += c.length; hash?.update(c); onBytes?.(c.length);
            if (gate?.paused) await gate.wait();   // tahan di sini: tekanan balik menghentikan pembacaan
            cb(null, c);
          } catch (e) { cb(e); }
        }
      });
      await pipeline(Readable.fromWeb(r.body), gateStream, fs.createWriteStream(tmp));
      if (hash && hash.digest('hex') !== sha1.toLowerCase()) throw new Error('Checksum tidak cocok: ' + path.basename(dest));
      fs.renameSync(tmp, dest);
      return;
    } catch (e) {
      last = e;
      onBytes?.(-counted);
      try { fs.rmSync(tmp, { force: true }); } catch { /* abaikan */ }
      if (signal?.aborted) throw abortError();
      await sleep(500 * (attempt + 1));
    }
  }
  throw last;
}

async function pool(items, limit, fn, signal) {
  let i = 0;
  let failed = null;
  const worker = async () => {
    while (!failed) {
      if (signal?.aborted) throw abortError();
      const idx = i++;
      if (idx >= items.length) return;
      try { await fn(items[idx], idx); } catch (e) { failed = e; throw e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) throw failed;
}

module.exports = { UA, getJSON, downloadFile, pool, abortError, Gate };
