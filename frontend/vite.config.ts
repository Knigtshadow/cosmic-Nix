import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  appType: 'spa',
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
});
