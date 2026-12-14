import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// En desarrollo, Vite (5173) reenvía /api al servidor (4000).
// Se usa 127.0.0.1 y no "localhost": en Windows y Node ≥ 17 "localhost" puede resolver a ::1.
const apiPort = Number(process.env.MYWORKFLOW_PORT) || 4000;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
});
