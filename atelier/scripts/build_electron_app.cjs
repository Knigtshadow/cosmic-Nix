/**
 * Atelier UI Studio — Standalone Electron Exe Builder
 * ====================================================
 * Creates an independent Windows x64 desktop release directory:
 *   dist-electron/Atelier-Studio-win-x64/Atelier UI Studio.exe
 */

const fs = require('fs');
const path = require('path');
const asar = require('@electron/asar');

async function buildAtelierElectronApp() {
  console.log('======================================================');
  console.log('  ATELIER UI STUDIO — STANDALONE ELECTRON EXE BUILDER');
  console.log('======================================================');

  const atelierDir = path.resolve(__dirname, '..');
  const repoRoot = path.resolve(atelierDir, '..');
  const viteDistDir = path.resolve(atelierDir, 'dist');
  const electronDistDir = path.resolve(atelierDir, 'node_modules/electron/dist');
  const outDir = path.resolve(repoRoot, 'dist-electron/Atelier-Studio-win-x64');
  const stagingDir = path.resolve(atelierDir, 'build_staging');

  console.log('[1/5] Preparing Staging Directory...');
  if (fs.existsSync(stagingDir)) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
  fs.mkdirSync(path.join(stagingDir, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(stagingDir, 'electron'), { recursive: true });

  // 1. Copy package.json
  const pkgData = {
    name: 'cosmic-nix-atelier',
    version: '1.0.0',
    description: 'Atelier UI Studio — Cosmic Nix Figma-Style Interface Designer',
    main: 'electron/main.cjs',
  };
  fs.writeFileSync(path.join(stagingDir, 'package.json'), JSON.stringify(pkgData, null, 2), 'utf-8');

  // 2. Copy electron scripts
  fs.copyFileSync(
    path.join(atelierDir, 'electron/main.cjs'),
    path.join(stagingDir, 'electron/main.cjs')
  );
  fs.copyFileSync(
    path.join(atelierDir, 'electron/preload.cjs'),
    path.join(stagingDir, 'electron/preload.cjs')
  );

  // 3. Copy compiled Vite assets
  console.log('[2/5] Copying compiled Vite assets...');
  fs.cpSync(viteDistDir, path.join(stagingDir, 'dist'), { recursive: true });

  // 4. Pack into app.asar
  console.log('[3/5] Packing app.asar archive...');
  const tempAsarPath = path.join(atelierDir, 'temp_app.asar');
  await asar.createPackage(stagingDir, tempAsarPath);

  // 5. Assemble standalone distribution directory
  console.log('[4/5] Assembling Windows standalone directory in dist-electron/Atelier-Studio-win-x64...');
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outDir, { recursive: true });

  // Copy electron runtime files
  fs.cpSync(electronDistDir, outDir, { recursive: true });

  // Rename electron.exe -> Atelier UI Studio.exe
  const srcExe = path.join(outDir, 'electron.exe');
  const targetExe = path.join(outDir, 'Atelier UI Studio.exe');
  if (fs.existsSync(srcExe)) {
    fs.renameSync(srcExe, targetExe);
  }

  // Place app.asar inside resources/
  const resourcesDir = path.join(outDir, 'resources');
  fs.mkdirSync(resourcesDir, { recursive: true });
  const defaultAsar = path.join(resourcesDir, 'default_app.asar');
  if (fs.existsSync(defaultAsar)) {
    fs.unlinkSync(defaultAsar);
  }
  fs.copyFileSync(tempAsarPath, path.join(resourcesDir, 'app.asar'));

  // Clean up
  try {
    fs.unlinkSync(tempAsarPath);
    fs.rmSync(stagingDir, { recursive: true, force: true });
  } catch {}

  console.log('[5/5] Standalone executable created successfully!');
  console.log('======================================================');
  console.log(`EXE Launcher: ${targetExe}`);
  console.log('======================================================');
}

buildAtelierElectronApp().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
