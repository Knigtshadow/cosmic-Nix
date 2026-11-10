import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  root: '.',
  appType: 'spa',
  // Assets are served from the backend at /vite/*, so emit absolute URLs
  // that match. This makes the BUILT index.html directly servable at '/'
  // (no hand-maintained loader script needed).
  base: '/vite/',
  build: {
    outDir: '../backend/static/vite',   // bundle ONLY into subdirectory — never touches index.html
    // MUST stay false. The output directory contains `vendor/`, which holds the
    // offline libraries (React, Babel, Tailwind, Three.js, FontAwesome, Lucide,
    // fonts) and is a source asset, not build output. `emptyOutDir: true` runs
    // an rmSync that DELETES those files on every build, silently breaking
    // offline mode. Stale JS/CSS is overwritten by name instead.
    emptyOutDir: false,
    assetsDir: '.',
    rollupOptions: {
      input: {
        main: './index.html',
      },
      output: {
        // Stable entry/chunk names so the backend's absolute /vite/main.js
        // reference always resolves to the latest build.
        entryFileNames: 'main.js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name].[ext]',
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'three-vendor': ['three'],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  // @ts-expect-error -- vitest type not available in vanilla TS resolution
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    css: false,
  },
});
