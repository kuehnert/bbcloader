import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  build: { outDir: 'build', chunkSizeWarningLimit: 1500 },
  server: {
    port: 3000,
    proxy: { '/api': 'http://localhost:5000' },
  },
  css: { preprocessorOptions: { scss: { api: 'modern-compiler', silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'legacy-js-api'] } } },
});
