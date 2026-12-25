import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    assetsInlineLimit: 250000,
    sourcemap: false,
  },
  test: {
    environment: 'node',
  },
});
