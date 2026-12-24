import { join } from 'node:path';
import { build } from 'vite';

/** The pages, and the files each one is made of. */
const PAGES = { scene: ['scene/page.ts', 'scene/make.ts', 'shared/scene.ts'], reel: ['reel/page.ts', 'shared/reel.ts', 'shared/sound.ts'], pane: ['pane/page.ts', 'shared/pane.ts'] };

/**
 * The page a 3D scene is shown in, the one a video or music plays in, and the one of a window on a part, each as one script inside the program: it is shown at an
 * address where nothing else can load. `app`: this folder. The program imports them as `virtual:scene-page`, `virtual:reel-page` and `virtual:pane-page`.
 * @param {string} app
 * @returns {import('vite').Plugin}
 */
export const scenePage = (app) => ({
  name: 'scene-page',
  resolveId: (id) => (/^virtual:(scene|reel|pane)-page$/.test(id) ? `\0${id.slice(8)}` : undefined),
  async load(id) {
    const files = id.startsWith('\0') && id.endsWith('-page') ? PAGES[/** @type {keyof typeof PAGES} */ (id.slice(1, -5))] : undefined;
    if (!files) return undefined;
    const [entry, ...others] = files.map((f) => join(app, 'src', ...f.split('/')));
    for (const f of [entry, ...others]) this.addWatchFile(f);
    const made = await build({ configFile: false, root: app, logLevel: 'warn', build: { write: false, minify: true, target: 'esnext', lib: { entry, formats: ['iife'], name: 'cairvioPage' } } });
    const chunk = [made].flat().flatMap((m) => ('output' in m ? m.output : [])).find((o) => o.type === 'chunk');
    if (!chunk || chunk.type !== 'chunk') throw Error('A page of the studio could not be made.');
    // it stands inside a page, so nothing in it may look like the end of its place there
    return `export default ${JSON.stringify(chunk.code.replace(/<\/script/gi, '<\\/script').replaceAll('<!--', '<\\!--'))}`;
  },
});
