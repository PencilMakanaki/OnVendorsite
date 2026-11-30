import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  // Fixed port: the API only allows this exact origin (decision 65).
  server: { port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        storefront: resolve(import.meta.dirname, 'index.html'),
        agent: resolve(import.meta.dirname, 'agent.html'),
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    css: false,
  },
});