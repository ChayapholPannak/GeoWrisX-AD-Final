import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: fs.realpathSync(import.meta.dirname),
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          clerk: ['@clerk/react', '@clerk/localizations'],
          leaflet: ['leaflet'],
          icons: ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    // The frontend talks to Cloudflare Pages Functions running under wrangler.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8788',
        changeOrigin: true,
      },
    },
  },
});
