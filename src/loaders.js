'use strict';
const path = require('node:path');
const { getJSON, downloadFile } = require('./net');
const { writeJSON } = require('./util');
const { versionPaths } = require('./versions');

const FABRIC = 'https://meta.fabricmc.net/v2/versions/loader';
const FORGE_META = 'https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json';
const NEO_VERSIONS = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';

function cmpVer(a, b) {
  const pa = String(a).split(/[.\-+]/);
  const pb = String(b).split(/[.\-+]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? '0';
    const y = pb[i] ?? '0';
    const nx = Number(x);
    const ny = Number(y);
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) { if (nx !== ny) return nx - ny; } else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

function neoPrefix(mc) {
  const [, minor, patch] = mc.split('.');
  return `${minor}.${patch || 0}.`;
}

/** Daftar versi loader untuk satu versi Minecraft: [{id, label}] terbaru dulu. */
async function listLoaderVersions(loader, mc) {
  if (loader === 'horizon') return [{ id: 'nightly', label: 'Nightly (terbaru)' }];
  if (loader === 'fabric') {
    const arr = await getJSON(`${FABRIC}/${encodeURIComponent(mc)}`);
    return arr.map((x) => ({ id: x.loader.version, label: x.loader.version + (x.loader.stable ? '' : ' (beta)') }));
  }
  if (loader === 'forge') {
    const meta = await getJSON(FORGE_META);
    const list = (meta[mc] || []).slice().reverse();
    return list.map((v) => ({ id: v, label: v.replace(mc + '-', '') }));
  }
  if (loader === 'neoforge') {
    const meta = await getJSON(NEO_VERSIONS);
    const pre = neoPrefix(mc);
    const list = (meta.versions || []).filter((v) => v.startsWith(pre)).sort(cmpVer).reverse();
    return list.map((v) => ({ id: v, label: v }));
  }
  return [];
}

async function installFabric(ctx, mc, loaderVersion, signal) {
  const prof = await getJSON(`${FABRIC}/${encodeURIComponent(mc)}/${encodeURIComponent(loaderVersion)}/profile/json`, { signal });
  const p = versionPaths(ctx, prof.id);
  writeJSON(p.json, prof);
  return prof.id;
}

function installerUrl(loader, loaderVersion) {
  if (loader === 'forge') {
    return `https://maven.minecraftforge.net/net/minecraftforge/forge/${loaderVersion}/forge-${loaderVersion}-installer.jar`;
  }
  return `https://maven.neoforged.net/releases/net/neoforged/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`;
}

async function fetchInstaller(ctx, loader, loaderVersion, signal) {
  const dest = path.join(ctx.dirs.cache, `${loader}-${loaderVersion}-installer.jar`);
  await downloadFile(installerUrl(loader, loaderVersion), dest, { signal });
  return dest;
}

module.exports = { listLoaderVersions, installFabric, fetchInstaller, installerUrl, neoPrefix, cmpVer };
