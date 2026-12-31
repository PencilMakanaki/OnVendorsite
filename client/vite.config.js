import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    if (!env.VITE_API_URL && !process.env.VITE_API_URL) {
      throw new Error(
        'VITE_API_URL is not set. A production build needs the API address, for example: ' +
          'VITE_API_URL=https://api.example.com npm run build --workspace client'
      );
    }
  }

  return {
    plugins: [react()],
    // Fixed port: the API only allows this exact origin (decision 65).
    server: { port: 5173, strictPort: true },
    build: {
      rollupOptions: {
        input: {
          storefront: resolve(import.meta.dirname, 'index.html'),
          agent: resolve(import.meta.dirname, 'agent.html'),
          vendor: resolve(import.meta.dirname, 'vendor.html'),
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      css: false,
      // Typing tests are slow on a busy computer. The default of 5 seconds failed them falsely.
      testTimeout: 15000,
    },
  };
});