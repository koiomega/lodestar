import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the built site works from any folder (or GitHub Pages).
  base: './',
  // The engine chunk (three.js, the shaders, the star catalogue and the map) is
  // loaded on its own after the page, so its size is expected.
  build: { chunkSizeWarningLimit: 800 },
});
