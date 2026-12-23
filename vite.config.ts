import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [react()],
  // `dist` is the npm package.
  build: { outDir: 'build/page' },
  // The player for comparison and the samples come from ygg-animation, beside this folder.
  server: { port: 5204, strictPort: true, host: '127.0.0.1', fs: { allow: ['..'] } },
});
