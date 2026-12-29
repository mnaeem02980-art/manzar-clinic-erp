import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const BUILD_VERSION = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const OUT_DIR = path.resolve(__dirname, 'dist');

export default defineConfig({
  root: path.resolve(__dirname, 'frontend'),
  define: {
    __APP_BUILD_VERSION__: JSON.stringify(BUILD_VERSION),
  },
  plugins: [
    react(),
    {
      name: 'write-version-json',
      closeBundle() {
        if (fs.existsSync(OUT_DIR)) {
          fs.writeFileSync(
            path.join(OUT_DIR, 'version.json'),
            JSON.stringify({ version: BUILD_VERSION, builtAt: new Date().toISOString() }, null, 2),
            'utf8'
          );
        }
      },
    },
  ],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('commonjsHelpers') || id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'firebase';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'icons';
          }
        },
      },
    },
  },
  server: {
    port: 5175,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4100',
        changeOrigin: true,
      },
    },
  },
});
