// Puts the real code of one part and the small file that shows it into one script. Nothing of the project runs while it is made.
// Cairvio uses this itself, and lays a copy beside the work of the agent that makes a window, so it stands on its own: only node and esbuild.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { isAbsolute, join, relative, resolve } from 'node:path';

const ownRequire = createRequire(import.meta.url);
const CODE = /\.(?:[cm]?[jt]sx?|json)$/i, WORDS = /\.(?:txt|md|csv|svg|html|css|brf|glsl|wgsl)$/i;
const NODE = new Set(builtinModules);
/** Files that hold keys are never part of a page. */
const SECRET = /[\\/](?:\.env[^\\/]*|\.npmrc|\.netrc|id_(?:rsa|ed25519|ecdsa)|[^\\/]+\.(?:pem|key|p12|pfx))$/i;
/** Behind the # stands which of the ways it shows, and whether it is one of the small pictures. A way that changes goes on in the same page when the piece can do that. */
const TURNS = `let is = { way: 0, small: false };
const now = () => { const m = /^#(\\d+)([fs])$/.exec(location.hash); return m ? (is = { way: Number(m[1]), small: m[2] === 's' }) : is; };
const turn = start(document.getElementById('piece'), now());
// a link in the app itself can change it too, and that says nothing about the way
addEventListener('hashchange', () => { const was = is; if (now() === was || is.way === was.way) return; if (typeof turn === 'function') turn(is.way); else location.reload(); });`;
/** @param {string} folder @param {string} file */
const inside = (folder, file) => { const r = relative(folder, file); return r !== '' && !r.startsWith('..') && !isAbsolute(r); };
/** @param {string} path */
const real = (path) => { try { return realpathSync.native(path); } catch { return resolve(path); } };

/**
 * @param {{ look: string; root: string; modules?: string[]; project?: string; piece?: string; left?: string[] }} from `left`: files of an older version that were too large to bring along. `piece`: the file in `look` that starts a small working piece on a page of its own, with the styles of the project. `look`: the folder of the window. `root`: the project, as it was at one moment. `modules`: where its packages are. `project`: where the project itself stands, when `root` is another version of it.
 * @returns {Promise<{ code: string; styles: string; files: string[] }>} `files`: every file of the project that runs in it.
 */
export async function makePane({ look, root, modules = [], project = root, piece, left = [] }) {
  // only when it is needed: Cairvio first says where the packer stands
  const { build } = await import('esbuild');
  const at = real(root), own = real(look), live = real(project);
  const made = await build({
    stdin: { contents: piece ? `import start from ${JSON.stringify(`./${piece}`)}; 
${TURNS}` : "import * as look from './look'; globalThis.cairvioLook = look;", resolveDir: own, sourcefile: 'cairvio-window.js', loader: 'js' },
    absWorkingDir: at, nodePaths: [join(at, 'node_modules'), ...modules], bundle: true, write: false, metafile: true, format: 'iife', platform: 'browser', target: 'es2024', charset: 'utf8', minifyWhitespace: true, minifySyntax: true, logLevel: 'silent', legalComments: 'none', outfile: 'window.js',
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': '"https://window.invalid/"', 'import.meta.env': '{}' }, ...(piece ? { jsx: 'automatic' } : { loader: { '.css': 'empty' } }),
    plugins: [{
      name: 'cairvio-window',
      setup(b) {
        b.onResolve({ filter: /^part\// }, async (a) => {
          const r = await b.resolve(`./${a.path.slice(5)}`, { resolveDir: at, kind: a.kind });
          return r.errors.length ? { errors: [{ text: `This project has no ${a.path.slice(5)}` }] } : { path: r.path };
        });
        b.onResolve({ filter: /\?(?:raw|url|inline)$/ }, async (a) => {
          const r = await b.resolve(a.path.replace(/\?\w+$/, ''), { resolveDir: a.resolveDir, kind: a.kind });
          return r.errors.length ? { errors: r.errors } : { path: r.path, namespace: a.path.endsWith('?raw') ? 'as-words' : 'as-address' };
        });
        // a page has none of what node gives; code that never gets there still works
        b.onResolve({ filter: /^(?:node:)?[a-z_][\w/]*$/ }, (a) => (a.path.startsWith('node:') || NODE.has(a.path) ? { path: a.path.replace(/^node:/, ''), namespace: 'of-node' } : undefined));
        // a package of the project itself is a link to its folder of today, and another version has its own
        if (live !== at) b.onResolve({ filter: /^[^./\\]/ }, async (a) => {
          if (a.pluginData === 'again' || isAbsolute(a.path)) return undefined;
          const r = await b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData: 'again' });
          if (r.errors.length || r.namespace !== 'file' || inside(at, r.path) || !inside(live, r.path) || /[\\/]node_modules[\\/]/.test(r.path)) return undefined;
          const there = join(at, relative(live, r.path));
          return existsSync(there) ? { path: there } : { errors: [{ text: `This version has no ${relative(live, r.path).replaceAll('\\', '/')}` }] };
        });
        b.onLoad({ filter: /.*/, namespace: 'of-node' }, (a) => {
          let names = /** @type {string[]} */ ([]);
          try { names = Object.keys(ownRequire(`node:${a.path}`)); } catch { /* then it gives nothing by name */ }
          return { contents: `const no = () => { throw Error(${JSON.stringify(`This code uses “${a.path}” of Node.js, and that isn’t there in a window.`)}); };\n${names.filter((n) => /^[A-Za-z_$][\w$]*$/.test(n) && n !== 'default').map((n) => `exports.${n} = no;`).join('\n')}\nexports.default = no;`, loader: 'js' };
        });
        const away = new Set(left);
        /** Stops at a file that isn't really here. @param {string} path */
        const whole = (path) => {
          const p = real(path);
          if (!inside(at, p) || /[\\/]node_modules[\\/]/.test(p)) return;
          const name = relative(at, p).replaceAll('\\', '/');
          if (away.has(name)) throw Error(`It needs “${name}”, and that file is too large to bring along from an older version.`);
          if (statSync(p).size < 1000 && readFileSync(p, 'latin1').startsWith('version https://git-lfs')) throw Error(`It needs “${name}”, and that file is in large file storage. Only a note about it is here.`);
        };
        const read = async (/** @type {string} */ path) => {
          whole(path);
          return (await import('node:fs/promises')).readFile(path);
        };
        const mine = (/** @type {string} */ path) => { const p = real(path); return !SECRET.test(path) && !SECRET.test(p) && (inside(own, p) || inside(at, p) || modules.some((m) => inside(real(m), p)) || /[\\/]node_modules[\\/]/.test(p)); };
        b.onLoad({ filter: /.*/, namespace: 'as-words' }, async (a) => (mine(a.path) ? { contents: await read(a.path), loader: 'text' } : { errors: [{ text: 'This file is outside the project, or holds keys.' }] }));
        b.onLoad({ filter: /.*/, namespace: 'as-address' }, async (a) => (mine(a.path) ? { contents: await read(a.path), loader: 'dataurl' } : { errors: [{ text: 'This file is outside the project, or holds keys.' }] }));
        b.onLoad({ filter: /.*/, namespace: 'file' }, async (a) => {
          if (!mine(a.path)) return { errors: [{ text: 'This file is outside the project, or holds keys.' }] };
          whole(a.path);
          if (CODE.test(a.path) || /\.css$/i.test(a.path)) return undefined;
          if (piece && /\.(?:vue|svelte|astro|gd|tscn)$/i.test(a.path)) return { errors: [{ text: `A ${a.path.split('.').pop()} file can't run in a card` }] };
          // a picture or the letters of the app come along whole: this page can load nothing
          if (piece && !/\.(?:wasm|txt|md|html|glsl|wgsl)$/i.test(a.path)) return { contents: await read(a.path), loader: 'dataurl' };
          return { contents: await read(a.path), loader: WORDS.test(a.path) ? 'text' : 'binary' };
        });
      },
    }],
  });
  const files = Object.keys(made.metafile.inputs).filter((f) => !/^(?:<|of-node:)/.test(f)).map((f) => resolve(at, f.replace(/^(?:as-words|as-address):/, ''))).filter((f) => inside(at, f) && !inside(own, f) && !/[\\/]node_modules[\\/]/.test(f)).map((f) => relative(at, f).replaceAll('\\', '/'));
  const code = made.outputFiles.find((f) => f.path.endsWith('.js'))?.text ?? '';
  return { code, styles: made.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '', files: [...new Set(files)].sort() };
}
/** What went wrong, in one line. @param {unknown} e */
export const whyNot = (e) => { const first = /** @type {{ errors?: { text: string; location?: { file: string; line: number } | null }[] }} */ (e)?.errors?.[0]; return first ? `${first.text}${first.location ? ` (${first.location.file}:${first.location.line})` : ''}` : e instanceof Error ? e.message : String(e); };
