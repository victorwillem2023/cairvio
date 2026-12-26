// Reads all the Lua of the game: whether it is written right, and whether every file it asks for with `require` is there.
// Whether the game does what it should, this can't say.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import lua from 'luaparse';

/** What LÖVE brings itself, and is no file of the game. */
const BUILT_IN = /^(?:love(?:\..+)?|bit|ffi|jit(?:\..+)?|utf8|socket(?:\..+)?|enet|string|table|math|io|os|debug|coroutine|package|ltn12|mime)$/;

const filesIn = (root, at = '') => readdirSync(join(root, at), { withFileTypes: true }).flatMap((f) => {
  const path = at ? `${at}/${f.name}` : f.name;
  return f.isDirectory() ? (f.name.startsWith('.') ? [] : filesIn(root, path)) : f.name.endsWith('.lua') ? [path] : [];
});

/** What is wrong, one line each. */
export function wrongIn(root) {
  const files = filesIn(root), out = [];
  if (!files.includes('main.lua')) out.push('main.lua is not there, and LÖVE starts with it');
  for (const file of files) {
    const asked = [];
    const note = (n) => { if (/CallExpression$/.test(n.type) && n.base?.name === 'require') asked.push(n); };
    try { lua.parse(readFileSync(join(root, file), 'utf8'), { luaVersion: 'LuaJIT', encodingMode: 'none', locations: true, onCreateNode: note }); } catch (e) { out.push(`${file}:${e.line ?? 1} ${e.message.replace(/^\[\d+:\d+\] /, '')}`); continue; }
    for (const n of asked) {
      const arg = n.argument ?? n.arguments?.[0], name = arg?.type === 'StringLiteral' ? /^(["'])(.*)\1$/.exec(arg.raw)?.[2] : null;
      // a name the game puts together while it runs can't be read here
      if (!name || BUILT_IN.test(name)) continue;
      const path = name.replaceAll('.', '/');
      if (!existsSync(join(root, `${path}.lua`)) && !existsSync(join(root, path, 'init.lua'))) out.push(`${file}:${n.loc.start.line} asks for ${name}, and there is no ${path}.lua`);
    }
  }
  return out;
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const wrong = wrongIn(resolve(import.meta.dirname, '..', 'game'));
  if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
  console.log('All Lua of the game can be read, and the files it asks for are there.');
}
