import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  appType: 'spa',
  // Assets are served from the backend at /vite/*, so emit absolute URLs
  // that match. This makes the BUILT index.html directly servable at '/'
  // (no hand-maintained loader script needed).
  base: '/vite/',
  build: {
    outDir: '../backend/static/vite',   // bundle ONLY into subdirectory — never touches index.html
    emptyOutDir: true,
    assetsDir: '.',
    rollupOptions: {
      input: {
        main: './index.html',
      },
      output: {
        // Stable entry/chunk names so the hand-maintained backend/static/index.html
        // loader fallback (`/vite/main.js`) resolves to the latest build.
        // emptyOutDir:true above still purges stale files each build.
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
      '@': './src',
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
