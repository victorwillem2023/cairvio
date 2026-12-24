// Games made in a real engine: how one is known by its files, and what can be checked without the engine. The engine's own tests need
// its editor, a licence or minutes, so they are no check for every commit. Another engine is one more entry here, and one in starter/lang.json.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What every check file starts with. `GAME` is the folder of the game, seen from the project. */
const HEAD = `import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const game = join(import.meta.dirname, '..', GAME);
/** Every file and folder under \`dir\`, without what the engine passes over itself. */
const under = (dir, at = '') => (existsSync(join(dir, at)) ? readdirSync(join(dir, at), { withFileTypes: true }) : []).flatMap((f) => {
  const path = at ? \`\${at}/\${f.name}\` : f.name;
  if (f.name.startsWith('.') || f.name === 'node_modules' || SKIP.test(f.name)) return [];
  return f.isDirectory() ? [path, ...under(dir, path)] : [path];
});
`;

const GODOT = `// What can be checked without Godot: every file that a scene or the project names is there.
${HEAD.replace(', statSync', '').replace('SKIP', '/^addons$/')}
test('every scene finds its files', () => {
  const files = under(game).filter((f) => /\\.(?:godot|tscn|tres)$/.test(f));
  assert.ok(files.includes('project.godot'));
  for (const file of files) {
    for (const [, path] of readFileSync(join(game, file), 'utf8').matchAll(/"\\*?res:\\/\\/([^":\\\\]+)"/g)) {
      // Godot makes these itself, and git keeps no empty folders
      if (/^\\.godot\\/|\\.translation$|\\/$/.test(path)) continue;
      assert.ok(existsSync(join(game, path)), \`\${file} names \${path}, and that is not there\`);
    }
  }
});
`;

const UNITY = `// What can be checked without Unity. Whether the code compiles and Unity's own tests pass, only Unity can say.
${HEAD.replace('SKIP', '/~$|\\.tmp$|^cvs$/i')}
const assets = under(join(game, 'Assets')).map((f) => \`Assets/\${f}\`);
const read = (file) => readFileSync(join(game, file), 'utf8');
const metas = assets.filter((f) => f.endsWith('.meta')).map((file) => ({ file, of: file.slice(0, -5), text: read(file) }));

test('nothing was moved or removed without its .meta file', () => {
  // git keeps no empty folders, so the .meta of one can stand alone
  const alone = metas.filter((m) => !existsSync(join(game, m.of)) && !/^folderAsset: yes/m.test(m.text)).map((m) => m.file);
  assert.deepEqual(alone, [], 'these stand alone: move or remove each together with its file, or scenes lose it');
});

test('no two files have the same id', () => {
  const by = new Map();
  for (const { of, text } of metas) {
    const id = /^guid: (\\w+)/m.exec(text)?.[1];
    if (!id) continue;
    assert.ok(!by.has(id), \`\${of} and \${by.get(id)} have the same guid: a .meta file was copied\`);
    by.set(id, of);
  }
});

test('every scene of the game is there', () => {
  const list = 'ProjectSettings/EditorBuildSettings.asset';
  if (!existsSync(join(game, list))) return;
  // Unity goes on with a long line on the next one
  for (const [, on, lines] of read(list).matchAll(/- enabled: (\\d)\\s+path: (.+(?:\\n {6,}.+)*)/g)) {
    const path = lines.trim().replace(/\\s*\\n\\s*/g, ' ');
    if (on === '1' && path.startsWith('Assets/')) assert.ok(existsSync(join(game, path)), \`the build names \${path}, and that is not there\`);
  }
});

test('no file still holds both sides of a merge', () => {
  for (const file of [...assets, 'Packages/manifest.json']) {
    if (!/\\.(?:unity|prefab|asset|mat|meta|cs|asmdef|json)$/.test(file) || !existsSync(join(game, file)) || statSync(join(game, file)).size > 20_000_000) continue;
    assert.ok(!/^(?:<{7}|>{7}) /m.test(read(file)), \`\${file} has merge marks in it\`);
  }
});
`;

/** `in(dir)`: whether that folder holds such a game; `code(dir)`: the folders in it where its own code stands. */
const ENGINES = {
  godot: {
    title: 'Godot', in: dir => existsSync(join(dir, 'project.godot')), check: GODOT,
    code: dir => readdirSync(dir, { withFileTypes: true }).filter(f => f.isDirectory() && !/^\.|^(?:addons|node_modules|docs|dist|build|tests|tools|scripts)$/.test(f.name)).map(f => f.name).concat('scripts'),
  },
  unity: { title: 'Unity', in: dir => existsSync(join(dir, 'Assets')) && existsSync(join(dir, 'ProjectSettings', 'ProjectVersion.txt')), check: UNITY, code: () => ['Assets'] },
};
export const ENGINE_NAMES = Object.keys(ENGINES);

const folders = root => { try { return readdirSync(root, { withFileTypes: true }).filter(f => f.isDirectory() && !f.name.startsWith('.') && !/^(?:examples?|demos?|samples?|fixtures?|templates?|vendor|tests?|node_modules)$/i.test(f.name)).map(f => f.name).sort(); } catch { return []; } };
/** Nothing here is an app of its own: a package.json that brings no packages and holds no others is only there for its commands. */
const onlyCommands = root => {
  if (['pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml', 'tsconfig.json', 'pnpm-workspace.yaml'].some(f => existsSync(join(root, f)))) return false;
  try { const p = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')); return !p.workspaces && !Object.keys({ ...p.dependencies, ...p.devDependencies }).length; } catch { return !existsSync(join(root, 'package.json')); }
};

/** The game this project is, `{ engine, folder }`, or null. One folder deep only where nothing else is the project itself. `only`: that engine. */
export function engineIn(root, only = null) {
  for (const folder of ['.', ...(only || onlyCommands(root) ? folders(root) : [])]) {
    const engine = ENGINE_NAMES.find(n => (!only || n === only) && ENGINES[n].in(join(root, folder)));
    if (engine) return { engine, folder };
  }
  return null;
}

/** What goes in cairvio.json for this game, and the file with its checks when the project has none to run. */
export function engineSetup(root, { engine, folder }, ownTest) {
  const { title, check, code } = ENGINES[engine], path = `tests/${engine}.test.mjs`, at = f => (folder === '.' ? f : `${folder}/${f}`);
  const roots = folder === '.' ? [...new Set([...code(join(root, folder)), 'tests', 'tools'])] : [...(engine === 'unity' ? code().map(at) : [folder]), 'tests', 'tools'];
  return {
    title, roots, commands: { test: ownTest ?? `node --test "${path}"` },
    files: ownTest || existsSync(join(root, path)) ? [] : [{ kind: 'write', path, owner: 'project', content: checkOf(check, folder) }],
  };
}

export const engineTitle = name => ENGINES[name]?.title;
/** The name of a folder can hold a quote, and a `$` that `replace` would read. */
const checkOf = (check, folder) => check.replace('GAME', () => JSON.stringify(folder));
export const godotCheck = folder => checkOf(GODOT, folder);
