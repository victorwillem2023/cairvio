import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: { build: { externalizeDeps: true } },
  // A sandboxed preload has to be one CommonJS file: one for the window, one for an app that is open in it.
  preload: { build: { rollupOptions: { input: { index: 'src/preload/index.ts', beside: 'src/preload/beside.ts' }, output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: { plugins: [react()] },
});
