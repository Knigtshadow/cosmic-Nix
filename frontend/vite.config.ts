import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  base: './',
  root: '.',
  appType: 'spa',
  plugins: [react()],
  build: {
    outDir: '../backend/static/vite',   // bundle ONLY into subdirectory — never touches index.html
    emptyOutDir: true,
    assetsDir: '.',
    chunkSizeWarningLimit: 700,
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
          'vendor-three': ['three'],
          'vendor-react': ['react', 'react-dom', 'zustand'],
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
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});
