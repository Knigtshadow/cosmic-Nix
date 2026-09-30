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
