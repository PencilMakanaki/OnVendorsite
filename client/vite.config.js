import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        storefront: resolve(import.meta.dirname, 'storefront.html'),
        agent: resolve(import.meta.dirname, 'agent.html'),
      },
    },
  },
});