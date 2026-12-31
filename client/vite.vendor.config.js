import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Every page request gets vendor.html, so a refresh on a vendor address never shows
// the storefront (decision 145).
function serveVendorPage() {
  return {
    name: 'serve-vendor-page',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const wantsPage = ['GET', 'HEAD'].includes(req.method) && req.headers.accept?.includes('text/html');
        if (wantsPage) req.url = '/vendor.html';
        next();
      });
    },
  };
}

// Development only. The production build of every portal is in vite.config.js.
export default defineConfig({
  plugins: [react(), serveVendorPage()],
  // Its own cache, so it never disturbs the storefront server running beside it.
  cacheDir: 'node_modules/.vite-vendor',
  optimizeDeps: { entries: ['vendor.html'] },
  // Fixed port: the API only allows this exact origin (decision 140).
  server: { port: 5174, strictPort: true },
});
