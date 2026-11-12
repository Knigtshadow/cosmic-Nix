'use strict';
// Compiles src/cuda_pipeline.cu into a static library with nvcc.
// Runs as a gyp build action before the cosmic_engine module is linked.
//
// Environment overrides:
//   COSMIC_CUDA_ARCH   nvcc -arch value (e.g. "sm_89", "native", "all-major")
//   COSMIC_NVCC_FLAGS  extra nvcc flags, whitespace separated

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { isWin, nvccName, findCudaRoot, getBuildEnv, nvccVersion } = require('./cuda-env');

const projectDir = path.resolve(__dirname, '..');
const outDir = path.join(projectDir, 'build', 'cuda');
const outFile = path.join(outDir, isWin ? 'cosmic_cuda.lib' : 'libcosmic_cuda.a');
const source = path.join(projectDir, 'src', 'cuda_pipeline.cu');

function fail(message) {
  process.stderr.write(`build-cuda: ${message}\n`);
  process.exit(1);
}

const root = findCudaRoot();
if (!root) fail('CUDA toolkit not found (set CUDA_PATH).');
const nvcc = path.join(root, 'bin', nvccName);

const env = getBuildEnv();
if (!env) fail('no host C++ compiler found (install Visual Studio Build Tools with the C++ workload).');

const [major, minor] = nvccVersion(nvcc, env);
if (major === 0) fail(`could not determine the nvcc version of ${nvcc}.`);

// all-major (CUDA >= 11.5) emits SASS for every supported major architecture
// plus PTX for the newest one, so the binary runs on current and future GPUs.
let arch = process.env.COSMIC_CUDA_ARCH;
const archArgs = [];
if (arch) {
  archArgs.push(`-arch=${arch}`);
} else if (major > 11 || (major === 11 && minor >= 5)) {
  archArgs.push('-arch=all-major');
} else {
  for (const cc of ['61', '75', '86']) archArgs.push('-gencode', `arch=compute_${cc},code=sm_${cc}`);
  archArgs.push('-gencode', 'arch=compute_86,code=compute_86');
}

fs.mkdirSync(outDir, { recursive: true });

const args = [
  '-lib',
  source,
  '-o',
  outFile,
  '-I',
  path.join(projectDir, 'src'),
  '-DCOSMIC_HAS_CUDA',
  '-std=c++17',
  '-O3',
  '-lineinfo',
  '-cudart',
  'shared',
  ...archArgs,
  // Match node-gyp's static MSVC runtime (/MT) so the library links without LNK2038.
  ...(isWin ? ['-Xcompiler', '/MT'] : ['-Xcompiler', '-fPIC']),
  ...(process.env.COSMIC_NVCC_FLAGS ? process.env.COSMIC_NVCC_FLAGS.split(/\s+/).filter(Boolean) : []),
];

process.stdout.write(`build-cuda: nvcc ${major}.${minor} (${nvcc})\n`);
const result = spawnSync(nvcc, args, { env, stdio: 'inherit' });
if (result.error) fail(result.error.message);
if (result.status !== 0) fail(`nvcc exited with code ${result.status}.`);
if (!fs.existsSync(outFile)) fail(`expected output ${outFile} was not produced.`);
process.stdout.write(`build-cuda: wrote ${outFile}\n`);
