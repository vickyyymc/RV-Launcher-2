'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { readJSON, writeJSON, rmrf, autoRamMB } = require('./util');

const LOADERS = ['vanilla', 'fabric', 'forge', 'neoforge', 'horizon'];

class Instances {
  constructor(ctx) {
    this.ctx = ctx;
    this.file = path.join(ctx.dirs.root, 'instances.json');
  }
  all() { return readJSON(this.file, []); }
  save(list) { writeJSON(this.file, list); }
  get(id) { return this.all().find((i) => i.id === id) || null; }

  create({ name, mc, loader = 'vanilla', loaderVersion = '', ram = 0 }) {
    name = String(name || '').trim().slice(0, 40);
    if (!name) throw new Error('Nama instance wajib diisi.');
    if (!mc) throw new Error('Pilih versi Minecraft.');
    if (!LOADERS.includes(loader)) throw new Error('Loader tidak dikenal.');
    if (loader !== 'vanilla' && !loaderVersion) throw new Error('Pilih versi loader.');
    const inst = {
      id: crypto.randomBytes(6).toString('hex'),
      name, mc, loader, loaderVersion: loader === 'vanilla' ? '' : loaderVersion,
      versionId: '', ram: Math.max(0, Math.min(65536, Number(ram) || 0)),
      createdAt: Date.now(), lastPlayed: 0
    };
    fs.mkdirSync(path.join(this.ctx.dirs.instances, inst.id, 'game'), { recursive: true });
    this.save([...this.all(), inst]);
    return inst;
  }

  update(id, patch) {
    const list = this.all();
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) throw new Error('Instance tidak ditemukan.');
    const allowedKeys = ['name', 'ram', 'versionId', 'lastPlayed', 'jvmArgs', 'mc'];
    if ('mc' in patch && !/^[0-9A-Za-z._+-]{1,40}$/.test(String(patch.mc))) throw new Error('Versi Minecraft tidak valid.');
    for (const k of allowedKeys) if (k in patch) list[i][k] = patch[k];
    if (typeof list[i].name === 'string') list[i].name = list[i].name.trim().slice(0, 40) || 'Instance';
    this.save(list);
    return list[i];
  }

  remove(id) {
    const list = this.all();
    if (!list.some((x) => x.id === id)) return;
    this.save(list.filter((x) => x.id !== id));
    rmrf(path.join(this.ctx.dirs.instances, id));
  }

  duplicate(id) {
    const src = this.get(id);
    if (!src) throw new Error('Instance tidak ditemukan.');
    const copy = { ...src, id: crypto.randomBytes(6).toString('hex'), name: (src.name + ' (salinan)').slice(0, 40), createdAt: Date.now(), lastPlayed: 0 };
    const from = path.join(this.ctx.dirs.instances, src.id, 'game');
    const to = path.join(this.ctx.dirs.instances, copy.id, 'game');
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true });
    else fs.mkdirSync(to, { recursive: true });
    this.save([...this.all(), copy]);
    return copy;
  }

  gameDir(id) { return path.join(this.ctx.dirs.instances, id, 'game'); }
  effectiveRam(inst, settings) { return inst.ram || Number(settings.defaultRam) || autoRamMB(); }
}

module.exports = { Instances, LOADERS };
