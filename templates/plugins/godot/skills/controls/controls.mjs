#!/usr/bin/env node
// Says whether a Godot game can be played with a controller and with keys of the player's own choice.
//   node controls.mjs <folder with project.godot> [--at menu,shop] [--leave card.tscn]
// It opens the start of the game, the spots that func go(game, spot) in play.gd knows, and each scene that is a screen. `--leave` is for a part that can't stand alone.
// [--helper play.gd]. It needs Godot 4.5 or newer.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gameIn, playOnce, ready } from '../godot/play.mjs';
import { screensOf } from '../translate/fits.mjs';
import { stringsOf } from '../translate/loose.mjs';

/** The scripts of the game, or with `all` those of its add-ons too. */
const scripts = (root, all = false, at = '') => readdirSync(join(root, at), { withFileTypes: true }).flatMap(f => {
  const path = at ? `${at}/${f.name}` : f.name;
  if (/^(?:\.|node_modules$)/.test(f.name) || (!all && f.name === 'addons') || (!at && /^(?:tests?|tools|dist|build)$/.test(f.name))) return [];
  return f.isDirectory() ? (existsSync(join(root, path, '.gdignore')) ? [] : scripts(root, all, path)) : f.name.endsWith('.gd') && path !== 'play.gd' ? [path] : [];
});

/** The code with its texts and remarks made empty, so a word in them is no code. Lines stay where they are. */
const plain = code => code.replace(/"""[^]*?"""|'''[^]*?'''/g, s => s.replace(/[^\n]/g, '')).split('\n').map(l => l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""').replace(/#.*/, ''));

const KEY_NAMES = /\b(?:space(?: ?bar)?|enter|escape|esc|shift|ctrl|arrow keys?|arrows|wasd|spatie|pijltjes(?:toetsen)?)\b/i, ASKS = /\b(?:press|hold|use|tap|druk|houd|gebruik)\b|\bkeys?\b|\btoets/i;

/** The keys and buttons Godot has a name for. A game can have a KEY_RED of its own. */
const BUTTON = new RegExp('\\b(?:KEY_(?:[A-Z0-9]|F\\d+|KP_\\w+|SPACE|ENTER|ESCAPE|TAB|BACKTAB|BACKSPACE|SHIFT|CTRL|ALT|META|CAPSLOCK|UP|DOWN|LEFT|RIGHT|INSERT|DELETE|HOME|END|PAGEUP|PAGEDOWN|COMMA|PERIOD|SLASH|BACKSLASH|SEMICOLON|APOSTROPHE|QUOTELEFT|MINUS|EQUAL|BRACKETLEFT|BRACKETRIGHT|PLUS|ASTERISK)|JOY_BUTTON_\\w+|MOUSE_BUTTON_(?:LEFT|RIGHT|MIDDLE|XBUTTON\\d))\\b');

/** Whether something in the code takes a key away from an action, gives it another one, and can save. */
export const canChange = files => { const all = [...files.values()].map(c => plain(c).join('\n')).join('\n'); return /\bInputMap\.action_erase_events?\b/.test(all) && /\bInputMap\.action_add_event\b/.test(all) && /\b(?:ConfigFile|FileAccess|ResourceSaver)\b/.test(all); };

/** What in the code of a game stands in the way: keys that are fixed there, and texts that name one. */
export function inCode(files) {
  const fixed = [], named = [];
  for (const [path, code] of files) {
    const lines = plain(code), own = /\bInputMap\.action_add_event\b/.test(lines.join('\n'));
    lines.forEach((l, i) => {
      const asks = /\bis_(?:physical_)?key(?:_label)?_pressed\s*\(|\bis_mouse_button_pressed\s*\(|\bis_joy_button_pressed\s*\(|\bget_joy_axis\s*\(/.test(l) || (/(?:key_?code|key_label|button_index)\b/.test(l) && BUTTON.test(l) && /==|!=|\bin\b/.test(l));
      // where a game makes its actions, it has to name keys
      if (asks || (!own && !/MOUSE_BUTTON/.test(l) && BUTTON.test(l))) fixed.push({ path, line: i + 1, text: l.trim() });
    });
    for (const s of stringsOf(code)) if (KEY_NAMES.test(s.text) && ASKS.test(s.text)) named.push({ path, line: s.line, text: s.text.replace(/\s+/g, ' ').trim() });
  }
  return { fixed, named };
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
    ...(s.never.length ? [`${s.screen}: ${s.never.join(', ')} can't be selected with a controller (focus_mode). When it is only for fingers, and an action does the same, put it in the group "touch".`] : []),
  ]);
}

const USE = 'Use: node controls.mjs <folder with project.godot> [--at menu,shop] [--leave card.tscn] [--helper play.gd].';
async function main([folder, ...rest]) {
  const o = {};
  for (let i = 0; i < rest.length; i += 2) { const name = /^--(at|leave|helper)$/.exec(rest[i])?.[1]; if (!name || rest[i + 1] === undefined) throw Error(USE); o[name] = rest[i + 1]; }
  if (!folder) throw Error(USE);
  const { root, helper } = gameIn(folder, o.helper), screens = screensOf(root, o, helper);
  await ready(root);
  const { ours, errors, wrong } = await playOnce(root, { helper, screens }, { limit: 180_000, script: fileURLToPath(new URL('controls.gd', import.meta.url)) });
  const seen = ours.filter(x => x.kind === 'screen').map(x => x.what), actions = ours.find(x => x.kind === 'actions')?.what;
  if (!wrong.length && (!actions || seen.length < screens.length)) wrong.push('The game ended by itself halfway.');
  if (wrong.length) throw Error([...wrong, ...errors].join('\n'));

  const textOf = all => new Map(scripts(root, all).map(f => [f, readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n')])), code = inCode(textOf(false)), changes = canChange(textOf(true)), list = inActions(actions), many = Object.keys(actions).length, there = onScreens(seen);
  const say = (title, lines, most = 25) => { if (lines.length) console.log(`${title}\n${lines.slice(0, most).map(l => `  ${l}`).join('\n')}${lines.length > most ? `\n  and ${lines.length - most} more` : ''}\n`); };
  const at = l => `${l.path}:${l.line} ${l.text.slice(0, 90)}`;
  console.log(`${many} ${many === 1 ? 'action' : 'actions'} of the game itself, and ${seen.length} ${seen.length === 1 ? 'screen' : 'screens'} (${seen.map(s => s.screen).join(', ')}).\n`);
  if (!many) say('The game has no actions of its own:', ['Without them there is nothing to put on a controller, and nothing for a player to change.']);
  say(`Actions (${list.wrong.length}):`, list.wrong);
  say(`Keys fixed in the code, that no player can change (${code.fixed.length}):`, code.fixed.map(at));
  if (!changes) say('Own keys:', ['Nothing in the code takes a key away, gives another one and saves that, so a player can’t choose any.']);
  say(`Screens (${there.length}):`, there);
  say('To look at yourself. These don’t count:', list.notes);
  say('Texts that name a key. That is wrong with a controller, and after a player changed it. These don’t count:', code.named.map(at));
  if (errors.length) say('Errors in the game:', errors, 20);
  if (!many || list.wrong.length || code.fixed.length || !changes || there.length || errors.length) process.exitCode = 1;
  else console.log('Every action has a key or mouse button and something on a controller, and a controller can get to every button on these screens. There is code that changes keys: try that yourself, because it was not tried here.');
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
