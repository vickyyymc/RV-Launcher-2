'use strict';
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { allowed, safeJoin } = require('./util');

const LAUNCHER_VERSION = '1.0.0';

function substitute(str, vars) {
  return String(str).replace(/\$\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ''));
}

function expandArgs(list, vars, features) {
  const out = [];
  for (const a of list || []) {
    if (typeof a === 'string') { out.push(substitute(a, vars)); continue; }
    if (!allowed(a.rules, features)) continue;
    const v = Array.isArray(a.value) ? a.value : [a.value];
    for (const x of v) out.push(substitute(x, vars));
  }
  return out;
}

function splitArgs(s) {
  return (String(s || '').match(/"[^"]*"|\S+/g) || []).map((x) => x.replace(/^"|"$/g, ''));
}

function extractNatives(natives, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const n of natives) {
    if (!fs.existsSync(n.file)) continue;
    const zip = new AdmZip(n.file);
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      if (n.exclude.some((x) => e.entryName.startsWith(x))) continue;
      const dest = safeJoin(dir, e.entryName);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, e.getData());
    }
  }
}

/** Susun perintah peluncuran. Tidak menjalankan apa pun. */
function buildLaunch({ ver, inst, auth, prep, settings, ramMB, root }) {
  const nativesDir = path.join(path.dirname(prep.gameDir), 'natives');
  const sep = ';';
  const classpath = [...prep.classpath, prep.jarPath].join(sep);
  const width = Number(settings.resWidth) || 0;
  const height = Number(settings.resHeight) || 0;
  const features = { has_custom_resolution: width > 0 && height > 0, is_demo_user: false };
  const vars = {
    auth_player_name: auth.name,
    version_name: prep.versionId,
    game_directory: prep.gameDir,
    assets_root: root.assets,
    game_assets: prep.assetsRoot,
    assets_index_name: prep.assetIndexName || '',
    auth_uuid: auth.uuid,
    auth_access_token: auth.token || '0',
    auth_session: auth.token || '0',
    auth_xuid: '0',
    clientid: '',
    user_type: auth.type === 'msa' ? 'msa' : 'legacy',
    version_type: ver.type || 'release',
    user_properties: '{}',
    natives_directory: nativesDir,
    launcher_name: 'RVLauncher',
    launcher_version: LAUNCHER_VERSION,
    classpath,
    classpath_separator: sep,
    library_directory: root.libraries,
    resolution_width: width,
    resolution_height: height
  };

  let jvm;
  let game;
  if (ver.arguments) {
    jvm = expandArgs(ver.arguments.jvm, vars, features);
    game = expandArgs(ver.arguments.game, vars, features);
  } else {
    jvm = expandArgs(['-Djava.library.path=${natives_directory}', '-Dminecraft.launcher.brand=${launcher_name}',
      '-Dminecraft.launcher.version=${launcher_version}', '-cp', '${classpath}'], vars, features);
    game = splitArgs(ver.minecraftArguments).map((x) => substitute(x, vars));
    if (features.has_custom_resolution) game.push('--width', String(width), '--height', String(height));
  }
  if (!jvm.includes('-cp') && !jvm.includes('-classpath')) jvm.push('-cp', classpath);

  const pre = [
    `-Xmx${ramMB}M`, '-Xms256M',
    '-XX:+UseG1GC', '-XX:MaxGCPauseMillis=100',
    '-Dlog4j2.formatMsgNoLookups=true',
    '-Dfile.encoding=UTF-8',
    ...splitArgs(settings.jvmArgs)
  ];
  if (prep.logConfig && ver.logging?.client?.argument) {
    pre.push(substitute(ver.logging.client.argument, { path: prep.logConfig }));
  }
  const args = [...pre, ...jvm, ver.mainClass, ...game];
  return { command: prep.javaPath, args, cwd: prep.gameDir, nativesDir };
}

module.exports = { buildLaunch, extractNatives, expandArgs, splitArgs, substitute, LAUNCHER_VERSION };
