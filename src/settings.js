'use strict';
const os = require('node:os');
const path = require('node:path');
const { readJSON, writeJSON } = require('./util');

function defaultSettings() {
  const low = os.totalmem() <= 4.5 * 1073741824 || os.cpus().length <= 4;
  return {
    accent: 'radeon',
    glass: !low,
    animations: !low,
    showRam: true,
    dim: 55,
    closeOnPlay: false,
    defaultRam: 0,
    javaPath: '',
    jvmArgs: '',
    resWidth: 0,
    resHeight: 0,
    msClientId: '',
    activeInstance: '',
    background: '',
    popupArt: ''
  };
}

const KEYS = Object.keys(defaultSettings());

class Settings {
  constructor(root) {
    this.file = path.join(root, 'settings.json');
    this.data = { ...defaultSettings(), ...readJSON(this.file, {}) };
  }
  get() { return this.data; }
  set(patch) {
    for (const [k, v] of Object.entries(patch || {})) {
      if (!KEYS.includes(k)) continue;
      const def = defaultSettings()[k];
      if (typeof def === 'boolean') this.data[k] = Boolean(v);
      else if (typeof def === 'number') this.data[k] = Number.isFinite(Number(v)) ? Number(v) : def;
      else this.data[k] = String(v ?? '');
    }
    writeJSON(this.file, this.data);
    return this.data;
  }
}

module.exports = { Settings, defaultSettings };
