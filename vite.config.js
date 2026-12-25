import { defineConfig } from 'vite';

// Relative base keeps every asset working from any sub-path (GitHub Pages project sites).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    cssTarget: 'chrome100',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
