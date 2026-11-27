/**
 * Nix Portable Project Relinker & Collect-Files Utility
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MEDIA_EXTS = new Set([
  '.mp4', '.mov', '.mkv', '.webm', '.avi', '.mxf', '.png', '.jpg', '.jpeg',
  '.webp', '.gif', '.exr', '.tif', '.tiff', '.tga', '.dpx', '.psd', '.svg',
  '.pdf', '.wav', '.aif', '.aiff', '.mp3', '.flac', '.aac', '.opus',
  '.glb', '.gltf', '.obj', '.fbx', '.stl', '.cube', '.3dl'
]);

function isLikelyMediaPath(str) {
  if (typeof str !== 'string' || str.length < 4 || str.length > 1024) return false;
  return MEDIA_EXTS.has(path.extname(str).toLowerCase());
}

function buildFileIndex(dirs) {
  const index = new Map();
  const walk = (dir, depth = 0) => {
    if (depth > 5 || !fs.existsSync(dir)) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full, depth + 1);
      else if (MEDIA_EXTS.has(path.extname(ent.name).toLowerCase())) {
        const key = ent.name.toLowerCase();
        if (!index.has(key)) index.set(key, full);
      }
    }
  };
  for (const d of dirs) walk(d, 0);
  return index;
}

function walkJsonStrings(node, visitor) {
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      if (typeof node[i] === 'string') node[i] = visitor(node[i]);
      else walkJsonStrings(node[i], visitor);
    }
  } else if (node && typeof node === 'object') {
    for (const k of Object.keys(node)) {
      if (typeof node[k] === 'string') node[k] = visitor(node[k]);
      else walkJsonStrings(node[k], visitor);
    }
  }
}

function relinkProject(projectPath, extraSearchDirs = []) {
  const projectDir = path.dirname(path.resolve(projectPath));
  const data = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  const index = buildFileIndex([projectDir, ...extraSearchDirs]);
  const report = { checked: 0, ok: 0, relinked: [], missing: [] };

  walkJsonStrings(data, (val) => {
    if (!isLikelyMediaPath(val)) return val;
    report.checked += 1;
    if (fs.existsSync(val)) { report.ok += 1; return val; }
    const base = path.basename(val.replace(/\\/g, '/')).toLowerCase();
    const match = index.get(base);
    if (match) { report.relinked.push({ from: val, to: match }); return match; }
    report.missing.push(val);
    return val;
  });

  if (report.relinked.length > 0) {
    fs.copyFileSync(projectPath, `${projectPath}.bak`);
    fs.writeFileSync(projectPath, JSON.stringify(data, null, 2), 'utf8');
  }
  return report;
}

function collectProject(projectPath, targetDir) {
  const data = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  const assetsDir = path.join(targetDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  const copied = [];
  walkJsonStrings(data, (val) => {
    if (!isLikelyMediaPath(val) || !fs.existsSync(val)) return val;
    const dest = path.join(assetsDir, path.basename(val));
    if (!fs.existsSync(dest)) fs.copyFileSync(val, dest);
    copied.push({ from: val, to: dest });
    return dest;
  });
  const outProj = path.join(targetDir, path.basename(projectPath));
  fs.writeFileSync(outProj, JSON.stringify(data, null, 2), 'utf8');
  return { projectPath: outProj, assetsDir, copiedCount: copied.length };
}

module.exports = { relinkProject, collectProject };
