#!/usr/bin/env node
// Opens the screens of a Godot game in every language it has, and with text that is a third longer, and says what doesn't fit.
//   node fits.mjs <folder with project.godot> [--at menu,shop]     spots that func go(game, spot) in play.gd knows, beside the start of the game and each scene that is a screen
// [--helper play.gd]. It needs Godot 4.5 or newer.
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gameIn, playOnce, ready } from '../godot/play.mjs';

/** The scenes that are a screen by themselves: their first node stands on the screen, and not in the world. */
export function screensIn(root, at = '') {
  return readdirSync(join(root, at), { withFileTypes: true }).flatMap(f => {
    const path = at ? `${at}/${f.name}` : f.name;
    if (/^(?:\.|addons$|node_modules$|tests?$)/.test(f.name)) return [];
    if (f.isDirectory()) return screensIn(root, path);
    if (!f.name.endsWith('.tscn')) return [];
    const first = /^\[node name="[^"]*" type="(\w+)"\]/m.exec(readFileSync(join(root, path), 'utf8'))?.[1] ?? '';
    return /^(?:Control|CanvasLayer|Panel(?:Container)?|(?:Margin|Center|VBox|HBox|Grid)Container|ColorRect|TextureRect)$/.test(first) ? [path] : [];
  });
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
  }
  return out;
}

async function main([folder, ...rest]) {
  const o = {};
  for (let i = 0; i < rest.length; i += 2) { const name = /^--(at|helper)$/.exec(rest[i])?.[1]; if (!name || rest[i + 1] === undefined) throw Error('Use: node fits.mjs <folder with project.godot> [--at menu,shop] [--helper play.gd].'); o[name] = rest[i + 1]; }
  if (!folder) throw Error('Use: node fits.mjs <folder with project.godot> [--at menu,shop] [--helper play.gd].');
  const { root, helper } = gameIn(folder, o.helper), spots = (o.at ?? '').split(',').filter(Boolean);
  if (spots.length && !(helper && /^func go\(/m.test(readFileSync(join(root, helper.slice(6)), 'utf8')))) throw Error('To go to a spot, play.gd in the game needs func go(game, spot).');
  await ready(root);
  const main = /^run\/main_scene="res:\/\/([^"]*)"/m.exec(readFileSync(join(root, 'project.godot'), 'utf8'))?.[1];
  const screens = [{ name: 'the start', scene: '', at: '' }, ...spots.map(at => ({ name: at, scene: '', at })), ...screensIn(root).filter(f => f !== main).map(f => ({ name: f, scene: `res://${f}`, at: '' }))];
  const { ours, errors, wrong } = await playOnce(root, { helper, screens }, { limit: 300_000, script: fileURLToPath(new URL('fits.gd', import.meta.url)) });
  const all = ours.filter(x => x.kind === 'screen').map(x => x.what), languages = ours.find(x => x.kind === 'languages')?.what ?? [];
  if (!wrong.length && all.length < screens.length * (Math.max(1, languages.length) + 1)) wrong.push('The game ended by itself halfway.');
  if (wrong.length) throw Error([...wrong, ...errors].join('\n'));
  const found = trouble(all), texts = all.filter(a => a.language === all[0].language).reduce((n, a) => n + a.seen.length, 0);
  console.log(`${texts} texts on ${screens.length} ${screens.length === 1 ? 'screen' : 'screens'} (${screens.map(s => s.name).join(', ')}), in ${languages.join(', ') || 'one language'} and with text that is a third longer.`);
  for (const s of screens) { const here = found.filter(f => f.screen === s.name); if (here.length) console.log(`\n${s.name}:\n${here.slice(0, 30).map(f => `  ${f.line}`).join('\n')}${here.length > 30 ? `\n  and ${here.length - 30} more` : ''}`); }
  if (!found.length) console.log('Everything fits, and every letter is in its font.');
  if (errors.length) console.log(`\nErrors in the game:\n${errors.slice(0, 20).join('\n')}`);
  if (found.length || errors.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
