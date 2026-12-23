// What `cairvio new <dir> --lang godot` starts with: an empty Godot game in `game`, its web preview, and a test that needs no Godot.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const TEST = `// What can be checked without Godot: every file that a scene or the project names is there.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const game = join(import.meta.dirname, '..', 'game');
const files = readdirSync(game, { recursive: true }).filter((f) => !f.startsWith('.godot') && /\\.(?:godot|tscn|tres)$/.test(f));

test('every scene finds its files', () => {
  assert.ok(files.includes('project.godot'));
  for (const file of files) {
    for (const [, path] of readFileSync(join(game, file), 'utf8').matchAll(/"\\*?res:\\/\\/([^":]+)"/g)) assert.ok(existsSync(join(game, path)), \`\${file} names \${path}, and that is not there\`);
  }
});
`;

/** The same web export that preview.mjs adds to a game without one. */
const WEB = `[preset.0]

name="Web"
platform="Web"
runnable=true
export_filter="all_resources"
include_filter="feel.json, */feel.json"
exclude_filter="package.json, package-lock.json, node_modules/*, *credentials*.json, *client_secret*.json, secrets.json"
export_path=""

[preset.0.options]

variant/thread_support=false
html/canvas_resize_policy=2
html/focus_canvas_on_start=true
`;

/** Files for the project's owner. The game has a folder of its own, because Godot takes every .json beside it into the game. */
export function godotStarter(name, runtimeRoot, blockNetwork) {
  const files = {
    'package.json': `${JSON.stringify({ name, private: true, type: 'module', scripts: { dev: 'node tools/preview.mjs game', test: 'node --import ./tests/block-network.mjs --test "tests/**/*.test.mjs"' } }, null, 2)}\n`,
    '.gitignore': 'node_modules\n.godot/\n.mcp/\ndist/\n.env\n',
    'README.md': `# ${name}\n\nA game made in Godot. Open \`game/project.godot\` in Godot, or run \`npm run dev\` to play it in the browser.\n`,
    'tools/preview.mjs': readFileSync(join(runtimeRoot, 'templates/plugins/godot/skills/godot/preview.mjs'), 'utf8'),
    'tests/block-network.mjs': blockNetwork,
    'tests/game.test.mjs': TEST,
    // the compatibility renderer is the one that runs in a browser
    'game/project.godot': `config_version=5\n\n[application]\n\nconfig/name="${name}"\nrun/main_scene="res://main.tscn"\n\n[display]\n\nwindow/stretch/mode="canvas_items"\nwindow/stretch/aspect="expand"\n\n[rendering]\n\nrenderer/rendering_method="gl_compatibility"\nrenderer/rendering_method.mobile="gl_compatibility"\n`,
    'game/main.tscn': `[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://main.gd" id="1"]\n\n[node name="Main" type="Node"]\nscript = ExtResource("1")\n\n[node name="Title" type="Label" parent="."]\noffset_left = 40.0\noffset_top = 40.0\ntext = "${name}"\n`,
    'game/main.gd': 'extends Node\n## Where the game starts.\n\n\nfunc _ready() -> void:\n\tpass\n',
    // Godot and the preview would write these two themselves at the first look, and then the work counts as changed after its checks
    'game/main.gd.uid': 'uid://cwq4n1m7xk2p\n',
    'game/export_presets.cfg': WEB,
  };
  return Object.entries(files).map(([path, content]) => ({ kind: 'write', path, owner: 'project', content }));
}
