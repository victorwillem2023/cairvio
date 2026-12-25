#!/usr/bin/env node
// Opens the screens of a Godot game in every language it has, and with text that is a third longer, and says what doesn't fit.
//   node fits.mjs <folder with project.godot> [--at menu,shop] [--leave card.tscn]
// It opens the start of the game, the spots that func go(game, spot) in play.gd knows, and each scene that is a screen. `--leave` is for a part that can't stand alone.
// [--helper play.gd]. It needs Godot 4.5 or newer.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gameIn, playOnce, ready } from '../godot/play.mjs';

const scenesIn = (root, at = '') => readdirSync(join(root, at), { withFileTypes: true }).flatMap(f => {
    const path = at ? `${at}/${f.name}` : f.name;
  if (/^(?:\.|addons$|node_modules$)/.test(f.name) || (!at && /^(?:tests?|tools|dist|build)$/.test(f.name))) return [];
  return f.isDirectory() ? scenesIn(root, path) : f.name.endsWith('.tscn') ? [path] : [];
});

/** The scenes that are a screen by themselves: their first node stands on the screen, and not in the world, and no other scene has them in it. */
export function screensIn(root) {
  const all = new Map(scenesIn(root).map(f => [f, readFileSync(join(root, f), 'utf8')])), parts = new Set([...all.values()].flatMap(t => [...t.matchAll(/^\[ext_resource type="PackedScene"[^\n]* path="res:\/\/([^"]*)"/gm)].map(m => m[1])));
  return [...all].filter(([f, t]) => !parts.has(f) && /^\[node name="[^"]*" type="(?:Control|CanvasLayer|Panel(?:Container)?|(?:Margin|Center|VBox|HBox|Grid)Container|ColorRect|TextureRect)"/m.exec(t)?.index === /^\[node /m.exec(t)?.index).map(([f]) => f);
}

/** The screens to open: the start of the game, the spots play.gd can go to, and each scene that is a screen, apart from those to leave. */
export function screensOf(root, { at = '', leave = '' }, helper) {
  const spots = at.split(',').filter(Boolean), out = leave.split(',').filter(Boolean).map(f => f.replace(/^res:\/\//, ''));
  if (spots.length && !(helper && /^func go\(/m.test(readFileSync(join(root, helper.slice(6)), 'utf8')))) throw Error('To go to a spot, play.gd in the game needs func go(game, spot).');
  const named = /^run\/main_scene="([^"]*)"/m.exec(readFileSync(join(root, 'project.godot'), 'utf8'))?.[1] ?? '', first = f => named === `res://${f}` || (named.startsWith('uid://') && readFileSync(join(root, f), 'utf8').split('\n', 1)[0].includes(`uid="${named}"`));
  for (const f of out) if (!existsSync(join(root, f))) throw Error(`There is no ${f} to leave out.`);
  return [{ name: 'the start', scene: '', at: '' }, ...spots.map(s => ({ name: s, scene: '', at: s })), ...screensIn(root).filter(f => !out.includes(f) && !first(f)).map(f => ({ name: f, scene: `res://${f}`, at: '' }))];
}

/** What goes wrong on a screen in a language, and didn't already in the first one. */
export function trouble(all) {
  const first = all[0]?.language, had = new Set(), out = [];
  for (const { language, screen, seen } of all) for (const s of seen) {
    const now = language === 'longer' ? 'with longer text' : `in ${language}`;
    for (const [what, is] of [['is cut off', s.cut], ['runs off the screen', s.off], [`has letters that its font doesn't have: ${s.none}`, s.none]]) {
      const id = `${screen} ${s.node} ${what}`;
      if (!is || had.has(id)) continue;
      if (language === first) had.add(id);
      out.push({ screen, language, line: `${s.node} "${s.text.replace(/\s+/g, ' ')}" ${what}, ${now}` });
    }
    // what lies on something in the first language too, was put there
    for (const o of seen.slice(seen.indexOf(s) + 1)) {
      const [x, y, w, h] = s.box ?? [], [x2, y2, w2, h2] = o.box ?? [], id = `${screen} ${s.node} ${o.node} over`;
      if (!s.box || !o.box || Math.min(x + w, x2 + w2) - Math.max(x, x2) < 2 || Math.min(y + h, y2 + h2) - Math.max(y, y2) < 2 || had.has(id)) continue;
      if (language === first) had.add(id); else out.push({ screen, language, line: `${s.node} "${s.text.replace(/\s+/g, ' ')}" lies over ${o.node}, ${now}` });
    }
  }
  return out;
}

const USE = 'Use: node fits.mjs <folder with project.godot> [--at menu,shop] [--leave card.tscn] [--helper play.gd].';
async function main([folder, ...rest]) {
  const o = {};
  for (let i = 0; i < rest.length; i += 2) { const name = /^--(at|leave|helper)$/.exec(rest[i])?.[1]; if (!name || rest[i + 1] === undefined) throw Error(USE); o[name] = rest[i + 1]; }
  if (!folder) throw Error(USE);
  const { root, helper } = gameIn(folder, o.helper), screens = screensOf(root, o, helper);
  await ready(root);
  const { ours, errors, wrong } = await playOnce(root, { helper, screens }, { limit: 300_000, script: fileURLToPath(new URL('fits.gd', import.meta.url)) });
  const all = ours.filter(x => x.kind === 'screen').map(x => x.what), languages = ours.find(x => x.kind === 'languages')?.what ?? [];
  if (!wrong.length && all.length < screens.length * (Math.max(1, languages.length) + 1)) wrong.push('The game ended by itself halfway.');
  if (wrong.length) throw Error([...wrong, ...errors].join('\n'));
  const found = trouble(all), texts = all.filter(a => a.language === all[0].language).reduce((n, a) => n + a.seen.length, 0);
  console.log(`${texts} texts on ${screens.length} ${screens.length === 1 ? 'screen' : 'screens'} (${screens.map(s => s.name).join(', ')}), in ${languages.join(', ') || 'one language'} and with text that is a third longer.`);
  for (const s of screens) { const here = found.filter(f => f.screen === s.name); if (here.length) console.log(`\n${s.name}:\n${here.slice(0, 30).map(f => `  ${f.line}`).join('\n')}${here.length > 30 ? `\n  and ${here.length - 30} more` : ''}`); }
  const own = [...new Set(ours.filter(x => x.kind === 'own').map(x => x.what))];
  if (own.length) console.log(`\nThe game sets its own language when it starts (${own.join(', ')}). It was changed after that, so texts that were filled in before could not be measured in the others. Look at those yourself.`);
  else if (!found.length) console.log('Nothing is cut off, runs off the screen or lies over something else, and every letter is in its font.');
  if (errors.length) console.log(`\nErrors in the game:\n${errors.slice(0, 20).join('\n')}`);
  if (found.length || errors.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
