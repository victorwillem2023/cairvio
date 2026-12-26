// Proposals to change the module map (npm run arch; lib/modules.mjs): one file each in docs/architecture/proposals/, written by an
// agent that thinks the map is wrong for a job, approved or declined by the owner. The file holds the case and the whole new map
// (a json block under "The new map"); its "State:" line is waiting, approved <day> or declined <day>: <why>. And the signs that the
// app is outgrowing its map (--fit). Pure: no I/O here.

import { inMode } from './standalone.mjs';

const MAP_HEADING = '## The new map';
export const PROPOSALS_DIR = 'docs/architecture/proposals';

/** Every proposal in `dir`, oldest first, read through the file functions handed in (`fs`: existsSync, readdirSync, readFileSync). */
export function listProposals(fs, dir = PROPOSALS_DIR) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{3,}-.*\.md$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
    .map((f) => readProposal(`${dir}/${f}`, fs.readFileSync(`${dir}/${f}`, 'utf8')));
}

/** A new proposal's text: the parts the owner reads, and the map to edit. */
export function proposalText({ number, title, day, map }) {
  return [
    `# Proposal ${String(number).padStart(3, '0')}: ${title}`,
    '',
    `State: waiting (written ${day})`,
    'Modules: <the modules this changes, comma separated>',
    '',
    '## What the map says now',
    '',
    '<the modules, uses or package rule in the way, in a sentence or two>',
    '',
    '## The case',
    '',
    '<the job (card, feature) and the concrete import or plug-in point that does not fit; what goes wrong if the map stays>',
    '',
    '## Working within the map instead',
    '',
    '<how the job could be done without changing the map, and what that would cost: this part is never empty>',
    '',
    '## What moves',
    '',
    '<files and modules that change, and the cards it takes>',
    '',
    MAP_HEADING,
    '',
    inMode`The whole \`modules\` setting as it should be. Approving writes it to workflow/config/rules.json as it stands here.`,
    '',
    '```json',
    JSON.stringify(map ?? { list: [] }, null, 2),
    '```',
    '',
  ].join('\n');
}

/** A proposal file read: { path, number, title, state, day, modules, map }; `state` is waiting, approved or declined. */
export function readProposal(path, text) {
  const number = Number(/^(\d+)-/.exec(path.split('/').pop() ?? '')?.[1] ?? NaN);
  const title = (/^# Proposal \d+: (.*)$/m.exec(text)?.[1] ?? '').trim();
  const stateLine = (/^State: (.*)$/m.exec(text)?.[1] ?? 'waiting').trim();
  const state = /^approved\b/.test(stateLine) ? 'approved' : /^declined\b/.test(stateLine) ? 'declined' : 'waiting';
  const day = /(\d{4}-\d{2}-\d{2})/.exec(stateLine)?.[1] ?? null;
  const modules = ((/^Modules: (.*)$/m.exec(text)?.[1] ?? '').includes('<') ? [] : (/^Modules: (.*)$/m.exec(text)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  const after = text.indexOf(MAP_HEADING);
  const block = after >= 0 ? /```json\s*\n([\s\S]*?)\n```/.exec(text.slice(after))?.[1] : null;
  let map = null;
  try { map = block ? JSON.parse(block) : null; } catch { map = null; }
  return { path, number, title, state, day, modules, map };
}

/** The text with its State line set to `state`. */
export const setState = (text, state) => (/^State: .*$/m.test(text) ? text.replace(/^State: .*$/m, `State: ${state}`) : `State: ${state}\n${text}`);

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/**
 * Whether the app is outgrowing its map, in a few lines. The signs: proposals approved in the last `days` (the map bent again and
 * again, above all on one module), proposals waiting, and the code's departures still in the baseline. Past `bent` approvals on
 * one module, or `bentAll` in all, the last line suggests a re-architecture round (/arch design, from this map).
 */
export function fitLines({ map, proposals = [], baseline = {}, today, days = 90, bent = 3, bentAll = 5 }) {
  if (!map?.list?.length) return ['no module map yet: /arch design draws the first one with the owner'];
  const recent = proposals.filter((p) => p.state === 'approved' && p.day && daysBetween(p.day, today) <= days);
  const perModule = new Map();
  for (const p of recent) for (const m of p.modules) perModule.set(m, (perModule.get(m) ?? 0) + 1);
  const hot = [...perModule].filter(([, n]) => n >= bent).sort((a, b) => b[1] - a[1]);
  const waiting = proposals.filter((p) => p.state === 'waiting');
  const departures = (baseline.modules ?? []).length;
  const out = [
    `${map.list.length} modules; ${recent.length} change${recent.length === 1 ? '' : 's'} to the map approved in ${days} days${hot.length ? ` (${hot.map(([m, n]) => `${m} ${n}`).join(', ')})` : ''}`,
    `${waiting.length} proposal${waiting.length === 1 ? '' : 's'} waiting for the owner${waiting.length ? `: ${waiting.map((p) => p.number).join(', ')}` : ''}`,
    `${departures} import${departures === 1 ? '' : 's'} in the code still depart from the map (the baseline's modules), to go card by card`,
  ];
  if (hot.length || recent.length >= bentAll) out.push(`the map keeps being bent${hot.length ? `, most on ${hot[0][0]}` : ''}: time for a re-architecture round (/arch design, starting from this map)`);
  else out.push('the map still fits');
  return out;
}

/**
 * For /next: one "arch: ..." line when the architecture needs the owner, or null. No map yet in a project of `minFiles` code files
 * or more; a proposal waiting for their answer; the map bent again and again (fitLines' last line).
 */
export function archLine({ map, proposals = [], baseline = {}, today, codeFiles = 0, minFiles = 30 }) {
  const waiting = proposals.filter((p) => p.state === 'waiting');
  if (waiting.length) return inMode`arch: proposal ${waiting.map((p) => p.number).join(', ')} waits for your answer (npm run arch -- --proposals; then --approve <n> or --decline <n> "<why>" in your own terminal)`;
  if (!map?.list?.length) return codeFiles >= minFiles ? `arch: no module map yet (${codeFiles} code files): /arch design chooses the shape every feature plugs into, with you` : null;
  const last = fitLines({ map, proposals, baseline, today }).at(-1) ?? '';
  return last.includes('re-architecture') ? `arch: ${last}` : null;
}

/** For npm run health: the module map in a few words. */
export function archHealth({ map, proposals = [], baseline = {} }) {
  if (!map?.list?.length) return 'none yet (/arch design)';
  const waiting = proposals.filter((p) => p.state === 'waiting').length;
  return `${map.list.length} modules, ${(baseline.modules ?? []).length} imports departing in the baseline, ${waiting} proposal${waiting === 1 ? '' : 's'} waiting`;
}
