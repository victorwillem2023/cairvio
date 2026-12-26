#!/usr/bin/env node
// What the app is built on that someone else made, and whether a product for others may use it (lib/licences.mjs has the rules;
// the gate's *licences* check runs them on every change; why and how to read a licence: workflow/guides/LICENCES.md).
//   npm run licences                   each entry on the list, then what no entry covers and what is not allowed; it judges
//                                      as for an app others use, in any phase, so it exits 1 on what a pilot's gate would fail
//   npm run licences -- --draft        adds an entry to fill in ("unchecked") for each outside host, data folder and folder of assets with a licence beside it not on the list
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { readConfig, updateConfig, fileFor } from './lib/config.mjs';
import { globToRegExp, matchesAny } from './lib/glob.mjs';
import { codeTest } from './lib/lang.mjs';
import { draftEntries, licenceVerdict, looseAssets, projectInputs } from './lib/licences.mjs';
import { insideOf } from './lib/assets.mjs';
import { audienceOf } from './lib/audience.mjs';
import { inMode } from './lib/standalone.mjs';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 << 20 }).trim();
process.chdir(git('rev-parse', '--show-toplevel'));
const config = readConfig();
const read = (f) => (existsSync(f) && statSync(f).size < 2_000_000 ? readFileSync(f, 'utf8') : null);
const isCode = codeTest(config);
const isTest = (f) => globToRegExp(config.tests).test(f);
const paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((f) => f && existsSync(f)); // -z: a name with é is not quoted
const inputs = projectInputs({ config, paths, read, isCode, isTest, insideOf });
const FILE = fileFor('licences');

if (process.argv.includes('--draft')) {
  const added = draftEntries({ licences: config.licences, ...inputs, matches: matchesAny });
  if (!added.length && Array.isArray(config.licences)) { console.log('Every outside host and data file already has an entry: nothing to add.'); process.exit(0); }
  updateConfig('.', (c) => ({ ...c, licences: [...(Array.isArray(c.licences) ? c.licences : []), ...added] }));
  console.log(`Added ${added.length} entr${added.length === 1 ? 'y' : 'ies'} to "licences" in ${FILE}, each "unchecked": ${added.map((e) => e.name).join(', ') || '(an empty list)'}.`);
  console.log('For each: read its terms page, then fill in a plain name, "licence" (its name, as the page says it), "terms" (the page), "commercial" (yes or no: may a product for others use it), "credit" (the words it asks you to show, if any) and "checked" (today).' + (existsSync('workflow/guides/LICENCES.md') ? inMode` workflow/guides/LICENCES.md says how.` : ''));
  process.exit(0);
}

const list = Array.isArray(config.licences) ? config.licences : null;
if (audienceOf(config) === 'me') console.log('This project is for you alone (project.audience "me"), so the gate does not check licences; the list still helps if that changes.');
if (!list) console.log(`No list yet ("licences" in ${FILE}).`);
else for (const e of list) console.log(`- ${e.name ?? '(no name)'}: ${e.data === false ? `takes no data${e.why ? ` (${e.why})` : ''}` : `${e.commercial === 'yes' ? 'allowed' : e.commercial === 'no' ? 'NOT allowed' : 'not checked yet'}${e.licence ? `, ${e.licence}` : ''}${e.credit ? `, credit "${e.credit}"` : ''}`}`);
const v = licenceVerdict({ licences: config.licences, ...inputs, matches: matchesAny, phase: 'production' });
const lines = [...v.fail, ...v.advise];
const unchecked = /[^;]*not checked$/.exec(v.note)?.[0].trim();
console.log(lines.length ? lines.map((l) => `  ! ${l}`).join('\n')
  : list ? 'Every outside host and data file is listed, and each one is allowed.' : 'The code calls no outside host and the project holds no data file: nothing to list yet.');
if (unchecked) {
  // by folder, the fullest first: which assets nobody has cleared yet
  const folders = new Map();
  for (const f of looseAssets(list, inputs.assets, matchesAny)) { const d = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : 'the top folder'; folders.set(d, (folders.get(d) ?? 0) + 1); }
  const rows = [...folders].sort((a, b) => b[1] - a[1]);
  console.log(`${unchecked}: are they all your own? For those of someone else, add an entry with their "files" to "licences" in ${FILE}.`);
  console.log(rows.slice(0, 15).map(([d, count]) => `  ? ${d}: ${count}`).join('\n') + (rows.length > 15 ? `\n  and ${rows.length - 15} more folders` : ''));
}
process.exit(v.fail.length && audienceOf(config) !== 'me' ? 1 : 0);
