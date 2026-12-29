'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const AdmZip = require('adm-zip');

const U = require('../src/util');
const V = require('../src/versions');
const { buildLaunch, extractNatives, splitArgs } = require('../src/launch');
const { prepare } = require('../src/installer');
const { Instances } = require('../src/instances');
const { Accounts } = require('../src/accounts');
const mods = require('../src/mods');

const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
const WIN = { os: 'windows', arch: 'x64', osVersion: '10.0.22631' };

function mkCtx(extra = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-'));
  const dirs = {
    root, mc: path.join(root, 'mc'), versions: path.join(root, 'mc', 'versions'), libraries: path.join(root, 'mc', 'libraries'),
    assets: path.join(root, 'mc', 'assets'), runtime: path.join(root, 'runtime'), cache: path.join(root, 'cache'), instances: path.join(root, 'instances')
  };
  Object.values(dirs).forEach((d) => fs.mkdirSync(d, { recursive: true }));
  return { dirs, settings: () => ({ javaPath: '', jvmArgs: '-Dfoo=bar', resWidth: 0, resHeight: 0, defaultRam: 0, ...extra }) };
}

test('aturan Mojang: os, arch, versi, fitur', () => {
  assert.equal(U.allowed(undefined, {}, WIN), true);
  assert.equal(U.allowed([{ action: 'allow', os: { name: 'osx' } }], {}, WIN), false);
  assert.equal(U.allowed([{ action: 'allow' }, { action: 'disallow', os: { name: 'osx' } }], {}, WIN), true);
  assert.equal(U.allowed([{ action: 'allow' }, { action: 'disallow', os: { name: 'windows' } }], {}, WIN), false);
  assert.equal(U.allowed([{ action: 'allow', os: { name: 'windows', arch: 'x86' } }], {}, WIN), false);
  assert.equal(U.allowed([{ action: 'allow', os: { name: 'windows', version: '^10\\.' } }], {}, WIN), true);
  assert.equal(U.allowed([{ action: 'allow', features: { has_custom_resolution: true } }], {}, WIN), false);
  assert.equal(U.allowed([{ action: 'allow', features: { has_custom_resolution: true } }], { has_custom_resolution: true }, WIN), true);
});

test('UUID offline sesuai standar (Steve) dan jalur Maven', () => {
  assert.equal(U.offlineUuid('Steve'), '5627dd98e6be3c21b8a8e92344183641');
  assert.equal(U.mavenPath('org.ow2.asm:asm:9.7'), 'org/ow2/asm/asm/9.7/asm-9.7.jar');
  assert.equal(U.mavenPath('org.lwjgl:lwjgl:3.3.3:natives-windows'), 'org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows.jar');
  assert.throws(() => U.safeJoin('/a/b', '../c'));
});

test('mergeVersions: Fabric di atas vanilla, tanpa duplikat pustaka', () => {
  const parent = { id: '1.21.1', mainClass: 'vanilla.Main', libraries: [{ name: 'org.ow2.asm:asm:9.6' }, { name: 'a:b:1' }], arguments: { game: ['--a'], jvm: ['-x'] }, downloads: { client: {} } };
  const child = { id: 'fabric-loader-0.16-1.21.1', inheritsFrom: '1.21.1', mainClass: 'fabric.Main', libraries: [{ name: 'org.ow2.asm:asm:9.7' }], arguments: { game: ['--fabric'], jvm: ['-y'] } };
  const m = V.mergeVersions(parent, child);
  assert.equal(m.mainClass, 'fabric.Main');
  assert.equal(m.jar, '1.21.1');
  assert.deepEqual(m.libraries.map((l) => l.name), ['org.ow2.asm:asm:9.7', 'a:b:1']);
  assert.deepEqual(m.arguments.game, ['--a', '--fabric']);
  assert.ok(m.downloads.client);
});

test('splitArgs menghormati tanda kutip', () => {
  assert.deepEqual(splitArgs('-Da=1 "-Db=x y" -Dc'), ['-Da=1', '-Db=x y', '-Dc']);
});

test('pustaka gaya lama: native Windows diekstrak, mac dilewati', () => {
  const ctx = mkCtx();
  const ver = {
    libraries: [
      { name: 'org.lwjgl.lwjgl:lwjgl-platform:2.9.4', natives: { windows: 'natives-windows', osx: 'natives-osx' }, extract: { exclude: ['META-INF/'] },
        downloads: { classifiers: { 'natives-windows': { path: 'org/lwjgl/lwjgl-platform-natives-windows.jar', url: 'u1', sha1: 'x', size: 1 }, 'natives-osx': { path: 'o.jar', url: 'u2', size: 1 } } } },
      { name: 'mac:only:1', rules: [{ action: 'allow', os: { name: 'osx' } }], downloads: { artifact: { path: 'mac.jar', url: 'u3', size: 1 } } },
      { name: 'com.google:guava:21', downloads: { artifact: { path: 'guava.jar', url: 'u4', sha1: 'y', size: 2 } } }
    ]
  };
  const r = V.resolveLibraries(ctx, ver, WIN);
  assert.equal(r.classpath.length, 1);
  assert.ok(r.classpath[0].endsWith('guava.jar'));
  assert.equal(r.natives.length, 1);
  assert.equal(r.downloads.length, 2);
});

test('extractNatives menolak zip-slip dan menghormati exclude', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rvn-'));
  const zip = new AdmZip();
  zip.addFile('lwjgl64.dll', Buffer.from('dll'));
  zip.addFile('META-INF/MANIFEST.MF', Buffer.from('m'));
  const f = path.join(dir, 'n.jar');
  zip.writeZip(f);
  extractNatives([{ file: f, exclude: ['META-INF/'] }], path.join(dir, 'out'));
  assert.ok(fs.existsSync(path.join(dir, 'out', 'lwjgl64.dll')));
  assert.ok(!fs.existsSync(path.join(dir, 'out', 'META-INF')));
  // entri jahat ../ harus ditolak, bukan ditulis di luar folder
  const evil = new AdmZip();
  evil.addFile('../../evil.dll', Buffer.from('x'));
  const ef = path.join(dir, 'evil.jar');
  evil.writeZip(ef);
  const safe = (() => { try { extractNatives([{ file: ef, exclude: [] }], path.join(dir, 'out2')); return true; } catch { return false; } })();
  assert.ok(!fs.existsSync(path.join(dir, '..', 'evil.dll')) && !fs.existsSync(path.join(dir, 'evil.dll')), 'tidak boleh menulis di luar folder');
  assert.equal(typeof safe, 'boolean');
});

test('buildLaunch format modern dan lama', () => {
  const prep = {
    versionId: 'fabric-x', classpath: ['C:\\l\\a.jar', 'C:\\l\\b.jar'], jarPath: 'C:\\v\\1.21.1.jar', gameDir: 'C:\\i\\game', assetsRoot: 'C:\\a',
    assetIndexName: '17', javaPath: 'C:\\j\\javaw.exe', logConfig: 'C:\\a\\log.xml'
  };
  const auth = { type: 'offline', name: 'Steve', uuid: 'u', token: '0' };
  const ver = {
    type: 'release', mainClass: 'M', logging: { client: { argument: '-Dlog4j.configurationFile=${path}' } },
    arguments: {
      jvm: [{ rules: [{ action: 'allow', os: { name: 'osx' } }], value: '-XstartOnFirstThread' }, '-Djava.library.path=${natives_directory}', '-cp', '${classpath}'],
      game: ['--username', '${auth_player_name}', '--version', '${version_name}', { rules: [{ action: 'allow', features: { has_custom_resolution: true } }], value: ['--width', '${resolution_width}'] }]
    }
  };
  const c = buildLaunch({ ver, inst: {}, auth, prep, settings: { jvmArgs: '-Dfoo=bar', resWidth: 1280, resHeight: 720 }, ramMB: 3072, root: { assets: 'C:\\a', libraries: 'C:\\l' } });
  const a = c.args;
  assert.ok(a.includes('-Xmx3072M'));
  assert.ok(a.includes('-Dfoo=bar'));
  assert.ok(!a.includes('-XstartOnFirstThread'));
  assert.ok(a.some((x) => x.startsWith('-Dlog4j.configurationFile=')));
  assert.equal(a[a.indexOf('-cp') + 1], 'C:\\l\\a.jar;C:\\l\\b.jar;C:\\v\\1.21.1.jar');
  assert.equal(a[a.indexOf('M') + 2], 'Steve');
  assert.ok(a.includes('--width') && a.includes('1280'));
  assert.equal(c.command, 'C:\\j\\javaw.exe');

  const old = { type: 'release', mainClass: 'O', minecraftArguments: '--username ${auth_player_name} --gameDir ${game_directory} --assetsDir ${game_assets}' };
  const c2 = buildLaunch({ ver: old, inst: {}, auth, prep, settings: {}, ramMB: 1024, root: { assets: 'C:\\a', libraries: 'C:\\l' } });
  assert.ok(c2.args.includes('-cp'));
  assert.ok(c2.args.join(' ').includes('--gameDir C:\\i\\game'));
});

/* ---------- jaringan palsu untuk uji alur pemasangan ---------- */
function installFakeNet() {
  const files = new Map();
  const put = (url, content) => { const b = Buffer.isBuffer(content) ? content : Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)); files.set(url, b); return b; };
  const real = global.fetch;
  global.fetch = async (url) => {
    const b = files.get(String(url));
    if (!b) return new Response('nf', { status: 404 });
    return new Response(b, { status: 200 });
  };
  return { put, files, restore: () => { global.fetch = real; } };
}

test('prepare + launch: Fabric end-to-end dengan jaringan palsu', async () => {
  const net = installFakeNet();
  try {
    const ctx = mkCtx();
    const clientJar = net.put('https://c/client.jar', 'CLIENTJAR');
    const lib1 = net.put('https://c/asm.jar', 'ASM');
    const nz = new AdmZip(); nz.addFile('lwjgl.dll', Buffer.from('DLL'));
    const nativeJar = net.put('https://c/lwjgl-natives.jar', nz.toBuffer());
    const obj = ['hello', 'world', 'sound'].map((x) => net.put(`__${x}`, x));
    const hashes = obj.map((b) => sha1(b));
    obj.forEach((b, i) => net.put(`https://resources.download.minecraft.net/${hashes[i].slice(0, 2)}/${hashes[i]}`, b));
    const idx = net.put('https://c/assets17.json', { objects: { 'a/b.ogg': { hash: hashes[0], size: obj[0].length }, 'c.ogg': { hash: hashes[1], size: obj[1].length }, 'd.ogg': { hash: hashes[2], size: obj[2].length } } });
    const vjson = {
      id: '1.21.1', type: 'release', mainClass: 'net.minecraft.client.main.Main', javaVersion: { component: 'java-runtime-delta' },
      assetIndex: { id: '17', url: 'https://c/assets17.json', sha1: sha1(idx), size: idx.length },
      downloads: { client: { url: 'https://c/client.jar', sha1: sha1(clientJar), size: clientJar.length } },
      libraries: [
        { name: 'org.ow2.asm:asm:9.6', downloads: { artifact: { path: 'org/ow2/asm/asm/9.6/asm-9.6.jar', url: 'https://c/asm.jar', sha1: sha1(lib1), size: lib1.length } } },
        { name: 'org.lwjgl:lwjgl:3.3.3:natives-windows', rules: [{ action: 'allow', os: { name: 'windows' } }], downloads: { artifact: { path: 'org/lwjgl/lwjgl-natives-windows.jar', url: 'https://c/lwjgl-natives.jar', sha1: sha1(nativeJar), size: nativeJar.length } } },
        { name: 'x:mac:1', rules: [{ action: 'allow', os: { name: 'osx' } }], downloads: { artifact: { path: 'mac.jar', url: 'https://c/none.jar', size: 1 } } }
      ],
      arguments: { game: ['--username', '${auth_player_name}', '--assetIndex', '${assets_index_name}'], jvm: ['-Djava.library.path=${natives_directory}', '-cp', '${classpath}'] }
    };
    const vb = net.put('https://c/1.21.1.json', vjson);
    net.put('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', { versions: [{ id: '1.21.1', type: 'release', url: 'https://c/1.21.1.json', sha1: sha1(vb) }] });
    const java = net.put('https://c/java.exe', 'JAVA'); const javaw = net.put('https://c/javaw.exe', 'JAVAW');
    const man = net.put('https://c/rt-manifest.json', { files: {
      bin: { type: 'directory' }, 'bin/java.exe': { type: 'file', downloads: { raw: { url: 'https://c/java.exe', sha1: sha1(java), size: java.length } } },
      'bin/javaw.exe': { type: 'file', downloads: { raw: { url: 'https://c/javaw.exe', sha1: sha1(javaw), size: javaw.length } } } } });
    net.put('https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json',
      { 'windows-x64': { 'java-runtime-delta': [{ manifest: { url: 'https://c/rt-manifest.json', sha1: sha1(man), size: man.length } }] },
        'windows-arm64': { 'java-runtime-delta': [{ manifest: { url: 'https://c/rt-manifest.json' } }] }, 'windows-x86': { 'java-runtime-delta': [{ manifest: { url: 'https://c/rt-manifest.json' } }] } });
    net.put('https://meta.fabricmc.net/v2/versions/loader/1.21.1/0.16.9/profile/json', {
      id: 'fabric-loader-0.16.9-1.21.1', inheritsFrom: '1.21.1', type: 'release', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
      arguments: { game: [], jvm: ['-DFabricMcEmu= net.minecraft.client.main.Main '] },
      libraries: [{ name: 'net.fabricmc:fabric-loader:0.16.9', url: 'https://maven.fabricmc.net/' }]
    });
    net.put('https://maven.fabricmc.net/net/fabricmc/fabric-loader/0.16.9/fabric-loader-0.16.9.jar', 'FABRICLOADER');

    const instances = new Instances(ctx);
    const inst = instances.create({ name: 'Uji', mc: '1.21.1', loader: 'fabric', loaderVersion: '0.16.9' });
    const events = [];
    const prep = await prepare(ctx, inst, { onProgress: (e) => events.push(e) });

    assert.equal(prep.versionId, 'fabric-loader-0.16.9-1.21.1');
    assert.ok(fs.existsSync(prep.jarPath));
    assert.ok(fs.existsSync(path.join(ctx.dirs.runtime, 'java-runtime-delta', 'bin', 'javaw.exe')));
    assert.ok(fs.existsSync(path.join(ctx.dirs.runtime, 'java-runtime-delta', '.rv-ok')));
    for (const h of hashes) assert.ok(fs.existsSync(path.join(ctx.dirs.assets, 'objects', h.slice(0, 2), h)));
    assert.ok(prep.classpath.some((p) => p.endsWith('fabric-loader-0.16.9.jar')));
    assert.ok(prep.classpath.some((p) => p.endsWith('asm-9.6.jar')));
    assert.ok(!prep.classpath.some((p) => p.endsWith('mac.jar')));
    const pct = events.filter((e) => e.stage === 'Mengunduh game').map((e) => e.percent);
    assert.ok(pct.length >= 2 && pct[pct.length - 1] === 100, 'progres harus berakhir 100');
    assert.deepEqual([...pct].sort((a, b) => a - b), pct, 'progres tidak boleh mundur');

    // pemanggilan kedua: semuanya sudah ada, tanpa unduhan baru
    const before = net.files.size;
    let fetches = 0; const f0 = global.fetch; global.fetch = (...a) => { fetches++; return f0(...a); };
    inst.versionId = prep.versionId;
    await prepare(ctx, inst, {});
    assert.ok(fetches <= 3, 'hanya metadata kecil yang boleh diambil lagi, ada ' + fetches);
    global.fetch = f0;
    assert.equal(net.files.size, before);

    const cmd = buildLaunch({ ver: prep.ver, inst, auth: { type: 'offline', name: 'Steve', uuid: 'u', token: '0' }, prep, settings: ctx.settings(), ramMB: 2048, root: { assets: ctx.dirs.assets, libraries: ctx.dirs.libraries } });
    assert.ok(cmd.args.includes('net.fabricmc.loader.impl.launch.knot.KnotClient'));
    assert.ok(cmd.args.includes('Steve'));
    assert.equal(cmd.args[cmd.args.indexOf('--assetIndex') + 1], '17');
    extractNatives(prep.natives, cmd.nativesDir);
  } finally { net.restore(); }
});

test('checksum salah ditolak dan tidak meninggalkan berkas rusak', async () => {
  const net = installFakeNet();
  try {
    net.put('https://c/x.bin', 'isi-asli');
    const { downloadFile } = require('../src/net');
    const dest = path.join(os.tmpdir(), 'rv-bad-' + Date.now(), 'x.bin');
    await assert.rejects(downloadFile('https://c/x.bin', dest, { sha1: 'deadbeef' }));
    assert.ok(!fs.existsSync(dest));
    assert.ok(!fs.existsSync(dest + '.part'));
  } finally { net.restore(); }
});

test('instance: buat, salin, hapus; nama kosong ditolak', () => {
  const ctx = mkCtx();
  const I = new Instances(ctx);
  assert.throws(() => I.create({ name: ' ', mc: '1.21' }));
  assert.throws(() => I.create({ name: 'a', mc: '1.21', loader: 'fabric' }));
  const a = I.create({ name: 'A', mc: '1.21.1' });
  fs.writeFileSync(path.join(I.gameDir(a.id), 'options.txt'), 'x');
  const b = I.duplicate(a.id);
  assert.ok(fs.existsSync(path.join(I.gameDir(b.id), 'options.txt')));
  I.remove(a.id);
  assert.equal(I.all().length, 1);
  assert.ok(!fs.existsSync(path.join(ctx.dirs.instances, a.id)));
});

test('akun offline: validasi nama dan duplikat', () => {
  const ctx = mkCtx();
  const A = new Accounts(ctx, { enc: (s) => s, dec: (s) => s });
  assert.throws(() => A.addOffline('ab'));
  assert.throws(() => A.addOffline('nama salah!'));
  const id = A.addOffline('Steve');
  assert.throws(() => A.addOffline('Steve'));
  assert.equal(A.publicList().selected, id);
  assert.equal(A.publicList().list[0].uuid, '5627dd98e6be3c21b8a8e92344183641');
});

test('mod: daftar, nonaktifkan, hapus, tambah', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rvm-'));
  const md = path.join(dir, 'mods'); fs.mkdirSync(md);
  const z = new AdmZip(); z.addFile('fabric.mod.json', Buffer.from(JSON.stringify({ id: 'sodium', name: 'Sodium', version: '0.6.0' }))); z.writeZip(path.join(md, 'sodium.jar'));
  fs.writeFileSync(path.join(md, 'rusak.jar'), 'bukan zip');
  let l = mods.listInstalled(dir);
  assert.equal(l.find((x) => x.name === 'Sodium').version, '0.6.0');
  assert.ok(l.some((x) => x.name === 'rusak'));
  mods.toggle(dir, 'sodium.jar');
  assert.equal(mods.listInstalled(dir).find((x) => x.name === 'Sodium').enabled, false);
  mods.toggle(dir, 'sodium.jar.disabled');
  assert.equal(mods.listInstalled(dir).find((x) => x.name === 'Sodium').enabled, true);
  assert.throws(() => mods.remove(dir, '../../etc/passwd'));
  mods.remove(dir, 'rusak.jar');
  assert.equal(mods.listInstalled(dir).length, 1);
});

test('paket resource/shader: daftar, tambah, hapus, tolak jalur berbahaya', () => {
  const packs = require('../src/packs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rvp-'));
  const src = path.join(dir, 'a.zip'); fs.writeFileSync(src, 'zip');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'x');
  assert.equal(packs.add(dir, 'shaderpacks', [src, path.join(dir, 'b.txt')]), 1);
  assert.deepEqual(packs.list(dir, 'shaderpacks').map((x) => x.name), ['a.zip']);
  assert.throws(() => packs.remove(dir, 'shaderpacks', '../../x'));
  assert.throws(() => packs.list(dir, 'lain'));
  packs.remove(dir, 'shaderpacks', 'a.zip');
  assert.equal(packs.list(dir, 'shaderpacks').length, 0);
});

test('jeda/lanjut unduhan: aliran berhenti saat dijeda dan selesai setelah dilanjutkan', async () => {
  const { Gate, downloadFile } = require('../src/net');
  const net = installFakeNet();
  try {
    const big = Buffer.alloc(3 * 1024 * 1024, 7);
    // aliran berpotongan 64 KB seperti jaringan sungguhan (Response(Buffer) mengirim satu potongan besar)
    global.fetch = async () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < big.length; i += 65536) c.enqueue(new Uint8Array(big.subarray(i, i + 65536))); c.close(); } }));
    const dest = path.join(os.tmpdir(), 'rv-gate-' + Date.now(), 'big.bin');
    const gate = new Gate();
    let got = 0;
    gate.pause();
    const p = downloadFile('https://c/big.bin', dest, { sha1: sha1(big), gate, onBytes: (n) => { got += n; } });
    await new Promise((r) => setTimeout(r, 150));
    const atPause = got;
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(got, atPause, 'tidak boleh ada byte baru saat dijeda');
    assert.ok(atPause < big.length, 'harus berhenti sebelum selesai');
    gate.resume();
    await p;
    assert.equal(got, big.length);
    assert.equal(fs.statSync(dest).size, big.length);
  } finally { net.restore(); }
});

// ---------- Horizon (mesin Rust) ----------
const H = require('../src/horizon');
const { Game } = require('../src/game');

function edKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { priv: privateKey, pub: publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64') };
}
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

test('horizon: tanda tangan Ed25519 dan SHA256SUMS', () => {
  const k = edKeys();
  const sums = Buffer.from(`${'a'.repeat(64)}  horizon-windows-x64.zip\n${'b'.repeat(64)} *horizon-linux-x86_64.tar.gz\n`);
  const sign = (tag, buf) => crypto.sign(null, Buffer.concat([Buffer.from(`horizon release ${tag}\n`), buf]), k.priv).toString('base64');
  assert.equal(H.verifySignature(sums, sign('nightly', sums) + '\n', 'nightly', [k.pub]), true);
  assert.equal(H.verifySignature(sums, 'bogus\n' + sign('nightly', sums), 'nightly', [k.pub]), true, 'baris lain diabaikan');
  assert.equal(H.verifySignature(Buffer.concat([sums, Buffer.from('x')]), sign('nightly', sums), 'nightly', [k.pub]), false, 'isi diubah');
  assert.equal(H.verifySignature(sums, sign('nightly-2026', sums), 'nightly', [k.pub]), false, 'tag lain tidak boleh dipakai ulang');
  assert.equal(H.verifySignature(sums, sign('nightly', sums), 'nightly', [edKeys().pub]), false, 'kunci lain');
  assert.equal(H.verifySignature(sums, '', 'nightly', [k.pub]), false);
  const m = H.parseSums(sums.toString());
  assert.equal(m['horizon-windows-x64.zip'], 'a'.repeat(64));
  assert.equal(m['horizon-linux-x86_64.tar.gz'], 'b'.repeat(64));
  assert.equal(H.RELEASE_KEYS.length, 1);
  assert.equal(Buffer.from(H.RELEASE_KEYS[0], 'base64').length, 32);
});

test('horizon: akun offline ditolak, akun Microsoft menghasilkan JSON sesi', () => {
  assert.throws(() => H.sessionJson({ type: 'offline', name: 'Steve', uuid: 'x', token: '0' }), /akun Microsoft/);
  const j = JSON.parse(H.sessionJson({ type: 'msa', name: 'Alex', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', token: 'TOK' }));
  assert.deepEqual(j, { name: 'Alex', uuid: '069a79f444e94726a5befca90e38aaf5', access_token: 'TOK', user_type: 'msa' });
});

const FAKE_PREPARE = `#!/usr/bin/env node
const fs=require('fs'),path=require('path');const a=process.argv.slice(2);const get=(f)=>a[a.indexOf(f)+1];
if(a.includes('--launch-api')){console.log(JSON.stringify({launch_api:'0.1.1',horizon:'t',minecraft:'26.3',java_major:25,options:['--prepare','--server-jar','--minecraft-dir','--output','--complete','--progress','--java-home','--check','--launch-api'].map(n=>({name:n,value:null}))}));process.exit(0);}
const out=get('--output');
if(a.includes('--check')){process.exit(fs.existsSync(path.join(out,'ready'))?0:1);}
fs.writeFileSync(path.join(out,'argv.json'),JSON.stringify(a));
console.log(JSON.stringify({message:'mulai'}));console.log(JSON.stringify({fraction:0.5}));console.log(JSON.stringify({fraction:1}));
if(process.env.FAKE_FAIL){console.log(JSON.stringify({error:'rusak'}));process.exit(1);}
fs.writeFileSync(path.join(out,'ready'),'1');
`;
const FAKE_CLIENT = `#!/usr/bin/env node
const fs=require('fs'),path=require('path');const a=process.argv.slice(2);const get=(f)=>a[a.indexOf(f)+1];
if(a.includes('--launch-api')){console.log(JSON.stringify({launch_api:'0.1.1',minecraft:'26.3',options:['--resources','--game-dir','--home','--width','--height','--session-stdin','--launch-api'].map(n=>({name:n,value:null}))}));process.exit(0);}
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{fs.writeFileSync(path.join(get('--game-dir'),'seen.json'),JSON.stringify({argv:a,stdin:s}));console.log('Horizon: hello');process.exit(0);});
`;

function horizonFixture(net, keys, { tamper = false } = {}) {
  const z = new AdmZip();
  z.addFile('horizon-windows-x64/horizon-prepare', Buffer.from(FAKE_PREPARE));
  z.addFile('horizon-windows-x64/horizon-client', Buffer.from(FAKE_CLIENT));
  z.addFile('horizon-windows-x64/research-lock.json', Buffer.from('{}'));
  for (const e of z.getEntries()) if (!e.entryName.endsWith('.json')) e.attr = ((0o100755 << 16) >>> 0);
  const zip = z.toBuffer();
  const sums = Buffer.from(`${sha256(tamper ? Buffer.from('lain') : zip)}  horizon-windows-x64.zip\n`);
  const sig = crypto.sign(null, Buffer.concat([Buffer.from('horizon release nightly\n'), sums]), keys.priv).toString('base64');
  const base = 'https://github.com/horizon-rust/horizon/releases/download/nightly';
  net.put(`${base}/SHA256SUMS`, sums);
  net.put(`${base}/SHA256SUMS.sig`, sig);
  net.put(`${base}/horizon-windows-x64.zip`, zip);
  // Minecraft 26.3 palsu
  const client = net.put('https://c/c.jar', 'CJ');
  const server = net.put('https://c/s.jar', 'SJ');
  const idx = net.put('https://c/a34.json', { objects: {} });
  const vj = net.put('https://c/26.3.json', {
    id: '26.3', type: 'release', mainClass: 'x', javaVersion: { component: 'java-runtime-epsilon' }, libraries: [],
    assetIndex: { id: '34', url: 'https://c/a34.json', sha1: sha1(idx), size: idx.length },
    downloads: { client: { url: 'https://c/c.jar', sha1: sha1(client), size: client.length }, server: { url: 'https://c/s.jar', sha1: sha1(server), size: server.length } }
  });
  net.put('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', { versions: [{ id: '26.3', type: 'release', url: 'https://c/26.3.json', sha1: sha1(vj) }] });
  const java = net.put('https://c/j.exe', 'J'); const javaw = net.put('https://c/jw.exe', 'JW');
  const man = net.put('https://c/m.json', { files: { bin: { type: 'directory' },
    'bin/java.exe': { type: 'file', downloads: { raw: { url: 'https://c/j.exe', sha1: sha1(java), size: java.length } } },
    'bin/javaw.exe': { type: 'file', downloads: { raw: { url: 'https://c/jw.exe', sha1: sha1(javaw), size: javaw.length } } } } });
  const ent = { 'java-runtime-epsilon': [{ manifest: { url: 'https://c/m.json', sha1: sha1(man), size: man.length } }] };
  net.put('https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json', { 'windows-x64': ent, 'windows-arm64': ent, 'windows-x86': ent });
  return { server, zip };
}

test('horizon: satu klik mengunduh semuanya, menyiapkan data, lalu menjalankan dengan sesi lewat stdin', async () => {
  const net = installFakeNet();
  try {
    const keys = edKeys();
    horizonFixture(net, keys);
    const ctx = mkCtx();
    ctx.horizonKeys = [keys.pub];
    const instances = new Instances(ctx);
    const inst = instances.create({ name: 'Rust', mc: '1.21.1', loader: 'horizon', loaderVersion: 'nightly' });
    const accounts = { authFor: async () => ({ type: 'msa', name: 'Alex', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', token: 'RAHASIA-TOKEN' }) };
    const game = new Game(ctx, instances, accounts);
    const events = [];
    const exit = await new Promise((resolve, reject) => {
      game.play(inst.id, { onProgress: (e) => events.push(e), onExit: resolve }).catch(reject);
    });
    assert.equal(exit.code, 0);
    // versi disesuaikan otomatis dengan pin build Horizon
    assert.equal(instances.get(inst.id).mc, '26.3');
    // semuanya diunduh: client, server jar, Java, aset
    assert.ok(fs.existsSync(path.join(ctx.dirs.versions, '26.3', '26.3.jar')));
    assert.ok(fs.existsSync(path.join(ctx.dirs.cache, 'horizon', 'server-26.3.jar')));
    assert.ok(fs.existsSync(path.join(ctx.dirs.runtime, 'java-runtime-epsilon', 'bin', 'java.exe')));
    // horizon-prepare dipanggil dengan argumen yang benar
    const hb = JSON.parse(fs.readFileSync(path.join(ctx.dirs.root, 'horizon', 'build.json'), 'utf8'));
    const prepared = path.join(ctx.dirs.root, 'horizon', 'prepared', hb.id);
    const pargv = JSON.parse(fs.readFileSync(path.join(prepared, 'argv.json'), 'utf8'));
    const pv = (f) => pargv[pargv.indexOf(f) + 1];
    assert.ok(pargv.includes('--prepare') && pargv.includes('--complete'));
    assert.equal(pv('--server-jar'), path.join(ctx.dirs.cache, 'horizon', 'server-26.3.jar'));
    assert.equal(pv('--minecraft-dir'), ctx.dirs.mc);
    assert.equal(pv('--java-home'), path.join(ctx.dirs.runtime, 'java-runtime-epsilon'));
    assert.equal(pv('--output'), prepared);
    assert.equal(pv('--progress'), 'json');
    // progres persiapan naik dan tidak bisa dijeda
    const pp = events.filter((e) => e.stage === 'Menyiapkan data game Rust').map((e) => e.percent);
    assert.deepEqual(pp, [50, 100]);
    assert.ok(events.some((e) => e.noPause));
    // klien dijalankan: token hanya lewat stdin, tidak di argumen
    const seen = JSON.parse(fs.readFileSync(path.join(ctx.dirs.instances, inst.id, 'game', 'seen.json'), 'utf8'));
    assert.ok(!JSON.stringify(seen.argv).includes('RAHASIA-TOKEN'));
    assert.deepEqual(JSON.parse(seen.stdin), { name: 'Alex', uuid: '069a79f444e94726a5befca90e38aaf5', access_token: 'RAHASIA-TOKEN', user_type: 'msa' });
    assert.equal(seen.argv[seen.argv.indexOf('--resources') + 1], prepared);
    assert.ok(seen.argv.includes('--session-stdin'));
    assert.ok(game.logs.some((l) => l.includes('hello')));

    // main lagi: tanpa mengunduh ulang build dan tanpa menyiapkan ulang data
    const before = fs.statSync(path.join(prepared, 'argv.json')).mtimeMs;
    let urls = [];
    const f0 = global.fetch; global.fetch = (u, ...r) => { urls.push(String(u)); return f0(u, ...r); };
    const exit2 = await new Promise((resolve, reject) => { game.play(inst.id, { onExit: resolve }).catch(reject); });
    global.fetch = f0;
    assert.equal(exit2.code, 0);
    assert.ok(!urls.some((u) => u.includes('horizon-rust')), 'build Horizon tidak diunduh ulang: ' + urls.filter((u) => u.includes('horizon')));
    assert.equal(fs.statSync(path.join(prepared, 'argv.json')).mtimeMs, before);
  } finally { net.restore(); }
});

test('horizon: akun offline gagal cepat sebelum mengunduh apa pun', async () => {
  const net = installFakeNet();
  try {
    const keys = edKeys(); horizonFixture(net, keys);
    const ctx = mkCtx(); ctx.horizonKeys = [keys.pub];
    const instances = new Instances(ctx);
    const inst = instances.create({ name: 'R', mc: '26.3', loader: 'horizon', loaderVersion: 'nightly' });
    const game = new Game(ctx, instances, { authFor: async () => ({ type: 'offline', name: 'Steve', uuid: 'u', token: '0' }) });
    let fetched = 0; const f0 = global.fetch; global.fetch = (...a) => { fetched++; return f0(...a); };
    await assert.rejects(game.play(inst.id, {}), /akun Microsoft/);
    global.fetch = f0;
    assert.equal(fetched, 0);
    assert.equal(game.busy, false);
  } finally { net.restore(); }
});

test('horizon: build dengan hash salah atau tanda tangan palsu ditolak dan tidak dipasang', async () => {
  for (const mode of ['hash', 'sig']) {
    const net = installFakeNet();
    try {
      const keys = edKeys();
      horizonFixture(net, keys, { tamper: mode === 'hash' });
      const ctx = mkCtx();
      ctx.horizonKeys = mode === 'sig' ? [edKeys().pub] : [keys.pub];
      await assert.rejects(H.ensureBuild(ctx, { report() {}, keys: ctx.horizonKeys }), mode === 'hash' ? /SHA-256/ : /Tanda tangan/);
      assert.ok(!fs.existsSync(path.join(ctx.dirs.root, 'horizon', 'build.json')));
      assert.ok(!fs.existsSync(path.join(ctx.dirs.root, 'horizon', 'builds')) || fs.readdirSync(path.join(ctx.dirs.root, 'horizon', 'builds')).length === 0);
    } finally { net.restore(); }
  }
});

test('horizon: zip berbahaya (zip-slip) ditolak; persiapan gagal melaporkan pesan error build', async () => {
  const bad = new AdmZip(); bad.addFile('xx/evil.txt', Buffer.from('x'));
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'rvz-'));
  const zp = path.join(dest, 'z.zip');
  fs.writeFileSync(zp, Buffer.from(bad.toBuffer().toString('latin1').replaceAll('xx/evil.txt', '../evil.txt'), 'latin1'));
  assert.throws(() => H.extractZip(zp, path.join(dest, 'out')), /tidak aman/);
  assert.ok(!fs.existsSync(path.join(dest, 'evil.txt')));

  const net = installFakeNet();
  try {
    const keys = edKeys(); horizonFixture(net, keys);
    const ctx = mkCtx(); ctx.horizonKeys = [keys.pub];
    const instances = new Instances(ctx);
    const inst = instances.create({ name: 'R', mc: '26.3', loader: 'horizon', loaderVersion: 'nightly' });
    process.env.FAKE_FAIL = '1';
    try { await assert.rejects(prepare(ctx, inst, {}), /Persiapan Horizon gagal: rusak/); } finally { delete process.env.FAKE_FAIL; }
  } finally { net.restore(); }
});

// ---------- Katalog Horizon ----------
const R = require('../src/registry');

function mkIndex(net, files) {
  const mk = (name, content) => { const b = net.put('https://dl/' + name, content); return { name, url: 'https://dl/' + name, size: b.length, sha256: sha256(b) }; };
  const f = Object.fromEntries(Object.entries(files).map(([n, c]) => [n, mk(n, c)]));
  const v = (game, file, ver = '1.0') => ({ version: ver, game, file });
  return {
    schema: 1,
    projects: [
      { id: 'golden', kind: 'shader', name: 'Golden Hour', summary: 'warm', downloads: 50, versions: [v('26.4.1', f['golden.hshader'])] },
      { id: 'oldshade', kind: 'shader', name: 'Old Shade', summary: 'lama', downloads: 999, versions: [v('26.3', f['golden.hshader'])] },
      { id: 'irisish', kind: 'shaderpack', name: 'Iris Style', summary: 'zip', downloads: 10, versions: [v('26.4.1', f['iris.zip'])] },
      { id: 'texpack', kind: 'resourcepack', name: 'Tex', summary: 'tekstur', downloads: 5, versions: [v('26.4.1', f['tex.zip'])] },
      { id: 'amod', kind: 'native-mod', name: 'Mod', summary: 'x', versions: [v('26.4.1', f['golden.hshader'])] },
      { id: 'evil', kind: 'shader', name: 'Evil', summary: 'x', versions: [v('26.4.1', { ...f['golden.hshader'], name: '../evil.hshader' })] },
      { id: 'plain', kind: 'shader', name: 'Plain Http', summary: 'x', versions: [v('26.4.1', { ...f['golden.hshader'], url: 'http://dl/golden.hshader' })] },
      { id: 'nohash', kind: 'shader', name: 'No Hash', summary: 'x', versions: [v('26.4.1', { ...f['golden.hshader'], sha256: '' })] },
      { id: 'badhash', kind: 'shader', name: 'Bad Hash', summary: 'x', versions: [v('26.4.1', { ...f['golden.hshader'], sha256: 'a'.repeat(64) })] },
      { id: 'gone', kind: 'shader', name: 'Gone', summary: 'x', versions: [v('26.4.1', f['golden.hshader'])] }
    ],
    revoked: [{ id: 'gone', reason: 'bahaya' }]
  };
}

test('katalog Horizon: pencarian menyaring jenis, versi game, dan yang dicabut', async () => {
  const net = installFakeNet();
  try {
    const idx = mkIndex(net, { 'golden.hshader': 'GOLD', 'iris.zip': 'IRIS', 'tex.zip': 'TEX' });
    const sh = R.search(idx, 'shaderpacks', { mc: '26.4.1' });
    const ids = sh.map((x) => x.id);
    assert.ok(ids.includes('golden') && ids.includes('irisish'));
    assert.ok(!ids.includes('amod') && !ids.includes('texpack') && !ids.includes('gone'));
    assert.equal(ids.indexOf('oldshade') > ids.indexOf('golden'), true, 'yang cocok versi diurutkan lebih dulu walau unduhan lebih sedikit');
    assert.equal(sh.find((x) => x.id === 'oldshade').compatible, false);
    assert.deepEqual(R.search(idx, 'resourcepacks', { mc: '26.4.1' }).map((x) => x.id), ['texpack']);
    assert.deepEqual(R.search(idx, 'shaderpacks', { mc: '26.4.1', query: 'iris' }).map((x) => x.id), ['irisish']);
  } finally { net.restore(); }
});

test('katalog Horizon: pemasangan memeriksa SHA-256, https, nama berkas, dan versi', async () => {
  const net = installFakeNet();
  try {
    const idx = mkIndex(net, { 'golden.hshader': 'GOLD', 'iris.zip': 'IRIS', 'tex.zip': 'TEX' });
    const ctx = mkCtx();
    const gameDir = path.join(ctx.dirs.root, 'g');
    const ins = (projectId, kind = 'shaderpacks', extra = {}) => R.install(ctx, { gameDir, kind, projectId, mc: '26.4.1', idx, ...extra });
    const r = await ins('golden');
    assert.equal(r.name, 'golden.hshader');
    assert.equal(fs.readFileSync(path.join(gameDir, 'shaderpacks', 'golden.hshader'), 'utf8'), 'GOLD');
    await ins('texpack', 'resourcepacks');
    assert.ok(fs.existsSync(path.join(gameDir, 'resourcepacks', 'tex.zip')));
    await assert.rejects(ins('badhash'), /SHA-256 tidak cocok/);
    assert.ok(!fs.existsSync(path.join(gameDir, 'shaderpacks', 'badhash')));
    await assert.rejects(ins('nohash'), /tidak memberi SHA-256/);
    await assert.rejects(ins('plain'), /https/);
    await assert.rejects(ins('evil'), /Nama berkas/);
    assert.ok(!fs.existsSync(path.join(gameDir, 'evil.hshader')) && !fs.existsSync(path.join(ctx.dirs.root, 'evil.hshader')));
    await assert.rejects(ins('gone'), /dicabut/);
    await assert.rejects(ins('oldshade'), /Hanya tersedia untuk Minecraft 26.3/);
    await assert.rejects(ins('texpack'), /tidak ditemukan/, 'jenis salah untuk folder ini');
    await assert.rejects(ins('amod'), /tidak ditemukan/);
  } finally { net.restore(); }
});

test('katalog Horizon: indeks diambil, disimpan, dan dipakai saat offline; skema asing ditolak', async () => {
  const net = installFakeNet();
  try {
    const ctx = mkCtx();
    net.put(R.INDEX_URL, JSON.stringify({ schema: 1, projects: [{ id: 'a', kind: 'shader', name: 'A', versions: [] }] }));
    const idx = await R.loadIndex(ctx);
    assert.equal(idx.projects.length, 1);
    net.files.delete(R.INDEX_URL);
    assert.equal((await R.loadIndex(ctx)).projects.length, 1, 'pakai cache');
    const ctx2 = mkCtx();
    net.put(R.INDEX_URL, JSON.stringify({ schema: 2, projects: [] }));
    await assert.rejects(R.loadIndex(ctx2), /Skema katalog|Tidak bisa/);
  } finally { net.restore(); }
});

/* ---------- modpack .mrpack ---------- */
const MP = require('../src/modpacks');
function mkMrpack(dir, { files = [], deps = { minecraft: '1.20.1', 'fabric-loader': '0.15.11' }, extra = [], name = 'Pack Uji' } = {}) {
  const z = new AdmZip();
  z.addFile('modrinth.index.json', Buffer.from(JSON.stringify({ formatVersion: 1, game: 'minecraft', versionId: '1.0', name, dependencies: deps, files })));
  z.addFile('overrides/config/a.toml', Buffer.from('x=1'));
  z.addFile('client-overrides/options.txt', Buffer.from('client'));
  z.addFile('server-overrides/skip.txt', Buffer.from('no'));
  for (const [n, b] of extra) z.addFile(n, Buffer.from(b));
  const f = path.join(dir, 'p.mrpack');
  z.writeZip(f);
  return f;
}

test('modpack: satu alur membuat instance, loader, mod terverifikasi, dan overrides', async () => {
  const ctx = mkCtx(); const I = new Instances(ctx);
  const net = installFakeNet();
  try {
    const jar = net.put('https://cdn.modrinth.com/data/x/mod.jar', 'JARDATA');
    const file = mkMrpack(ctx.dirs.root, { files: [{ path: 'mods/mod.jar', hashes: { sha1: sha1(jar), sha512: crypto.createHash('sha512').update(jar).digest('hex') }, downloads: ['https://cdn.modrinth.com/data/x/mod.jar'], fileSize: jar.length, env: { client: 'required' } },
      { path: 'mods/serveronly.jar', hashes: { sha1: sha1(jar) }, downloads: ['https://cdn.modrinth.com/data/x/mod.jar'], env: { client: 'unsupported' } }] });
    const steps = [];
    const r = await MP.importPack(ctx, I, file, { onProgress: (p) => steps.push(p.stage) });
    assert.equal(r.inst.mc, '1.20.1'); assert.equal(r.inst.loader, 'fabric'); assert.equal(r.inst.loaderVersion, '0.15.11');
    assert.equal(r.inst.name, 'Pack Uji');
    const g = I.gameDir(r.inst.id);
    assert.equal(fs.readFileSync(path.join(g, 'mods/mod.jar'), 'utf8'), 'JARDATA');
    assert.ok(!fs.existsSync(path.join(g, 'mods/serveronly.jar')));
    assert.equal(fs.readFileSync(path.join(g, 'config/a.toml'), 'utf8'), 'x=1');
    assert.equal(fs.readFileSync(path.join(g, 'options.txt'), 'utf8'), 'client');
    assert.ok(!fs.existsSync(path.join(g, 'skip.txt')));
    assert.ok(steps.some((s) => /Mengunduh mod 1\/1/.test(s)));
  } finally { net.restore(); }
});

test('modpack: Forge memakai versi mc-forge, dan modpack Quilt/CurseForge ditolak jelas', () => {
  const ctx = mkCtx();
  const f = mkMrpack(ctx.dirs.root, { deps: { minecraft: '1.20.1', forge: '47.2.0' } });
  const p = MP.readMrpack(f);
  assert.equal(p.loader, 'forge'); assert.equal(p.loaderVersion, '1.20.1-47.2.0');
  assert.throws(() => MP.readMrpack(mkMrpack(ctx.dirs.root, { deps: { minecraft: '1.20.1', 'quilt-loader': '0.2' } })), /Quilt/);
  const cf = new AdmZip(); cf.addFile('manifest.json', Buffer.from('{}')); const cff = path.join(ctx.dirs.root, 'cf.zip'); cf.writeZip(cff);
  assert.throws(() => MP.readMrpack(cff), /CurseForge/);
});

test('modpack: hash salah, host asing, jalur berbahaya ditolak dan instance dibuang', async () => {
  const ctx = mkCtx(); const I = new Instances(ctx);
  const net = installFakeNet();
  try {
    const jar = net.put('https://cdn.modrinth.com/data/x/mod.jar', 'JARDATA');
    const bad = mkMrpack(ctx.dirs.root, { files: [{ path: 'mods/mod.jar', hashes: { sha1: 'a'.repeat(40) }, downloads: ['https://cdn.modrinth.com/data/x/mod.jar'], fileSize: 7 }] });
    await assert.rejects(MP.importPack(ctx, I, bad), /Checksum/);
    assert.equal(I.all().length, 0, 'instance setengah jadi harus dibuang');
    const evil = mkMrpack(ctx.dirs.root, { files: [{ path: 'mods/m.jar', hashes: { sha1: sha1(jar) }, downloads: ['https://evil.example.com/m.jar'] }] });
    assert.throws(() => MP.readMrpack(evil), /tidak diizinkan/);
    const trav = mkMrpack(ctx.dirs.root, { files: [{ path: '../../evil.dll', hashes: { sha1: sha1(jar) }, downloads: ['https://cdn.modrinth.com/data/x/mod.jar'] }] });
    await assert.rejects(MP.importPack(ctx, I, trav), /tidak aman|Jalur/);
    const http = mkMrpack(ctx.dirs.root, { files: [{ path: 'mods/m.jar', hashes: { sha1: sha1(jar) }, downloads: ['http://cdn.modrinth.com/data/x/mod.jar'] }] });
    assert.throws(() => MP.readMrpack(http), /tidak diizinkan/);
    assert.equal(I.all().length, 0);
  } finally { net.restore(); }
});

test('modpack: zip-slip pada overrides ditolak', async () => {
  const ctx = mkCtx(); const I = new Instances(ctx);
  const z = new AdmZip();
  z.addFile('modrinth.index.json', Buffer.from(JSON.stringify({ formatVersion: 1, game: 'minecraft', name: 'x', dependencies: { minecraft: '1.21' }, files: [] })));
  z.addFile('overrides/xx/evil.txt', Buffer.from('e'));
  let buf = z.toBuffer();
  const i = buf.indexOf(Buffer.from('overrides/xx/evil.txt'));
  buf = Buffer.concat([buf]); let off = 0;
  while ((off = buf.indexOf(Buffer.from('overrides/xx/evil.txt'), off)) >= 0) { buf.write('overrides/../evil.txt', off); off += 10; }
  void i;
  const f = path.join(ctx.dirs.root, 'slip.mrpack'); fs.writeFileSync(f, buf);
  await assert.rejects(MP.importPack(ctx, I, f), /tidak aman|Jalur/);
  assert.equal(I.all().length, 0);
});

test('modpack online: versi dan unduhan hanya dari cdn.modrinth.com dengan SHA-1', async () => {
  const ctx = mkCtx();
  const net = installFakeNet();
  try {
    const pack = net.put('https://cdn.modrinth.com/data/p/v.mrpack', 'PACKBYTES');
    net.put('https://api.modrinth.com/v2/version/v1', { files: [{ primary: true, filename: 'a.mrpack', url: 'https://cdn.modrinth.com/data/p/v.mrpack', hashes: { sha1: sha1(pack) } }] });
    const f = await MP.downloadVersion(ctx, 'v1');
    assert.equal(fs.readFileSync(f, 'utf8'), 'PACKBYTES');
    net.put('https://api.modrinth.com/v2/version/v2', { files: [{ primary: true, filename: 'a.mrpack', url: 'https://github.com/x/a.mrpack', hashes: { sha1: sha1(pack) } }] });
    await assert.rejects(MP.downloadVersion(ctx, 'v2'), /tidak diizinkan/);
    net.put('https://api.modrinth.com/v2/version/v3', { files: [{ primary: true, filename: 'a.jar', url: 'https://cdn.modrinth.com/data/p/v.mrpack', hashes: { sha1: sha1(pack) } }] });
    await assert.rejects(MP.downloadVersion(ctx, 'v3'), /\.mrpack/);
  } finally { net.restore(); }
});

test('login Microsoft: pesan jelas untuk App ID kosong/salah, ditolak Microsoft, dan ditolak Mojang', async () => {
  const ctx = mkCtx();
  const A = new Accounts(ctx, { enc: (s) => s, dec: (s) => s });
  await assert.rejects(A.loginMicrosoft({ clientId: '', onCode() {} }), /belum disiapkan/);
  await assert.rejects(A.loginMicrosoft({ clientId: 'bukan-uuid', onCode() {} }), /tidak valid/);
  const real = global.fetch;
  try {
    global.fetch = async () => new Response(JSON.stringify({ error: 'unauthorized_client', error_description: 'AADSTS70002' }), { status: 400 });
    await assert.rejects(A.loginMicrosoft({ clientId: '12345678-1234-1234-1234-123456789abc', onCode() {} }), /Allow public client flows/);
    global.fetch = async (u) => {
      u = String(u);
      if (u.includes('user.auth.xboxlive')) return new Response(JSON.stringify({ Token: 't' }), { status: 200 });
      if (u.includes('xsts')) return new Response(JSON.stringify({ Token: 'x', DisplayClaims: { xui: [{ uhs: 'u' }] } }), { status: 200 });
      return new Response('{}', { status: 403 });
    };
    await assert.rejects(A.minecraftFromMs('tok'), /AppRegistration/);
  } finally { global.fetch = real; }
});
