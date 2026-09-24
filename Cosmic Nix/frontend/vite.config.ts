import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  appType: 'spa',
  build: {
    outDir: '../backend/static',
    emptyOutDir: false,
    assetsDir: '.',
    rollupOptions: {
      input: {
        main: './index.html',
        react: './src/react/react-entry.tsx',
      },
    },
  },
  resolve: {
    alias: {
      '@': './src',
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
