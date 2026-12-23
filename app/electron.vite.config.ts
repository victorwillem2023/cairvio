import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { scenePage } from './scene-page.mjs';

export default defineConfig({
  main: { plugins: [scenePage(import.meta.dirname)], build: { externalizeDeps: true, rollupOptions: { input: { index: 'src/main/index.ts', hearing: 'src/main/hearing.ts' }, output: { entryFileNames: '[name].js' } } } },
  // A sandboxed preload has to be one CommonJS file: one for the window, one for an app that is open in it, one for the bar on top of a real program.
  preload: { build: { rollupOptions: { input: { index: 'src/preload/index.ts', beside: 'src/preload/beside.ts', bar: 'src/preload/bar.ts' }, output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: { plugins: [react()], build: { rollupOptions: { input: { index: 'src/renderer/index.html', bar: 'src/renderer/bar.html' } } } },
});
