import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/teamflow/',
  plugins: [react(), tailwindcss()],
  // In development the API is proxied through Vite, so the browser sees one origin (no CORS, cookies just work).
  // Set VITE_API_URL to call a different API origin directly instead.
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.DEV_API_TARGET || 'http://localhost:5000', changeOrigin: false } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.test.{js,jsx}'],
    css: false,
  },
});
