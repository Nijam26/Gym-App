import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: 'server/index.ts',
    outDir: 'server-dist',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: {
      output: {
        format: 'es',
        entryFileNames: 'index.mjs'
      }
    }
  },
  ssr: {
    external: ['express', 'better-sqlite3', 'vite', 'zod', 'date-fns', 'bcryptjs']
  }
});
