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
