'use strict';
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function defaultEnv() {
  return {
    os: process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux',
    arch: process.arch === 'arm64' ? 'arm64' : process.arch === 'ia32' ? 'x86' : 'x64',
    osVersion: os.release()
  };
}

function ruleMatches(rule, features, env) {
  if (rule.os) {
    if (rule.os.name && rule.os.name !== env.os) return false;
    if (rule.os.arch && rule.os.arch !== env.arch) return false;
    if (rule.os.version && !new RegExp(rule.os.version).test(env.osVersion)) return false;
  }
  if (rule.features) {
    for (const [k, v] of Object.entries(rule.features)) {
      if (Boolean(features[k]) !== v) return false;
    }
  }
  return true;
}

/** Aturan Mojang: tanpa aturan = boleh; selain itu aturan cocok terakhir yang menentukan. */
function allowed(rules, features = {}, env = defaultEnv()) {
  if (!rules || !rules.length) return true;
  let ok = false;
  for (const r of rules) if (ruleMatches(r, features, env)) ok = r.action === 'allow';
  return ok;
}

function offlineUuid(name) {
  const b = crypto.createHash('md5').update('OfflinePlayer:' + name, 'utf8').digest();
  b[6] = (b[6] & 0x0f) | 0x30;
  b[8] = (b[8] & 0x3f) | 0x80;
  return b.toString('hex');
}

function dashUuid(h) {
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** "grup:artefak:versi[:klasifier][@ekstensi]" -> jalur relatif gaya Maven. */
function mavenPath(name) {
  let ext = 'jar';
  let n = name;
  const at = n.indexOf('@');
  if (at >= 0) { ext = n.slice(at + 1); n = n.slice(0, at); }
  const [group, artifact, version, classifier] = n.split(':');
  const file = `${artifact}-${version}${classifier ? '-' + classifier : ''}.${ext}`;
  return `${group.replace(/\./g, '/')}/${artifact}/${version}/${file}`;
}

function sha1File(p) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

function fileOK(p, size) {
  try {
    const st = fs.statSync(p);
    return st.isFile() && (size == null || st.size === size);
  } catch { return false; }
}

function readJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

function writeJSON(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, p);
}

function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }

/** Jalur aman di dalam folder base (cegah ../). */
function safeJoin(base, rel) {
  const full = path.resolve(base, rel);
  const root = path.resolve(base) + path.sep;
  if (full !== path.resolve(base) && !full.startsWith(root)) throw new Error('Jalur tidak aman: ' + rel);
  return full;
}

function autoRamMB() {
  const gb = os.totalmem() / 1073741824;
  if (gb <= 4.5) return 1536;
  if (gb <= 8.5) return 3072;
  return 4096;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

module.exports = {
  defaultEnv, allowed, offlineUuid, dashUuid, mavenPath, sha1File, fileOK,
  readJSON, writeJSON, rmrf, safeJoin, autoRamMB, sleep
};
