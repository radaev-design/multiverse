import { defineConfig } from 'vite';
export default defineConfig({
  root: 'client',
  build: { outDir: '../dist/public', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 6000 },
  server: { host: true, port: 5173, proxy: { '/api': 'http://localhost:3000', '/ws': { target: 'ws://localhost:3000', ws: true } } },
});
