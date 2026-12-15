import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Built to static files that the Go server embeds. In `pnpm dev` the API is proxied to a server on :8080.
export default defineConfig({
  plugins: [react()],
  base: '/', // served at the root of its own address, so /invite/<token> links work
  server: { proxy: { '/api': 'http://localhost:8080' } },
  build: { outDir: 'dist', sourcemap: false },
});
