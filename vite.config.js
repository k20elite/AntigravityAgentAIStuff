import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // Ensures relative paths for assets in build output
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  }
});
