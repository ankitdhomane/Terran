import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const dir = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: 'src/client',
  plugins: [react()],
  // Keep in sync with "paths" in tsconfig.json.
  resolve: { alias: { '@shared': dir('./src/shared'), '@client': dir('./src/client') } },
  build: { outDir: '../../dist', emptyOutDir: true },
  server: {
    host: true,
    proxy: { '/socket.io': { target: 'http://localhost:3000', ws: true } },
  },
  test: { root: '.', include: ['src/**/*.test.ts'] },
});
