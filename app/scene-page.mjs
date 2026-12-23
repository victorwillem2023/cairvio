import { join } from 'node:path';
import { build } from 'vite';

/**
 * The page a 3D scene is shown in, as one script inside the program: it is shown at an address where nothing else can load.
 * `app`: this folder. The program imports it as `virtual:scene-page`.
 * @param {string} app
 * @returns {import('vite').Plugin}
 */
export const scenePage = (app) => ({
  name: 'scene-page',
  resolveId: (id) => (id === 'virtual:scene-page' ? '\0scene-page' : undefined),
  async load(id) {
    if (id !== '\0scene-page') return undefined;
    const entry = join(app, 'src', 'scene', 'page.ts');
    for (const f of [entry, join(app, 'src', 'scene', 'make.ts'), join(app, 'src', 'shared', 'scene.ts')]) this.addWatchFile(f);
    const made = await build({ configFile: false, root: app, logLevel: 'warn', build: { write: false, minify: true, target: 'esnext', lib: { entry, formats: ['iife'], name: 'cairvioScene' } } });
    const chunk = [made].flat().flatMap((m) => ('output' in m ? m.output : [])).find((o) => o.type === 'chunk');
    if (!chunk || chunk.type !== 'chunk') throw Error('The page for 3D scenes could not be made.');
    // it stands inside a page, so nothing in it may look like the end of its place there
    return `export default ${JSON.stringify(chunk.code.replace(/<\/script/gi, '<\\/script').replaceAll('<!--', '<\\!--'))}`;
  },
});
