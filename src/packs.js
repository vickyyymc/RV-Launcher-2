'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { safeJoin } = require('./util');

const KINDS = { resourcepacks: ['zip'], shaderpacks: ['zip', 'hshader'] };

function dirOf(gameDir, kind) {
  if (!KINDS[kind]) throw new Error('Jenis tidak dikenal.');
  return path.join(gameDir, kind);
}

function list(gameDir, kind) {
  const d = dirOf(gameDir, kind);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true })
    .filter((e) => e.isDirectory() || /\.(zip|hshader)$/i.test(e.name))
    .map((e) => {
      const full = path.join(d, e.name);
      let size = 0;
      try { if (e.isFile()) size = fs.statSync(full).size; } catch { /* abaikan */ }
      return { name: e.name, dir: e.isDirectory(), size };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function add(gameDir, kind, files) {
  const d = dirOf(gameDir, kind);
  fs.mkdirSync(d, { recursive: true });
  let n = 0;
  for (const f of files) {
    if (!(kind === 'shaderpacks' ? /\.(zip|hshader)$/i : /\.zip$/i).test(f)) continue;
    fs.copyFileSync(f, path.join(d, path.basename(f)));
    n++;
  }
  return n;
}

function remove(gameDir, kind, name) {
  fs.rmSync(safeJoin(dirOf(gameDir, kind), name), { recursive: true, force: true });
}

module.exports = { list, add, remove, dirOf, KINDS };
