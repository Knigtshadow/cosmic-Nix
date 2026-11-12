'use strict';
// Locates the CUDA toolkit and (on Windows) a configured MSVC environment.
// Shared by detect-cuda.js (used by binding.gyp at configure time) and
// build-cuda.js (the nvcc driver that runs as a gyp build action).

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const isWin = process.platform === 'win32';
const nvccName = isWin ? 'nvcc.exe' : 'nvcc';

function parseVersion(name) {
  return (name.match(/\d+/g) || []).map(Number);
}

function compareVersionsDesc(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pb[i] || 0) - (pa[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

function hasNvcc(root) {
  return !!root && fs.existsSync(path.join(root, 'bin', nvccName));
}

function listVersionedDirs(base, prefix) {
  try {
    return fs
      .readdirSync(base)
      .filter((n) => n.startsWith(prefix))
      .sort(compareVersionsDesc)
      .map((n) => path.join(base, n));
  } catch (_) {
    return [];
  }
}

function which(exe) {
  const probe = spawnSync(isWin ? 'where' : 'which', [exe], { encoding: 'utf8' });
  if (probe.status !== 0 || !probe.stdout) return null;
  const first = probe.stdout.split(/\r?\n/).find((l) => l.trim());
  return first ? first.trim() : null;
}

/** Returns the CUDA toolkit root directory, or null when nvcc cannot be found. */
function findCudaRoot() {
  const candidates = [process.env.CUDA_PATH, process.env.CUDA_HOME, process.env.CUDA_ROOT];
  if (isWin) {
    const base = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'NVIDIA GPU Computing Toolkit', 'CUDA');
    candidates.push(...listVersionedDirs(base, 'v'));
  } else {
    candidates.push('/usr/local/cuda', ...listVersionedDirs('/usr/local', 'cuda-'));
  }
  for (const c of candidates) if (hasNvcc(c)) return c;

  const onPath = which('nvcc');
  if (onPath) {
    const root = path.dirname(path.dirname(onPath));
    if (hasNvcc(root)) return root;
  }
  return null;
}

/** Returns the path of vcvars64.bat for the newest Visual Studio with C++ tools, or null. */
function findVcvars() {
  if (!isWin) return null;
  const vswhere = path.join(
    process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    'Microsoft Visual Studio',
    'Installer',
    'vswhere.exe'
  );
  if (!fs.existsSync(vswhere)) return null;
  const probe = spawnSync(
    vswhere,
    ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'],
    { encoding: 'utf8' }
  );
  const install = probe.status === 0 ? probe.stdout.trim().split(/\r?\n/)[0] : '';
  if (!install) return null;
  const vcvars = path.join(install, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
  return fs.existsSync(vcvars) ? vcvars : null;
}

/**
 * Environment in which nvcc can find its host compiler. On Windows this
 * imports the vcvars64.bat environment unless cl.exe is already on PATH.
 * Returns null when no host compiler can be located.
 */
function getBuildEnv() {
  if (!isWin) return which('g++') || which('c++') ? process.env : null;
  if (which('cl.exe')) return process.env;

  const vcvars = findVcvars();
  if (!vcvars) return null;
  const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `""${vcvars}" >nul && set"`], {
    encoding: 'utf8',
    windowsVerbatimArguments: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) return null;
  const env = { ...process.env };
  for (const line of result.stdout.split(/\r?\n/)) {
    const eq = line.indexOf('=');
    if (eq > 0) env[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return env;
}

/** Returns the nvcc release as [major, minor]. */
function nvccVersion(nvcc, env) {
  const out = spawnSync(nvcc, ['--version'], { encoding: 'utf8', env });
  const m = /release (\d+)\.(\d+)/.exec(out.stdout || '');
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
}

module.exports = { isWin, nvccName, findCudaRoot, getBuildEnv, nvccVersion };
