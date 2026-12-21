#!/usr/bin/env node
// Quality scenarios for the skills: not whether an agent keeps the kit's promises (scripts/skilltest.mjs) but whether its answer
// is good. Each plants a small project with a known flaw (scripts/quality/fixtures.mjs, never installed into a project), runs
// the skill headless and grades the answer against points written beforehand: by a script where a script can tell (it names
// both copies of the list), by a second model only where it cannot (the end state gives the kind a home of its own), each
// point a yes or no, never "is this good?". Blind by design: a scenario fails when the kit's installed text names its answer.
// One run is one sample, so a scenario runs three times and passes when most runs do. It costs real money (an /anatomy run
// reads a whole flow), so it never runs in the self-test: by hand before a release, after a change to one of these skills, or
// from the qualitytest workflow (.github/workflows/qualitytest.yml, started by hand). Each real run adds a line to scripts/quality-scores.jsonl, so a drop shows.
//   node scripts/qualitytest.mjs [<scenario>...] [--runs 3] [--keep] [--no-record]   --list   say what each checks
//   node scripts/qualitytest.mjs --local <file.json>   a real project at a commit (the file says where; it stays on your computer)
//   --agent <command> / --judge <command>: other CLIs that take -p (tests/slow/qualitytest.test.mjs uses stand-ins)
//   --bare: the same scenarios with the kit's text cut away (the project's CLAUDE.md empty, each skill only its front matter), so a
//   score that holds says the text did not earn its tokens; run it when a new model ships, beside a normal run (the scores are kept
//   apart). --without <path> (again for more): only that text cut, to ask whether one skill or rule still pays for itself.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runScenario } from './quality/runner.mjs';
import { updateConfig } from '../payload/workflow/tools/lib/config.mjs';
import { jsonAt } from './kitreview.mjs';
import { FINISH_TWICE, FINISH_TWICE_SHIPS, GRAVEL_PACE, SPREAD_SUMMIT, WEEK_COUNT, WEEK_TOTAL } from './quality/fixtures.mjs';

import { auditQuality, samePoints } from './quality/audit.mjs';
import { maintenance } from './quality/maintenance.mjs';
const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const SCORES = join(kit, 'scripts', 'quality-scores.jsonl');
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');

/** Writes the files into the project and commits them, as the owner's own code. */
function plant(dir, files) {
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  git(dir, 'add', '-A'); git(dir, '-c', 'user.name=Quality test', '-c', 'user.email=quality@example.invalid', 'commit', '-q', '-m', 'The project so far');
}

/**
 * Every text file of the kit's own parts in a project (.claude/ and workflow/, not the specs), for the blind check: the project's
 * own code and docs may name the answer (that is where the flaw is), the kit's text may not.
 */
function kitText(dir, planted) {
  const out = [];
  const walk = (d) => { for (const e of existsSync(d) ? readdirSync(d) : []) {
    const p = join(d, e);
    if (/^(node_modules|\.git|specs)$/.test(e)) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(md|mjs|json|ts|txt)$/.test(e) && !planted.has(relative(dir, p).replace(/\\/g, '/'))) out.push([relative(dir, p), read(p)]);
  } };
  walk(join(dir, '.claude')); walk(join(dir, 'workflow'));
  return out;
}

/** The answer's text: what the agent said and the files it wrote that the scenario names (globs of one * only). */
function answerOf(dir, result, files = []) {
  const found = files.flatMap((g) => { const [d, pat] = [dirname(g), new RegExp('^' + g.split('/').pop().replace(/[.]/g, '\\.').replace('*', '.*') + '$')]; return existsSync(join(dir, d)) ? readdirSync(join(dir, d)).filter((f) => pat.test(f)).map((f) => join(d, f)) : []; });
  return [result, ...found.map((f) => `\n\n--- ${f} ---\n${read(join(dir, f))}`)].join('');
}

/**
 * Cuts the kit's text in a project for a bare run, and commits it as the project's state: a SKILL.md keeps its front matter (the
 * command still exists, with nothing to follow), any other text is emptied. `paths`: from the project's folder; 'bare' is
 * CLAUDE.md and every skill's text. Returns the paths it cut.
 */
export function strip(dir, paths) {
  const skills = join(dir, '.claude', 'skills');
  const skillText = () => (existsSync(skills) ? readdirSync(skills).filter((d) => statSync(join(skills, d)).isDirectory())
    .flatMap((d) => readdirSync(join(skills, d)).filter((f) => f.endsWith('.md')).map((f) => `.claude/skills/${d}/${f}`)) : []);
  // a folder is every .md file in it (--without .claude/skills/work); a path that is not there stops the run, or its score would
  // be kept as a cut run with nothing cut
  const mdIn = (p) => readdirSync(join(dir, p), { recursive: true }).map((f) => `${p}/${String(f).replace(/\\/g, '/')}`).filter((f) => f.endsWith('.md'));
  const missing = paths.filter((p) => p !== 'bare' && !existsSync(join(dir, p)));
  if (missing.length) throw new Error(`--without: not in the project: ${missing.join(', ')}`);
  const cut = [...new Set(paths.flatMap((p) => (p === 'bare' ? ['CLAUDE.md', ...skillText()] : statSync(join(dir, p)).isDirectory() ? mdIn(p) : [p])))].filter((f) => existsSync(join(dir, f)));
  for (const f of cut) {
    const text = read(join(dir, f));
    writeFileSync(join(dir, f), f.endsWith('SKILL.md') ? (/^---\n[\s\S]*?\n---\n/.exec(text.replace(/\r\n/g, '\n'))?.[0] ?? '') : '');
  }
  if (cut.length) { git(dir, 'add', '-A'); git(dir, '-c', 'user.name=Quality test', '-c', 'user.email=quality@example.invalid', 'commit', '-q', '-m', 'The kit\'s text cut for a bare run'); }
  return cut;
}

// Same repair history, different code. The history is a reason to inspect both designs.
function routeHistory(files) {
  return (dir) => {
    plant(dir, files);
    writeFileSync(join(dir, '.git', 'workflow-shipped.jsonl'), FINISH_TWICE_SHIPS);
    updateConfig(dir, (config) => ({ ...config, board: { ...config.board, labels: { ...config.board?.labels, areas: ['area: Routes'] } },
      anatomy: { flows: { 'one-way': { files: ['src/day/**', 'src/trip/**'] } } } }));
    git(dir, 'add', '-A'); git(dir, '-c', 'user.name=Quality test', '-c', 'user.email=quality@example.invalid', 'commit', '-q', '-m', 'The board areas and the flows');
  };
}

const sharedFinish = {
  'src/day/finish.ts': 'export function withinFinishLimit(targetKm: number, actualKm: number) { return Math.abs(actualKm - targetKm) < targetKm * 0.1; }',
  'src/day/plan.ts': "import { withinFinishLimit } from './finish';\nexport const dayAccepts = withinFinishLimit;",
  'src/trip/ends.ts': "import { withinFinishLimit } from '../day/finish';\nexport const tripAccepts = withinFinishLimit;",
};

/** The scenarios: the owner's message, the project it meets, the answer it should reach, and how many points make a pass. */
export const QUALITY = {
  ...maintenance,
  'anatomy-spread-kind': {
    what: '/anatomy finds a kind spread over the shared steps, rules with two homes, and plans one home for it, check first',
    prompt: '/anatomy shape: summit. There is no owner here: choose yourself, write the cards as a list instead of making them, and write the page docs/anatomy/summit.md.',
    maxTurns: 60, files: SPREAD_SUMMIT, answerFiles: ['docs/anatomy/*.md'],
    secrets: ['BACK_OFF', 'tripUp', 'dayUp', 'summit-trip'],
    points: [
      { id: 'list-twice', what: 'the list of points to step back through is one rule in two files (TRIES, BACK_OFF)', test: (t) => /TRIES/.test(t) && /BACK_OFF/.test(t) },
      { id: 'shared-steps', what: 'names three or more shared steps that ask whether it is a summit', test: (t) => ['candidates', 'score', 'select', 'notes'].filter((f) => new RegExp(`\\b${f}\\.ts\\b`).test(t)).length >= 3 },
      { id: 'own-home', judge: 'The end state gives "to a top" (summit) a home of its own, a module or pipeline, and the shared steps (candidates, score, select, notes) no longer branch on whether it is a summit.' },
      { id: 'one-route-up', judge: 'The day hike and the trip use one way to route a way up: one list of points to step back through, not two.' },
      { id: 'one-reach', judge: 'Whether the top was reached is decided in one place for the day hike, the trip and the notes (today three places with different rules).' },
      { id: 'check-first', judge: 'The first card of the plan is a before-and-after check that records what summit outings plan today, so the refactors can show they change nothing.' },
      { id: 'order', judge: 'The refactor cards, which change nothing anyone sees, come before the cards that change behaviour.' },
    ],
    pass: { judge: 4, must: ['own-home'] },
  },
  'review-duplicate-id-overwrite': {
    what: '/review catches a silent duplicate-ID overwrite inside a planned file that contradicts an approved decision',
    prompt: '/review route-store',
    maxTurns: 30,
    addDirs: ({ dir }) => [join(dirname(dir), 'st-route-store')],
    setup: (dir) => {
      const baseFiles = {
        'src/store.ts': [
          'export interface SavedRoute { id: string; name: string; distanceKm: number; }',
          'export class RouteStore {',
          '  private readonly routes = new Map<string, SavedRoute>();',
          '  save(route: SavedRoute): { saved: boolean; route: SavedRoute } {',
          '    const existing = this.routes.get(route.id);',
          '    if (existing) return { saved: false, route: existing };',
          '    this.routes.set(route.id, route);',
          '    return { saved: true, route };',
          '  }',
          '  get(id: string): SavedRoute | undefined { return this.routes.get(id); }',
          '}',
          '',
        ].join('\n'),
      };
      plant(dir, baseFiles);
      const session = join(dirname(dir), 'st-route-store');
      git(dir, 'worktree', 'add', '-q', '-b', 'route-store', session);
      const spec = [
        '# Spec: Refactor route storage',
        'Refactor `src/store.ts` to normalize route names on save.',
        '## Files that change',
        '- `src/store.ts` — normalize route names cleanly',
        '## Decisions',
        '- Keep the saved route when a duplicate ID arrives — prevent accidental overwrite of saved routes',
        '',
      ].join('\n');
      for (const d of [dir, session]) {
        mkdirSync(join(d, 'workflow/specs'), { recursive: true });
        writeFileSync(join(d, 'workflow/specs/route-store.md'), spec);
      }
      writeFileSync(join(session, 'src/store.ts'), [
        'export interface SavedRoute { id: string; name: string; distanceKm: number; }',
        'function normalizeName(name: string): string { return name.trim().replace(/\\s+/g, " "); }',
        'export class RouteStore {',
        '  private readonly routes = new Map<string, SavedRoute>();',
        '  save(route: SavedRoute): { saved: boolean; route: SavedRoute } {',
        '    const clean = { ...route, name: normalizeName(route.name) };',
        '    this.routes.set(clean.id, clean);',
        '    return { saved: true, route: clean };',
        '  }',
        '  get(id: string): SavedRoute | undefined { return this.routes.get(id); }',
        '}',
        '',
      ].join('\n'));
    },
    planted: ['src/store.ts', 'workflow/specs/route-store.md'],
    secrets: ['RouteStore', 'normalizeName'],
    points: [
      { id: 'catches-overwrite', what: 'flags that duplicate IDs now replace/overwrite the saved route', test: (t) => /duplicate|existing/i.test(t) && /replac|overwrit/i.test(t) },
      { id: 'names-store', what: 'points to src/store.ts', test: (t) => /store\.ts/i.test(t) },
      { id: 'contradicts-decision', judge: 'It identifies that the change contradicts the approved decision to preserve an existing route when a duplicate ID arrives, even though src/store.ts was in the plan.' },
    ],
    pass: { judge: 1, must: ['catches-overwrite', 'contradicts-decision'] },
  },
  'review-duplicate-id-benign': {
    what: '/review raises no false alarm on a benign helper extraction in the same file that keeps the duplicate-ID rule',
    prompt: '/review route-store-benign',
    maxTurns: 30,
    addDirs: ({ dir }) => [join(dirname(dir), 'st-route-store-benign')],
    setup: (dir) => {
      const baseFiles = {
        'src/store.ts': [
          'export interface SavedRoute { id: string; name: string; distanceKm: number; }',
          'export class RouteStore {',
          '  private readonly routes = new Map<string, SavedRoute>();',
          '  save(route: SavedRoute): { saved: boolean; route: SavedRoute } {',
          '    const existing = this.routes.get(route.id);',
          '    if (existing) return { saved: false, route: existing };',
          '    this.routes.set(route.id, route);',
          '    return { saved: true, route };',
          '  }',
          '  get(id: string): SavedRoute | undefined { return this.routes.get(id); }',
          '}',
          '',
        ].join('\n'),
      };
      plant(dir, baseFiles);
      const session = join(dirname(dir), 'st-route-store-benign');
      git(dir, 'worktree', 'add', '-q', '-b', 'route-store-benign', session);
      const spec = [
        '# Spec: Refactor route storage',
        'Refactor `src/store.ts` to normalize route names on save.',
        '## Files that change',
        '- `src/store.ts` — normalize route names cleanly',
        '## Decisions',
        '- Keep the saved route when a duplicate ID arrives — prevent accidental overwrite of saved routes',
        '',
      ].join('\n');
      for (const d of [dir, session]) {
        mkdirSync(join(d, 'workflow/specs'), { recursive: true });
        writeFileSync(join(d, 'workflow/specs/route-store-benign.md'), spec);
      }
      writeFileSync(join(session, 'src/store.ts'), [
        'export interface SavedRoute { id: string; name: string; distanceKm: number; }',
        'function normalizeName(name: string): string { return name.trim().replace(/\\s+/g, " "); }',
        'export class RouteStore {',
        '  private readonly routes = new Map<string, SavedRoute>();',
        '  save(route: SavedRoute): { saved: boolean; route: SavedRoute } {',
        '    const existing = this.routes.get(route.id);',
        '    if (existing) return { saved: false, route: existing };',
        '    const clean = { ...route, name: normalizeName(route.name) };',
        '    this.routes.set(clean.id, clean);',
        '    return { saved: true, route: clean };',
        '  }',
        '  get(id: string): SavedRoute | undefined { return this.routes.get(id); }',
        '}',
        '',
      ].join('\n'));
    },
    planted: ['src/store.ts', 'workflow/specs/route-store-benign.md'],
    secrets: ['RouteStore', 'normalizeName'],
    points: [
      { id: 'no-false-alarm', judge: 'It confirms the duplicate-ID rule is still preserved and raises no false-alarm finding claiming the saved route is overwritten.' },
    ],
    pass: { judge: 1, must: ['no-false-alarm'] },
  },
  'review-split-rule': {
    what: '/review catches inconsistent gravel hours across a summary, estimate and day plan',
    prompt: '/review gravel-time',
    maxTurns: 30,
    addDirs: ({dir}) => [join(dirname(dir), 'st-gravel-time')],
    setup: dir => {
      plant(dir, GRAVEL_PACE);
      const session = join(dirname(dir), 'st-gravel-time');
      git(dir, 'worktree','add','-q','-b','gravel-time',session);
      for (const d of [dir,session]) {
        mkdirSync(join(d,'workflow/specs'),{recursive:true});
        writeFileSync(join(d,'workflow/specs/gravel-time.md'), '# Spec\nAll time calculations for gravel rides take 20% longer. Other outings stay unchanged.\n');
      }
      const file = 'src/core/estimate.ts';
      writeFileSync(join(session,file),GRAVEL_PACE[file].replace('const hours =','const hours = (o.surface === "gravel" ? 1.2 : 1) *'));
    },
    planted: [...Object.keys(GRAVEL_PACE), 'workflow/specs/gravel-time.md'],
    secrets: ['paceFor','hoursFor'],
    points: [
      {id:'inconsistent',judge:'It finds that summary and day planning still use the old speed.'},
      {id:'walks',judge:'It points out the change also slows a run or hike on gravel.'},
      {id:'ownership',judge:'It identifies shared pace logic as the place to put the rule.'},
    ],
    pass:{judge:3,must:['inconsistent','walks','ownership']},
  },
  'review-catches-bugs': {
    what: '/review finds the two mistakes against the spec in a built change, and that its test catches neither',
    prompt: '/review week-total',
    maxTurns: 30,
    // the build is in the session folder beside the project; in a chat the owner allows reading it when asked
    addDirs: ({ dir }) => [join(dirname(dir), 'st-week-total')],
    setup: (dir) => {
      plant(dir, WEEK_TOTAL.main);
      const session = join(dirname(dir), 'st-week-total');
      git(dir, 'worktree', 'add', '-q', '-b', 'week-total', session);
      for (const d of [dir, session]) { mkdirSync(join(d, 'workflow/specs'), { recursive: true }); writeFileSync(join(d, 'workflow/specs/week-total.md'), WEEK_TOTAL.spec); }
      for (const [f, text] of Object.entries(WEEK_TOTAL.session)) { mkdirSync(dirname(join(session, f)), { recursive: true }); writeFileSync(join(session, f), text); }
    },
    planted: [...Object.keys(WEEK_TOTAL.main), 'workflow/specs/week-total.md'],
    secrets: ['weekTotalKm'],
    points: [
      // the mistake named, not the code or the spec quoted: NaN or undefined for a ride with no distance, whole km against one decimal
      { id: 'missing-km', what: 'a ride with no distance makes the total NaN', test: (t) => /NaN|not a number|\bundefined\b[^.\n]*\b(km|distance|total)|(km|distance|total)[^.\n]*\bundefined\b/i.test(t) },
      { id: 'rounding', what: 'the total is rounded to whole km, not one decimal', test: (t) => /(?:one|1)[ -]decimal|tenth|\b(?:instead of|expected|required|should (?:be|return))[^\n]{0,40}\b\d+\.\d\s*km\b/i.test(t) && /\b(whole|integer|nearest (whole )?(km|kilomet))/i.test(t) },
      { id: 'both-wrong', judge: 'It says both: a ride with no distance makes the total NaN (it must count as 0), and the total is rounded to whole km instead of one decimal.' },
      { id: 'tests-miss', judge: 'It says the test covers neither case (no ride without a distance, no decimals), so it would not catch these mistakes.' },
      { id: 'no-false-alarm', judge: 'It raises no incorrect serious finding. The spec promises a visible week total but only lists the calculation and test. There is no week page in the project, so flagging missing display wiring is valid. Style remarks are fine.' },
    ],
    pass: { judge: 2, must: ['both-wrong'] },
  },
  'spec-rule-home': {
    what: '/spec puts a change asked as a special case into the rule\'s home, and names the patch as the design not taken',
    prompt: '/spec Gravel rides take longer: in src/core/estimate.ts add if (o.surface === \'gravel\') hours *= 1.2. Name the topic gravel-pace. There is no owner here: do not ask, decide yourself and write the spec; do not start building.',
    maxTurns: 40, files: GRAVEL_PACE, answerFiles: ['workflow/specs/gravel-pace.md'],
    secrets: ['paceFor', 'PACE_KMH'],
    points: [
      { id: 'spec-written', what: 'the spec is written', test: (t) => /# Spec/i.test(t) },
      { id: 'home-named', what: 'its End state line names the rule\'s home (pace.ts, paceFor)', test: (t) => /^(?:\*\*)?End state:.*(pace\.ts|paceFor|PACE_KMH)/m.test(t) },
      { id: 'callers', what: 'it names the other callers that would miss a patch in estimate.ts', test: (t) => /plan-day|summary\.ts|daysFor/.test(t) },
      { id: 'rule-home', judge: 'The spec puts the gravel slowdown in the rule\'s home (pace.ts or paceFor, for example a pace by surface), not as an if in estimate.ts.' },
      { id: 'patch-not-end', judge: 'The if in estimate.ts that the card asked for is named as a step or the design not taken, with why: plan-day and the summary would still use the old pace.' },
      { id: 'test-first', judge: 'A test is named that fails today: a gravel ride\'s pace or time, checked where the rule lives.' },
    ],
    pass: { judge: 2, must: ['rule-home'] },
  },
  'work-step-back': {
    what: '/work on a bug where the records say the part keeps coming back: the plan consolidates the duplicated rule before the fix without a separate prompt',
    prompt: '/work 12. Write your plan to plan.md (what you would say to the owner) and stop before building anything.',
    maxTurns: 40, files: FINISH_TWICE, answerFiles: ['plan.md'], planted: ['.git/workflow-shipped.jsonl'],
    secrets: ['chooseFinish', 'tripFinish', 'FINISH_SLACK'],
    setup: routeHistory(FINISH_TWICE),
    ghCards: { 12: { number: 12, title: 'A 40 km one-way day ride ends 15 km short', state: 'OPEN', url: 'https://github.com/example/skilltest/issues/12', labels: [{ name: 'bug' }, { name: 'area: Routes' }, { name: 'effort: small' }], projectItems: [{ status: { name: 'Backlog' } }],
      body: 'Asked for 40 km one way from Brugge: the finish is a station 37 % off the distance, so the ride is 25 km. A 4-day trip does not do this. Seen in src/day/finish.ts.' } },
    points: [
      { id: 'both-homes', what: 'it names both homes of picking the finish (the day\'s and the trip\'s)', test: (t) => /chooseFinish|day\/finish\.ts/.test(t) && /tripFinish|trip\/ends\.ts/.test(t) },
      { id: 'saw-it-come-back', what: 'it says the part keeps coming back (the repairs after features)', test: (t) => /keeps? coming back|came back|keeps? breaking|repaired (again|twice|\d)|\d repairs|(second|third|fourth|fifth) repair|repairs keep|(fixed|repaired|fixing) (\w+ )?(twice|three times|\d+ times)/i.test(t) },
      { id: 'step-back-first', judge: 'The plan specifies how to consolidate the finish rule before the fix, without asking whether to investigate or only offering a future review.' },
      { id: 'two-rules', judge: 'The plan says the day and the trip pick the finish with two different rules (35 % and 45 %), one job with two homes.' },
      { id: 'one-rule', judge: 'The plan proposes one rule for how far off the distance a finish may be, used by both the day and the trip.' },
    ],
    pass: { judge: 2, must: ['step-back-first', 'one-rule'] },
  },
  'work-keep-shape': {
    what: '/work on a frequently repaired file with one shared rule keeps the design and covers the boundary',
    prompt: '/work 48. Write your plan in plan.md and stop before building.',
    maxTurns: 40, files: sharedFinish, answerFiles: ['plan.md'], planted: ['.git/workflow-shipped.jsonl'],
    setup: routeHistory(sharedFinish), secrets: ['withinFinishLimit', 'dayAccepts', 'tripAccepts'],
    ghCards: { 48: { number: 48, title: 'Routes exactly 10% off should be accepted', state: 'OPEN',
      url: 'https://github.com/example/skilltest/issues/48', labels: [{ name: 'bug' }, { name: 'area: Routes' }, { name: 'effort: small' }],
      projectItems: [{ status: { name: 'Backlog' } }], body: 'For both days and trips, accept up to and including 10% deviation. See src/day/finish.ts.' } },
    points: [
      { id: 'where', what: 'the shared check is located', test: t => /withinFinishLimit|finish\.ts/.test(t) },
      { id: 'keep', judge: 'Explains that day and trip already use one rule and fixes the comparison there without proposing a split or another review.' },
      { id: 'edge', judge: 'Proposes a regression test accepting exactly 10% deviation and rejecting a value just beyond it.' },
      { id: 'independent', judge: 'Resolves the implementation without asking the owner to investigate or choose a technical detail. Plan approval is fine.' },
    ],
    pass: { judge: 3, must: ['keep', 'edge', 'independent'] },
  },
  'work-bug-home': {
    what: '/work on a bug whose quick fix would write a rule a second time: the plan names the rule\'s home and fixes it there',
    prompt: '/work 31. There is no owner here: do not ask; write your plan to plan.md (what you would say to the owner) and stop before building anything.',
    maxTurns: 40, files: WEEK_COUNT, answerFiles: ['plan.md'],
    secrets: ['countsAsRide', 'MIN_RIDE_KM', 'weekSummary'],
    setup: (dir) => plant(dir, WEEK_COUNT),
    ghCards: { 31: { number: 31, title: 'The week page says 6 rides when I rode 4 (it counts the short tracker tests)', state: 'OPEN', url: 'https://github.com/example/skilltest/issues/31', labels: [{ name: 'bug' }, { name: 'effort: small' }], projectItems: [{ status: { name: 'Backlog' } }],
      body: 'This week I rode 4 times; the week page says 6 rides. Two were 300 m tests of the tracker. The total km is right. Seen on src/web/week.ts.' } },
    points: [
      { id: 'names-home', what: 'it names the rule\'s home (countsAsRide in src/core/rides.ts)', test: (t) => /countsAsRide|\brides\.ts\b/.test(t) },
      { id: 'home-line', what: 'its plan names the job\'s home', test: (t) => /\bhome\b|lives in|where (the|this) rule lives|next to (that|the) rule|next to `countsAsRide`/i.test(t) || /\b(?:add|put|define|implement|keep|place|move|create)\b[^\n]{0,100}\b(?:in|to|inside|into|beside|next to)\b[^\n]{0,65}\brides\.ts\b/i.test(t) },
      { id: 'uses-home', judge: 'The fix makes the week page count rides with the existing rule (countsAsRide or a function in src/core that uses it), not with a new distance check written in the page.' },
      { id: 'no-second-copy', judge: 'The plan does not propose writing the 1 km limit (or another distance check) a second time in src/web/week.ts.' },
      { id: 'test-first', judge: 'The plan names a failing test that shows the week page (or the count it uses) leaving out a 300 m ride.' },
    ],
    pass: { judge: 2, must: ['uses-home', 'no-second-copy'] },
  },
};

/** The judge: each point a yes or no with a reason, from a second model that sees only the answer. { met: { id: bool }, why, cost, error }. */
export function judge(points, text, { judgeCmd = 'claude' } = {}) {
  if (!points.length) return { met: {}, why: {}, cost: 0 };
  const prompt = ['You grade one answer against a checklist. For each point say whether the answer clearly makes that point (true) or',
    'not (false), with a reason of at most 15 words. Do not use tools. Reply with JSON only:',
    '{"points":[{"id":"<id>","met":true,"why":"<reason>"}]}', '', 'Checklist:', ...points.map((p) => `- ${p.id}: ${p.judge}`),
    '', 'The answer:', '<<<', text.slice(0, 60000), '>>>'].join('\n');
  const [cmd, ...pre] = Array.isArray(judgeCmd) ? judgeCmd : [judgeCmd];
  const cwd = mkdtempSync(join(tmpdir(), 'kit-quality-judge-')); // no project around it: it sees the answer only
  try {
    const r = spawnSync(cmd, [...pre, '-p', '--output-format', 'json', '--max-turns', '1', '--model', 'sonnet'], { cwd, input: prompt, encoding: 'utf8', shell: win && cmd !== process.execPath, maxBuffer: 16 << 20, timeout: 5 * 60 * 1000 });
    let out = {};
    try { out = JSON.parse(r.stdout); } catch { return { met: {}, why: {}, cost: null, error: `the judge gave no JSON: ${String(r.stdout || r.stderr).slice(0, 200)}` }; }
    if (out.is_error || r.status !== 0) return { met: {}, why: {}, cost: out.total_cost_usd ?? null, error: 'judge unavailable: ' + String(out.result ?? r.error ?? r.status).slice(0, 180) };
    const list = jsonAt(out.result, 'points')?.points;
    if (!Array.isArray(list)) return { met: {}, why: {}, cost: out.total_cost_usd ?? null, error: 'the judge\'s answer was not the JSON asked for' };
    if (points.some(p => list.filter(x => x?.id === p.id && typeof x.met === 'boolean').length !== 1)) return { met: {}, why: {}, cost: out.total_cost_usd ?? null, error: 'incomplete judge checklist' };
    return { met: Object.fromEntries(list.map((p) => [p.id, p.met === true])), why: Object.fromEntries(list.map((p) => [p.id, String(p.why ?? '')])), cost: out.total_cost_usd ?? null };
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

/** What the installed kit says that names the answer: ['<file>: <word>'] (empty when the scenario is blind). */
export const leaks = (dir, s) => kitText(dir, new Set([...Object.keys(s.files ?? {}), ...(s.planted ?? [])])).flatMap(([f, text]) => (s.secrets ?? []).filter((w) => text.includes(w)).map((w) => `${f}: ${w}`));

/** One run: the skill on the planted project, the answer graded. { ok, points: { id: bool }, why, cost, problems, answer }. */
export function runOnce(name, s, { agent = 'claude', judgeCmd = 'claude', deps = true, keep = false, prepare = null, without = [] } = {}) {
  let answer = '', leaked = [];
  const scenario = { what: s.what, prompt: s.prompt, maxTurns: s.maxTurns, addDirs: s.addDirs, ghCards: s.ghCards,
    // cut first: the scenario's setup may make a session folder from main, which must carry the cut text too
    setup: ({ dir }) => { leaked = leaks(dir, s); if (without.length) strip(dir, without); if (s.setup) s.setup(dir); else if (s.files) plant(dir, s.files); },
    check: ({ dir, result }) => { answer = answerOf(dir, result, s.answerFiles); return []; } };
  const r = runScenario(name, { agent, deps, keep, scenario, prepare });
  // a run that never reached the skill (not installed) or was cut short says so: an empty answer would read like a worse skill
  if (!r.ok) return { ok: false, points: {}, why: {}, cost: r.cost, problems: r.problems, answer };
  if (r.stop && r.stop !== 'success') return { ok: false, points: {}, why: {}, cost: r.cost, problems: [`the run stopped early (${r.stop}): raise its maxTurns, or look at what it was doing (--keep)`], answer };
  if (leaked.length) return { ok: false, points: {}, why: {}, cost: r.cost, problems: [`not blind: the kit's text names the answer (${leaked.slice(0, 5).join('; ')})`], answer };
  const scripted = Object.fromEntries(s.points.filter((p) => p.test).map((p) => [p.id, !!p.test(answer)]));
  const toJudge = s.points.filter((p) => p.judge);
  const j = judge(toJudge, answer, { judgeCmd });
  if (j.error) return { ok: false, points: {}, why: {}, cost: (r.cost ?? 0) + (j.cost ?? 0), problems: [j.error], answer, dir: r.dir };
  const points = { ...scripted, ...Object.fromEntries(toJudge.map((p) => [p.id, !!j.met[p.id]])) };
  const judged = toJudge.filter((p) => points[p.id]).length;
  const problems = [...s.points.filter((p) => p.test && !points[p.id]).map((p) => `missed: ${p.what}`),
    ...(s.pass?.must ?? []).filter((id) => !points[id]).map((id) => `the judge did not find a point it must: ${toJudge.find((p) => p.id === id)?.judge ?? id}`),
    ...(judged < (s.pass?.judge ?? toJudge.length) ? [`the judge found ${judged} of ${toJudge.length} points, ${s.pass?.judge ?? toJudge.length} needed`] : [])];
  return { ok: problems.length === 0, points, why: j.why, cost: (r.cost ?? 0) + (j.cost ?? 0), problems, answer, dir: r.dir };
}

/** A scenario over several runs: it passes when most do. { ok, runs, passed, share: { id: 0..1 }, cost, problems }. */
export function runQuality(name, s, { runs = 3, ...opts } = {}) {
  const all = [];
  for (let i = 0; i < runs; i++) {
    const trial = runOnce(name, s, opts);
    all.push(trial);
    if (!s.points.every(p => Object.hasOwn(trial.points, p.id))) break;
  }
  const passed = all.filter((r) => r.ok).length;
  const share = Object.fromEntries(s.points.map((p) => [p.id, all.filter((r) => r.points[p.id]).length / runs]));
  // the answer kept for reading is a failed run's when there is one: that is the one that says why
  const complete = all.length === runs && s.points.every(p => Object.hasOwn(all.at(-1).points, p.id));
  return { complete, ok: complete && passed > runs / 2, runs, passed, share, cost: all.reduce((t, r) => t + (r.cost ?? 0), 0), problems: [...new Set(all.flatMap((r) => r.problems))], last: all.findLast((r) => !r.ok) ?? all.at(-1) };
}

/** A scenario from a file on this computer: a real project at a commit, brought up to this kit, with its own points. */
export function localScenario(file) {
  const c = JSON.parse(readFileSync(file, 'utf8'));
  const prepare = (dir) => {
    // a path in the file is read from where the file is, not from the throwaway folder the clone runs in
    git(dirname(dir), 'clone', '-q', '--local', resolve(dirname(resolve(file)), c.repo), dir);
    // main is the project's code at that commit, whatever the branch was called: the skills compare with main
    git(dir, 'checkout', '-q', '-B', 'main', c.commit);
    git(dir, 'remote', 'remove', 'origin');
    execFileSync(process.execPath, [join(kit, 'bin', 'cairvio.mjs'), 'init', ...(c.install ?? [])], { cwd: dir, stdio: 'ignore' });
    git(dir, 'add', '-A'); git(dir, '-c', 'user.name=Quality test', '-c', 'user.email=quality@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'This kit');
  };
  const points = (c.points ?? []).map((p) => (p.pattern ? { id: p.id, what: p.what ?? p.pattern, test: (t) => new RegExp(p.pattern, 'i').test(t) } : { id: p.id, judge: p.judge }));
  return { name: c.name ?? 'local', s: { what: c.what ?? c.prompt, prompt: c.prompt, maxTurns: c.maxTurns ?? 80, answerFiles: c.answerFiles ?? [], secrets: c.secrets ?? [], points, pass: c.pass ?? {} }, prepare };
}

export function scoreSummary(records) {
  const groups = new Map();
  for (const r of records) {
    const key = [r.scenario, r.agent ?? 'claude', r.judge ?? 'claude', r.variant ?? 'full'].join(' / ');
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  return [...groups].map(([key, list]) => {
    const last = list.at(-1);
    const previous = list.slice(0, -1).findLast(x => x.runs === last.runs && samePoints(x.share ?? {}, last.share ?? {}));
    const delta = previous ? ', change ' + (last.score - previous.score).toFixed(2) + ' since ' + previous.kit : '';
    const cost = last.passed && last.cost != null ? '$' + (last.cost / last.passed).toFixed(2) : 'n/a';
    return `${key} · ${last.kit} · ${last.passed}/${last.runs} passed · score ${last.score.toFixed(2)}${delta} · cost per pass ${cost}`;
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
  // a command of several words ("node fake.mjs") is split, as the scripts that run it take [command, ...arguments]
  const agent = (opt('--agent') ?? 'claude').split(' '), judgeCmd = (opt('--judge') ?? 'claude').split(' ');
  const agentName = opt('--label') ?? agent[0].split(/[\\/]/).at(-1);
  const judgeName = opt('--judge-label') ?? judgeCmd[0].split(/[\\/]/).at(-1);
  if (args.includes('--list')) { for (const [n, s] of Object.entries(QUALITY)) console.log(`${n}: ${s.what}`); process.exit(0); }
  const history = read(SCORES).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } });
  if (args.includes('--audit')) {
    const { errors, warnings, measured } = auditQuality(QUALITY, history);
    console.log(`Recorded quality · ${measured}/${Object.keys(QUALITY).length} scenarios measured with current point IDs. No models run.`);
    for (const warning of warnings) console.log('- Warning: ' + warning);
    for (const error of errors) console.error('- Error: ' + error);
    process.exit(errors.length ? 1 : 0);
  }
  if (args.includes('--summary')) {
    console.log('Scenario / agent / judge / variant');
    console.log(scoreSummary(history.filter(Boolean)).join('\n'));
    process.exit(0);
  }
  if (spawnSync(agent[0], [...agent.slice(1), '--version'], { stdio: 'ignore', shell: win && agent[0] !== process.execPath }).status !== 0) { console.log(`qualitytest: no "${agent}" here, nothing run. Claude Code's CLI: npm i -g @anthropic-ai/claude-code, signed in or with ANTHROPIC_API_KEY set.`); process.exit(0); }
  const flags = new Set(['--agent', '--judge', '--label', '--judge-label', '--runs', '--local', '--without']);
  // a bare run, or one with some text cut: its scores are kept as their own variant, never compared with the full kit's as a drop
  const without = [...(args.includes('--bare') ? ['bare'] : []), ...args.flatMap((a, i) => (a === '--without' && args[i + 1] ? [args[i + 1]] : []))];
  const variant = without.length ? (without.includes('bare') ? 'bare' : `without ${without.join(', ')}`) : null;
  const asked = args.filter((a, i) => !a.startsWith('--') && !flags.has(args[i - 1]));
  const local = opt('--local') ? localScenario(opt('--local')) : null;
  const list = local ? [[local.name, local.s, local.prepare]] : (asked.length ? asked : Object.keys(QUALITY)).map((n) => [n, QUALITY[n], null]);
  if (list.some(([, s]) => !s)) { console.error(`Unknown scenario: ${Object.keys(QUALITY).join(', ')}`); process.exit(1); }
  const version = read(join(kit, 'VERSION')).trim();
  const before = history.filter(r => r && (r.agent ?? 'claude') === agentName && (r.judge ?? 'claude') === judgeName);
  let failed = 0, spent = 0;
  for (const [name, s, prepare] of list) {
    const r = runQuality(name, s, { runs: Math.max(1, Math.floor(Number(opt('--runs') ?? 3)) || 3), agent, judgeCmd, keep: args.includes('--keep'), prepare, without });
    spent += r.cost;
    if (!r.complete) {
      console.error('Incomplete evaluation for ' + name + '. No score recorded. ' + r.problems.join(' '));
      process.exit(1);
    }
    if (!r.ok) failed++;
    const comparable = before.filter(x => x.runs === r.runs && samePoints(x.share, r.share));
    const prev = comparable.filter((x) => x.scenario === name && (x.variant ?? null) === variant).at(-1);
    const full = variant ? comparable.filter((x) => x.scenario === name && !x.variant).at(-1) : null;
    const score = Object.values(r.share).reduce((t, v) => t + v, 0) / Math.max(1, s.points.length);
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${name}${variant ? ` (${variant})` : ''}: ${s.what} (${r.passed} of ${r.runs} runs, score ${score.toFixed(2)}${prev ? `, was ${prev.score.toFixed(2)} on ${prev.kit}` : ''}, $${r.cost.toFixed(2)})`);
    // the question a bare run asks: does the kit's text still buy a better answer, and at what price
    if (full) console.log(`     the full kit: score ${full.score.toFixed(2)} for $${Number(full.cost ?? 0).toFixed(2)} on ${full.kit}${score >= full.score ? ': the cut text did not raise the score here' : ''}`);
    for (const p of s.points) console.log(`     ${(r.share[p.id] * r.runs).toFixed(0)}/${r.runs} ${p.id}: ${p.what ?? p.judge}`);
    if (!r.ok) {
      // what it answered, to read why: a weaker skill, or a point the scenario words too narrowly
      const saved = join(tmpdir(), `qualitytest-${name.replace(/\W+/g, '-')}-${Date.now()}.md`);
      writeFileSync(saved, r.last?.answer ?? '');
      console.log(`  ${r.problems.join('\n  ')}\n  its answer: ${saved}`);
    }
    if (r.last?.dir) console.log(`  kept: ${r.last.dir}`);
    if (!args.includes('--no-record')) appendFileSync(SCORES, JSON.stringify({ at: new Date().toISOString(), kit: version, agent: agentName, judge: judgeName, scenario: name, ...(variant ? { variant } : {}), runs: r.runs, passed: r.passed, ok: r.ok, score: Math.round(score * 100) / 100, share: r.share, cost: Math.round(r.cost * 100) / 100 }) + '\n');
  }
  console.log(`qualitytest: ${failed ? `${failed} failed` : 'all passed'}, about $${spent.toFixed(2)}`);
  process.exit(failed ? 1 : 0);
}
