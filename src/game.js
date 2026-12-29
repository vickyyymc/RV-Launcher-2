'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { prepare } = require('./installer');
const { Gate } = require('./net');
const { buildLaunch, extractNatives } = require('./launch');
const H = require('./horizon');

class Game {
  constructor(ctx, instances, accounts) {
    this.ctx = ctx;
    this.instances = instances;
    this.accounts = accounts;
    this.child = null;
    this.logs = [];
    this.abort = null;
    this.gate = null;
  }

  get busy() { return Boolean(this.abort) || Boolean(this.child); }

  cancel() { this.abort?.abort(); this.gate?.resume(); }
  pause() { this.gate?.pause(); }
  resume() { this.gate?.resume(); }

  pushLog(line, onLog) {
    this.logs.push(line);
    if (this.logs.length > 600) this.logs.splice(0, this.logs.length - 600);
    onLog?.(line);
  }

  syncInstance(inst, prep) {
    const patch = {};
    if (prep.versionId !== inst.versionId) patch.versionId = prep.versionId;
    if (prep.mc && prep.mc !== inst.mc) patch.mc = prep.mc;
    if (Object.keys(patch).length) this.instances.update(inst.id, patch);
  }

  async install(instId, { onProgress } = {}) {
    const inst = this.instances.get(instId);
    if (!inst) throw new Error('Instance tidak ditemukan.');
    this.abort = new AbortController();
    this.gate = new Gate();
    try {
      const prep = await prepare(this.ctx, inst, { signal: this.abort.signal, onProgress, gate: this.gate });
      this.syncInstance(inst, prep);
      return prep;
    } finally {
      this.abort = null;
      this.gate = null;
    }
  }

  async play(instId, { onProgress, onLog, onStart, onExit } = {}) {
    if (this.child) throw new Error('Game sedang berjalan.');
    const inst = this.instances.get(instId);
    if (!inst) throw new Error('Instance tidak ditemukan.');
    const settings = this.ctx.settings();
    this.abort = new AbortController();
    this.gate = new Gate();
    let prep;
    let auth;
    try {
      auth = await this.accounts.authFor(null, (this.ctx.msClientId ? this.ctx.msClientId() : settings.msClientId), this.abort.signal);
      if (inst.loader === 'horizon') H.sessionJson(auth);   // gagal cepat bila bukan akun Microsoft
      prep = await prepare(this.ctx, inst, { signal: this.abort.signal, onProgress, gate: this.gate });
      this.syncInstance(inst, prep);
    } finally {
      this.abort = null;
      this.gate = null;
    }
    if (prep.horizon) {
      const home = path.join(path.dirname(prep.gameDir), 'home');
      fs.mkdirSync(home, { recursive: true });
      const hc = await H.buildClientArgs(prep.horizon.build, { prepared: prep.horizon.prepared, gameDir: prep.gameDir, homeDir: home, settings }, null);
      this.logs = [];
      const hchild = spawn(hc.command, hc.args, { cwd: hc.cwd, windowsHide: false, stdio: ['pipe', 'pipe', 'pipe'] });
      this.child = hchild;
      hchild.stdin.on('error', () => {});
      hchild.stdin.end(H.sessionJson(auth));
      const hfeed = (d) => d.toString().split(/\r?\n/).filter(Boolean).forEach((l) => this.pushLog(l, onLog));
      hchild.stdout.on('data', hfeed);
      hchild.stderr.on('data', hfeed);
      this.instances.update(inst.id, { lastPlayed: Date.now() });
      onStart?.();
      hchild.on('error', (e) => { this.child = null; onExit?.({ code: -1, error: e.message }); });
      hchild.on('close', (code) => { this.child = null; onExit?.({ code }); });
      return;
    }
    extractNatives(prep.natives, path.join(path.dirname(prep.gameDir), 'natives'));
    const cmd = buildLaunch({
      ver: prep.ver, inst, auth, prep, settings,
      ramMB: this.instances.effectiveRam(inst, settings),
      root: { assets: this.ctx.dirs.assets, libraries: this.ctx.dirs.libraries }
    });
    this.logs = [];
    fs.mkdirSync(cmd.cwd, { recursive: true });
    const child = spawn(cmd.command, cmd.args, { cwd: cmd.cwd, windowsHide: false });
    this.child = child;
    const feed = (d) => d.toString().split(/\r?\n/).filter(Boolean).forEach((l) => this.pushLog(l, onLog));
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    this.instances.update(inst.id, { lastPlayed: Date.now() });
    onStart?.();
    child.on('error', (e) => { this.child = null; onExit?.({ code: -1, error: e.message }); });
    child.on('close', (code) => { this.child = null; onExit?.({ code }); });
  }
}

module.exports = { Game };
