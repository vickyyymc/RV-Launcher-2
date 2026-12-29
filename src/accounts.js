'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const { getJSON, abortError } = require('./net');
const { readJSON, writeJSON, offlineUuid, dashUuid, sleep } = require('./util');

const MS = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const SCOPE = 'XboxLive.signin offline_access';

const XSTS_ERRORS = {
  2148916233: 'Akun Microsoft ini belum punya akun Xbox. Buat dulu di xbox.com.',
  2148916235: 'Xbox Live tidak tersedia di negara akun ini.',
  2148916236: 'Akun perlu verifikasi usia dewasa.',
  2148916237: 'Akun perlu verifikasi usia dewasa.',
  2148916238: 'Akun anak harus ditambahkan ke keluarga Microsoft oleh orang tua.'
};

function form(obj) { return new URLSearchParams(obj).toString(); }

async function postJSON(url, body, signal) {
  return getJSON(url, { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, signal });
}

class Accounts {
  /** crypt = { enc(str)->str, dec(str)->str } */
  constructor(ctx, crypt) {
    this.ctx = ctx;
    this.crypt = crypt;
    this.file = path.join(ctx.dirs.root, 'accounts.json');
    this.pending = null;
  }
  load() { return readJSON(this.file, { selected: '', list: [] }); }
  save(d) { writeJSON(this.file, d); }

  publicList() {
    const d = this.load();
    return {
      selected: d.selected,
      list: d.list.map((a) => ({ id: a.id, type: a.type, name: a.name, uuid: a.uuid }))
    };
  }

  select(id) {
    const d = this.load();
    if (!d.list.some((a) => a.id === id)) throw new Error('Akun tidak ditemukan.');
    d.selected = id;
    this.save(d);
  }

  remove(id) {
    const d = this.load();
    d.list = d.list.filter((a) => a.id !== id);
    if (d.selected === id) d.selected = d.list[0]?.id || '';
    this.save(d);
  }

  addOffline(name) {
    name = String(name || '').trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new Error('Nama harus 3-16 karakter: huruf, angka, atau garis bawah.');
    const d = this.load();
    const uuid = offlineUuid(name);
    if (d.list.some((a) => a.type === 'offline' && a.uuid === uuid)) throw new Error('Akun offline itu sudah ada.');
    const acc = { id: crypto.randomBytes(6).toString('hex'), type: 'offline', name, uuid };
    d.list.push(acc);
    d.selected = d.selected || acc.id;
    this.save(d);
    return acc.id;
  }

  /** Login Microsoft lewat device code. onCode({userCode, url}) dipanggil agar UI menampilkan kodenya. */
  async loginMicrosoft({ clientId, onCode, signal }) {
    if (!clientId) throw new Error('Login Microsoft belum disiapkan. Buka Akun > Tambah akun > Masuk Microsoft untuk mengisi Azure App ID.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)) throw new Error('Azure App ID tidak valid. Formatnya xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx (salin dari "Application (client) ID").');
    const dc = await getJSON(`${MS}/devicecode`, {
      body: form({ client_id: clientId, scope: SCOPE }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal
    }).catch((e) => {
      if (e.status && e.status >= 400 && e.status < 500) {
        const code = e.body?.error || '';
        const desc = String(e.body?.error_description || '').split('\n')[0].slice(0, 160);
        throw new Error(`Microsoft menolak App ID ini (${code || 'HTTP ' + e.status}). Pastikan jenis akun "Personal Microsoft accounts" dan "Allow public client flows" = Yes di portal Azure.${desc ? ' ' + desc : ''}`);
      }
      throw e;
    });
    onCode({ userCode: dc.user_code, url: dc.verification_uri });
    const until = Date.now() + dc.expires_in * 1000;
    let interval = (dc.interval || 5) * 1000;
    let tok = null;
    while (Date.now() < until) {
      await sleep(interval);
      if (signal?.aborted) throw abortError();
      try {
        tok = await getJSON(`${MS}/token`, {
          body: form({ grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code: dc.device_code }),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal
        });
        break;
      } catch (e) {
        const code = e.body?.error;
        if (code === 'authorization_pending') continue;
        if (code === 'slow_down') { interval += 5000; continue; }
        if (code === 'authorization_declined') throw new Error('Login ditolak.');
        if (code === 'expired_token') throw new Error('Kode kedaluwarsa. Coba lagi.');
        throw e;
      }
    }
    if (!tok) throw new Error('Waktu login habis.');
    const mc = await this.minecraftFromMs(tok.access_token, signal);
    const d = this.load();
    let acc = d.list.find((a) => a.type === 'msa' && a.uuid === mc.uuid);
    if (!acc) { acc = { id: crypto.randomBytes(6).toString('hex'), type: 'msa', uuid: mc.uuid, name: mc.name }; d.list.push(acc); }
    acc.name = mc.name;
    acc.refresh = this.crypt.enc(tok.refresh_token);
    acc.mc = this.crypt.enc(mc.token);
    acc.mcExp = Date.now() + (mc.expiresIn - 60) * 1000;
    d.selected = acc.id;
    this.save(d);
    return acc.id;
  }

  async minecraftFromMs(msToken, signal) {
    const xbl = await postJSON('https://user.auth.xboxlive.com/user/authenticate', {
      Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + msToken },
      RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT'
    }, signal);
    let xsts;
    try {
      xsts = await postJSON('https://xsts.auth.xboxlive.com/xsts/authorize', {
        Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] },
        RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT'
      }, signal);
    } catch (e) {
      const msg = XSTS_ERRORS[e.body?.XErr];
      if (msg) throw new Error(msg);
      throw e;
    }
    const uhs = xsts.DisplayClaims.xui[0].uhs;
    let mc;
    try {
      mc = await postJSON('https://api.minecraftservices.com/authentication/login_with_xbox', {
        identityToken: `XBL3.0 x=${uhs};${xsts.Token}`
      }, signal);
    } catch (e) {
      if (e.status === 403 || e.status === 401) throw new Error('Mojang menolak aplikasi ini (HTTP ' + e.status + '). App ID harus disetujui dulu lewat formulir https://aka.ms/AppRegistration; persetujuan bisa butuh beberapa hari.');
      throw e;
    }
    let prof;
    try {
      prof = await getJSON('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: 'Bearer ' + mc.access_token }, signal });
    } catch (e) {
      if (e.status === 404) throw new Error('Akun ini belum memiliki Minecraft Java Edition.');
      throw e;
    }
    return { token: mc.access_token, expiresIn: mc.expires_in, uuid: prof.id, name: prof.name };
  }

  async refresh(id, clientId, signal) {
    const d = this.load();
    const acc = d.list.find((a) => a.id === id);
    if (!acc || acc.type !== 'msa') return;
    if (!clientId) throw new Error('Azure App ID belum diisi di Pengaturan.');
    const tok = await getJSON(`${MS}/token`, {
      body: form({ grant_type: 'refresh_token', client_id: clientId, refresh_token: this.crypt.dec(acc.refresh), scope: SCOPE }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal
    }).catch((e) => { throw new Error('Sesi login habis. Masuk lagi lewat menu Akun.' + (e.body?.error ? ` (${e.body.error})` : '')); });
    const mc = await this.minecraftFromMs(tok.access_token, signal);
    acc.name = mc.name;
    acc.refresh = this.crypt.enc(tok.refresh_token || this.crypt.dec(acc.refresh));
    acc.mc = this.crypt.enc(mc.token);
    acc.mcExp = Date.now() + (mc.expiresIn - 60) * 1000;
    this.save(d);
  }

  /** Data otentikasi untuk peluncuran (menyegarkan token Microsoft bila perlu). */
  async authFor(id, clientId, signal) {
    let d = this.load();
    let acc = d.list.find((a) => a.id === (id || d.selected));
    if (!acc) throw new Error('Belum ada akun. Tambahkan akun di menu Akun.');
    if (acc.type === 'offline') return { type: 'offline', name: acc.name, uuid: acc.uuid, token: '0' };
    if (!acc.mc || Date.now() > (acc.mcExp || 0)) {
      await this.refresh(acc.id, clientId, signal);
      d = this.load();
      acc = d.list.find((a) => a.id === acc.id);
    }
    return { type: 'msa', name: acc.name, uuid: acc.uuid, token: this.crypt.dec(acc.mc) };
  }
}

module.exports = { Accounts, dashUuid };
