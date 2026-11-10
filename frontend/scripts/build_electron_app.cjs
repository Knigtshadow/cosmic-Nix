/**
 * Cosmic Nix v5.0 — Native Electron Standalone Builder
 * ===================================================
 * Creates a clean, ready-to-run Windows x64 desktop release directory:
 *   dist-electron/Cosmic-Nix-win-x64/Cosmic Nix.exe
 * Includes all runtime binaries, WebGPU/Vulkan drivers, and packed app.asar.
 */

const fs = require('fs');
const path = require('path');
const asar = require('@electron/asar');

async function buildElectronApp() {
  console.log('===================================================');
  console.log('  COSMIC NIX v5.0 — STANDALONE ELECTRON EXE BUILDER');
  console.log('===================================================');

  const frontendDir = path.resolve(__dirname, '..');
  const repoRoot = path.resolve(frontendDir, '..');
  const viteStaticDir = path.resolve(repoRoot, 'backend/static/vite');
  const electronDistDir = path.resolve(frontendDir, 'node_modules/electron/dist');
  const outDir = path.resolve(repoRoot, 'dist-electron/Cosmic-Nix-win-x64');
  const stagingDir = path.resolve(frontendDir, 'build_staging');

  console.log('[1/5] Preparing App Staging Directory...');
  if (fs.existsSync(stagingDir)) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
  fs.mkdirSync(path.join(stagingDir, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(stagingDir, 'electron'), { recursive: true });

  // 1. Copy package.json with production metadata
  const pkgData = {
    name: 'cosmic-nix',
    version: '5.0.0',
    description: 'Cosmic Nix v5.0 — Creative Motion Studio & Hybrid Visual Editor',
    main: 'electron/main.cjs',
  };
  fs.writeFileSync(path.join(stagingDir, 'package.json'), JSON.stringify(pkgData, null, 2), 'utf-8');

  // 2. Copy electron main & preload scripts
  fs.copyFileSync(
    path.join(frontendDir, 'electron/main.cjs'),
    path.join(stagingDir, 'electron/main.cjs')
  );
  fs.copyFileSync(
    path.join(frontendDir, 'electron/preload.cjs'),
    path.join(stagingDir, 'electron/preload.cjs')
  );

  // 3. Copy compiled Vite frontend assets
  console.log('[2/5] Copying compiled Vite production assets...');
  fs.cpSync(viteStaticDir, path.join(stagingDir, 'dist'), { recursive: true });

  // 4. Ensure index.html in staging uses relative paths for standalone execution
  const indexPath = path.join(stagingDir, 'dist/index.html');
  let indexHtml = fs.readFileSync(indexPath, 'utf-8');
  indexHtml = indexHtml.replace(/\/vite\//g, './');
  fs.writeFileSync(indexPath, indexHtml, 'utf-8');

  // 5. Pack staging directory into app.asar
  console.log('[3/5] Packing app.asar archive...');
  const tempAsarPath = path.join(frontendDir, 'temp_app.asar');
  await asar.createPackage(stagingDir, tempAsarPath);

  // 6. Assemble standalone distribution directory
  console.log('[4/5] Assembling Windows standalone directory in dist-electron/Cosmic-Nix-win-x64...');
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outDir, { recursive: true });

  // Copy electron runtime files
  fs.cpSync(electronDistDir, outDir, { recursive: true });

  // Rename electron.exe -> Cosmic Nix.exe
  const srcExe = path.join(outDir, 'electron.exe');
  const targetExe = path.join(outDir, 'Cosmic Nix.exe');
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

  // Clean up temp files
  try {
    fs.unlinkSync(tempAsarPath);
    fs.rmSync(stagingDir, { recursive: true, force: true });
  } catch {}

  console.log('[5/5] Standalone executable created successfully!');
  console.log('===================================================');
  console.log(`EXE Launcher: ${targetExe}`);
  console.log('===================================================');
}

buildElectronApp().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
