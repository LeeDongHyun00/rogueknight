import { defineConfig } from 'vite';
// Per-checkout dependency cache: worktrees share a symlinked node_modules, and a shared
// node_modules/.vite cache races between concurrent dev servers ("504 Outdated Optimize Dep").
export default defineConfig({
  cacheDir: '.vite',
  optimizeDeps: { include: ['three'] },
  build: { chunkSizeWarningLimit: 1500 },
});
