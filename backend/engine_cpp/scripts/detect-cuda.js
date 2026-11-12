'use strict';
// Called by binding.gyp at configure time.
//   node scripts/detect-cuda.js          -> prints 1 when CUDA can be built, else 0
//   node scripts/detect-cuda.js --root   -> prints the CUDA toolkit root (forward slashes)
// Set COSMIC_DISABLE_CUDA=1 to force a CPU-only build.

const { findCudaRoot, getBuildEnv, nvccName } = require('./cuda-env');
const path = require('path');

const root = process.env.COSMIC_DISABLE_CUDA === '1' ? null : findCudaRoot();
const wantsRoot = process.argv.includes('--root');

if (wantsRoot) {
  process.stdout.write(root ? root.replace(/\\/g, '/') : '');
  process.exit(0);
}

let enabled = 0;
if (process.env.COSMIC_DISABLE_CUDA === '1') {
  process.stderr.write('cosmic_engine: CUDA disabled via COSMIC_DISABLE_CUDA=1, building CPU-only.\n');
} else if (!root) {
  process.stderr.write('cosmic_engine: CUDA toolkit (nvcc) not found, building CPU-only.\n');
} else if (!getBuildEnv()) {
  process.stderr.write(
    `cosmic_engine: found ${path.join(root, 'bin', nvccName)} but no host C++ compiler, building CPU-only.\n`
  );
} else {
  enabled = 1;
}
process.stdout.write(String(enabled));
