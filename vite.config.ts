import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative, so the build also works below a path, as on GitHub Pages.
  base: './',
  plugins: [react()],
});
