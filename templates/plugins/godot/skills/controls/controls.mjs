#!/usr/bin/env node
// Says whether a Godot game can be played with a controller and with keys of the player's own choice.
//   node controls.mjs <folder with project.godot> [--at menu,shop]     spots that func go(game, spot) in play.gd knows, beside the start of the game and each scene that is a screen
// [--helper play.gd]. It needs Godot 4.5 or newer.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gameIn, playOnce, ready } from '../godot/play.mjs';
import { screensIn } from '../translate/fits.mjs';
import { stringsOf } from '../translate/loose.mjs';

const scripts = (root, at = '') => readdirSync(join(root, at), { withFileTypes: true }).flatMap(f => {
  const path = at ? `${at}/${f.name}` : f.name;
  if (/^(?:\.|addons$|node_modules$|tests?$|tools$)/.test(f.name)) return [];
  return f.isDirectory() ? (existsSync(join(root, path, '.gdignore')) ? [] : scripts(root, path)) : f.name.endsWith('.gd') && f.name !== 'play.gd' ? [path] : [];
});

/** The code with its texts and remarks made empty, so a word in them is no code. Lines stay where they are. */
const plain = code => code.replace(/"""[^]*?"""|'''[^]*?'''/g, s => s.replace(/[^\n]/g, '')).split('\n').map(l => l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').replace(/#.*/, ''));

const KEY_NAMES = /\b(?:space(?: ?bar)?|enter|escape|esc|shift|ctrl|arrow keys?|arrows|wasd|spatie|pijltjes(?:toetsen)?)\b/i, ASKS = /\b(?:press|hold|use|tap|druk|houd|gebruik)\b|\bkeys?\b|\btoets/i;

/** What in the code of a game stands in the way: keys that are fixed there, and texts that name one. */
export function inCode(files) {
  const fixed = [], named = [];
  let changes = false;
  for (const [path, code] of files) {
    const lines = plain(code), own = /\bInputMap\.action_add_event\b/.test(lines.join('\n'));
    changes ||= /\bInputMap\.(?:action_erase_events?|action_add_event)\b/.test(lines.join('\n')) && /\b(?:ConfigFile|FileAccess|ResourceSaver)\b/.test([...files.values()].join('\n'));
    lines.forEach((l, i) => {
      const asks = /\bis_(?:physical_)?key(?:_label)?_pressed\s*\(|\bis_joy_button_pressed\s*\(|\bget_joy_axis\s*\(/.test(l) || (/(?:key_?code|key_label|button_index)\b/.test(l) && /\b(?:KEY|JOY_BUTTON)_\w+/.test(l) && /==|!=|\bin\b/.test(l));
      // where a game makes its actions, it has to name keys
      if (asks || (!own && /\b(?:KEY|JOY_BUTTON)_[A-Z0-9]/.test(l))) fixed.push({ path, line: i + 1, text: l.trim() });
    });
    for (const s of stringsOf(code)) if (KEY_NAMES.test(s.text) && ASKS.test(s.text)) named.push({ path, line: s.line, text: s.text.replace(/\s+/g, ' ').trim() });
  }
  return { fixed, named, changes };
}

/** What is missing in the list of actions. */
export function inActions(actions) {
  const wrong = [], notes = [], by = new Map();
  for (const [name, { key, mouse, pad }] of Object.entries(actions)) {
    if (!pad.length) wrong.push(`${name} has no button or stick on a controller.`);
    if (!key.length && !mouse.length) wrong.push(`${name} has no key or mouse button.`);
    for (const e of [...key.map(k => `the key ${k}`), ...pad.map(p => `controller ${p}`)]) by.set(e, [...(by.get(e) ?? []), name]);
  }
  for (const [e, names] of by) if (names.length > 1) notes.push(`${names.join(' and ')} share ${e}. That is right only when they never count at the same time.`);
  return { wrong, notes };
}

export function onScreens(screens) {
  return screens.flatMap(s => [
    ...(s.many && !s.first ? [`${s.screen}: nothing is selected when it opens, so a controller does nothing there. Call grab_focus() on the first button.`] : []),
    ...(s.lost.length ? [`${s.screen}: a controller can't get to ${s.lost.join(', ')}.`] : []),
  ]);
}
/** Buttons on the screen of a phone are like this too, so it can be right. */
const untouched = screens => screens.filter(s => s.never.length).map(s => `${s.screen}: ${s.never.join(', ')} can't be selected with a controller (focus_mode). That is right only when an action does the same.`);

const USE = 'Use: node controls.mjs <folder with project.godot> [--at menu,shop] [--helper play.gd].';
async function main([folder, ...rest]) {
  const o = {};
  for (let i = 0; i < rest.length; i += 2) { const name = /^--(at|helper)$/.exec(rest[i])?.[1]; if (!name || rest[i + 1] === undefined) throw Error(USE); o[name] = rest[i + 1]; }
  if (!folder) throw Error(USE);
  const { root, helper } = gameIn(folder, o.helper), spots = (o.at ?? '').split(',').filter(Boolean);
  if (spots.length && !(helper && /^func go\(/m.test(readFileSync(join(root, helper.slice(6)), 'utf8')))) throw Error('To go to a spot, play.gd in the game needs func go(game, spot).');
  await ready(root);
  const main = /^run\/main_scene="res:\/\/([^"]*)"/m.exec(readFileSync(join(root, 'project.godot'), 'utf8'))?.[1];
  const screens = [{ name: 'the start', scene: '', at: '' }, ...spots.map(at => ({ name: at, scene: '', at })), ...screensIn(root).filter(f => f !== main).map(f => ({ name: f, scene: `res://${f}`, at: '' }))];
  const { ours, errors, wrong } = await playOnce(root, { helper, screens }, { limit: 180_000, script: fileURLToPath(new URL('controls.gd', import.meta.url)) });
  const seen = ours.filter(x => x.kind === 'screen').map(x => x.what), actions = ours.find(x => x.kind === 'actions')?.what;
  if (!wrong.length && (!actions || seen.length < screens.length)) wrong.push('The game ended by itself halfway.');
  if (wrong.length) throw Error([...wrong, ...errors].join('\n'));

  const code = inCode(new Map(scripts(root).map(f => [f, readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n')]))), list = inActions(actions), many = Object.keys(actions).length, there = onScreens(seen);
  const say = (title, lines, most = 25) => { if (lines.length) console.log(`${title}\n${lines.slice(0, most).map(l => `  ${l}`).join('\n')}${lines.length > most ? `\n  and ${lines.length - most} more` : ''}\n`); };
  const at = l => `${l.path}:${l.line} ${l.text.slice(0, 90)}`;
  console.log(`${many} ${many === 1 ? 'action' : 'actions'} of the game itself, and ${seen.length} ${seen.length === 1 ? 'screen' : 'screens'} (${seen.map(s => s.screen).join(', ')}).\n`);
  if (!many) say('The game has no actions of its own:', ['Without them there is nothing to put on a controller, and nothing for a player to change.']);
  say(`Actions (${list.wrong.length}):`, list.wrong);
  say(`Keys fixed in the code, that no player can change (${code.fixed.length}):`, code.fixed.map(at));
  if (!code.changes) say('Own keys:', ['Nothing in the code changes a key and saves that, so a player can’t choose any.']);
  say(`Screens (${there.length}):`, there);
  say('To look at yourself. These don’t count:', [...list.notes, ...untouched(seen)]);
  say('Texts that name a key. That is wrong with a controller, and after a player changed it. These don’t count:', code.named.map(at));
  if (errors.length) say('Errors in the game:', errors, 20);
  if (!many || list.wrong.length || code.fixed.length || !code.changes || there.length || errors.length) process.exitCode = 1;
  else console.log('Every action works with keys and a controller, players can change them, and a controller gets everywhere on these screens.');
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
