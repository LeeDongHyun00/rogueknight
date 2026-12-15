import { defineConfig } from 'vite';
// Per-checkout dependency cache: worktrees share a symlinked node_modules, and a shared
// node_modules/.vite cache races between concurrent dev servers ("504 Outdated Optimize Dep").
// PAGES_BASE: sub-path for GitHub Pages builds (e.g. /rogueknight/); dev stays at '/'.
export default defineConfig({
  base: process.env.PAGES_BASE || '/',
  cacheDir: '.vite',
  optimizeDeps: { include: ['three'] },
  build: { chunkSizeWarningLimit: 1500 },
});
