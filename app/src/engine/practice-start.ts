import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { folderFor } from '../shared/starting';
import { toFound } from './choices';
import { pagesOf, type Maker, type Thinker } from './starting';

/** Settings of an agent with Cairvio's stop points in them. */
export const STOP = '{ "hooks": { "PreToolUse": [{ "hooks": [{ "type": "command", "command": "cairvio stop-points" }] }] } }\n';

/** Starting a new project without Claude or Cairvio, for practice and for the tests. */
export function practiceThinker(pace = 1500): Thinker {
  const rest = () => new Promise((r) => setTimeout(r, pace));
  return {
    async wishes() {
      await rest();
      return { name: 'Dinner plan', brief: { for: 'Your household, so nobody has to ask what is for dinner.', good: 'You see tonight’s meal at a glance, and filling a week takes two minutes.', not: 'A recipe site, or a list of chores nobody opens.' }, wishes: [
        { label: 'Pick meals for the week', part: 'Week planner', does: 'one meal for each day' },
        { label: 'Make a shopping list', part: 'List maker', does: 'what to buy, and how much' },
        { label: 'Show who cooks tonight', part: 'Cooking turns', does: 'everyone gets a turn' },
      ] };
    },
    async weigh(_about, _madeAs, settled) {
      await rest();
      return toFound({ gone: [], areas: [
        { name: 'Meals', folder: 'meals', does: 'what a meal is and what goes in it', uses: [] },
        { name: 'Week planner', folder: 'week', does: 'one meal for each day', uses: ['meals'] },
        { name: 'Shopping list', folder: 'shopping', does: 'what to buy, and how much', uses: ['meals', 'week'] },
      ], small: [
        { about: 'Which day a week starts', chose: 'Monday, because the plan is about school and work days.' },
        { about: 'Old weeks', chose: 'They stay, so you can pick a meal again.' },
      ], big: settled.length ? [] : [{
        about: 'How a meal is kept', ask: 'Is a meal just a name, or a recipe with its ingredients?', why: 'Every week and every list is built on it, so changing it later means going through all your meals again.',
        ways: [
          { label: 'A recipe with ingredients', means: 'The shopping list can write itself. Adding a new meal takes a minute longer.', parts: ['Recipe', 'Week', 'Shopping list'], again: 'Most meals in the plan have no ingredients.' },
          { label: 'Only a name', means: 'You fill a week in seconds. You write the shopping list yourself.', parts: ['Name', 'Week'], again: 'You look up the ingredients of a meal more than once a week.' },
          { label: 'A link to a recipe site', means: 'Nothing to type over. A meal is gone when that site removes it.', parts: ['Recipe site', 'Link', 'Week'], again: 'A meal in the plan has lost its recipe.' },
        ],
        because: 'You also want a shopping list, and that needs to know what is in a meal.', undo: 'Going through every meal you saved, one by one.',
      }] });
    },
    async cards() {
      await rest();
      return [
        { title: 'Pick a meal for each day', what: 'You fill in the week, and it is still there tomorrow.', size: 'Medium' },
        { title: 'Share the week with the house', what: 'Someone else opens it and sees the same week.', size: 'Medium' },
        { title: 'Turn the week into a shopping list', what: 'Everything you need for the meals you picked, in one list.', size: 'Small' },
      ];
    },
  };
}

export function practiceMaker(): Maker {
  const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', ...args], { cwd: dir, stdio: 'ignore', windowsHide: true });
  const write = (dir: string, files: Record<string, string | Buffer>) => { for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); } };
  return {
    async make(s, parent) {
      const path = join(parent, folderFor(s.name));
      if (existsSync(path)) throw Error(`There is already a folder “${folderFor(s.name)}” there. Give it another name.`);
      write(path, {
        '.claude/settings.json': STOP,
        '.codex/hooks.json': STOP, '.cairvio/levels.json': '{\n  "phase": "prototype"\n}\n', 'cairvio.json': '{ "schemaVersion": 1, "version": "6.10.0" }\n',
        ...pagesOf(s),
      });
      git(path, 'init', '-b', 'main'); git(path, 'add', '-A'); git(path, 'commit', '-m', `Start ${s.name}`);
      return path;
    },
    async keep(s, files, says) {
      write(s.path!, files); git(s.path!, 'add', '-A');
      // what was kept before a stop halfway isn't kept twice
      try { git(s.path!, 'diff', '--cached', '--quiet'); } catch { git(s.path!, 'commit', '-m', says); }
    },
  };
}

const MEALS = [['Mon', 'Lentil soup', 'Noor cooks'], ['Tue', 'Fish tacos with lime', 'Sam cooks'], ['Wed', 'Leftovers', 'Nobody cooks'], ['Thu', 'Pick a meal', 'Still open'], ['Fri', 'Pizza from the stone', 'Everyone']] as const;
const page = (day: string, night: string, css: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>This week</title><style>
:root { ${day} }
:root[data-theme='dark'] { ${night} }
* { box-sizing: border-box; } body { margin: 0; min-height: 100vh; background: var(--paper); color: var(--ink); } h1, h2, p, ul { margin: 0; padding: 0; list-style: none; } svg { display: block; }
${css}
</style></head><body>${body}</body></html>`;

export const LOOKS = [
  { name: 'Kitchen ticket', idea: 'Order slips on a steel rail. Red is only for the day you still have to fill.', html: page(
    '--paper: #dfe3e4; --slip: #fffdf5; --ink: #1c1c1a; --soft: #6a675d; --rail: #8d989c; --go: #c8321f;', '--paper: #1b1f21; --slip: #2b2a26; --ink: #f4f0e4; --soft: #b1ac9c; --rail: #59656a; --go: #e8513c;',
    `body { font: 17px/1.4 ui-monospace, 'Cascadia Mono', Consolas, monospace; } main { max-width: 1160px; margin: 0 auto; padding: 56px 30px; } h1 { font-size: 40px; letter-spacing: -.04em; } header { display: flex; justify-content: space-between; align-items: end; gap: 20px; margin-bottom: 34px; }
.rail { height: 18px; border-radius: 9px; background: linear-gradient(var(--rail), color-mix(in srgb, var(--rail) 60%, white)); box-shadow: 0 3px 6px rgb(0 0 0 / 22%); } ul { display: flex; gap: 18px; padding: 0 18px; } li { flex: 1; margin-top: -8px; padding: 30px 16px 24px; min-height: 250px; background: var(--slip); box-shadow: 0 10px 18px rgb(0 0 0 / 14%); clip-path: polygon(0 0, 100% 0, 100% 97%, 92% 100%, 84% 97%, 76% 100%, 68% 97%, 60% 100%, 52% 97%, 44% 100%, 36% 97%, 28% 100%, 20% 97%, 12% 100%, 4% 97%, 0 100%); }
li b { display: block; font-size: 30px; border-bottom: 2px dashed var(--soft); padding-bottom: 10px; margin-bottom: 14px; } h2 { font-size: 20px; line-height: 1.25; } li p { margin-top: 12px; color: var(--soft); font-size: 15px; } .open b, .open h2 { color: var(--go); } button { border: 0; padding: 16px 24px; background: var(--go); color: #fff; font: 700 17px ui-monospace, Consolas, monospace; }
@media (max-width: 600px) { main { padding: 26px 14px; } h1 { font-size: 30px; } header { flex-direction: column; align-items: stretch; margin-bottom: 22px; } ul { flex-direction: column; gap: 10px; } li { min-height: 0; margin: 0; padding: 14px 16px 20px; display: grid; grid-template-columns: 74px 1fr; } li:first-child { margin-top: -6px; } li b { grid-row: span 2; border: 0; margin: 0; } li p { margin-top: 3px; } }`,
    `<main><header data-part="Top"><h1 data-part="Title">This week</h1><button data-part="Fill Thursday">Fill Thursday</button></header><div class="rail" data-part="Rail"></div><ul>${MEALS.map(([d, m, w]) => `<li data-part="${d}" class="${m === 'Pick a meal' ? 'open' : ''}"><b data-part="Day">${d}</b><h2 data-part="Meal">${m}</h2><p data-part="Who cooks">${w}</p></li>`).join('')}</ul></main>`) },
  { name: 'Market sign', idea: 'The painted signs above the vegetables. Yellow is what you do next.', html: page(
    '--paper: #1e4d36; --board: #17402c; --ink: #fdf8e6; --soft: #b7d1bd; --line: #3f7458; --go: #ffcf33; --on: #17301f;', '--paper: #0f271b; --board: #0b1d14; --ink: #fdf8e6; --soft: #94b39d; --line: #2a4d3b; --go: #ffcf33; --on: #17301f;',
    `body { font: 18px/1.35 Georgia, 'Times New Roman', serif; } main { max-width: 900px; margin: 0 auto; padding: 60px 30px; } h1 { font: 800 74px/0.95 'Arial Narrow', Impact, sans-serif; text-transform: uppercase; letter-spacing: -.01em; color: var(--go); } ul { margin: 34px 0; }
li { display: grid; grid-template-columns: 110px 1fr auto; align-items: baseline; gap: 20px; padding: 15px 0; border-top: 2px solid var(--line); } li b { font: 700 24px 'Arial Narrow', Impact, sans-serif; text-transform: uppercase; color: var(--soft); } h2 { font-size: 34px; font-weight: 700; } li p { color: var(--soft); font-style: italic; } .open { background: var(--go); color: var(--on); padding: 15px 18px; margin: 0 -18px; border: 0; } .open b, .open p { color: var(--on); }
button { border: 0; border-radius: 4px; padding: 17px 28px; background: var(--go); color: var(--on); font: 800 20px 'Arial Narrow', Impact, sans-serif; }
@media (max-width: 600px) { main { padding: 28px 18px; } h1 { font-size: 52px; } li { grid-template-columns: 56px 1fr; gap: 2px 12px; } li p { grid-column: 2; font-size: 15px; } h2 { font-size: 25px; } li b { font-size: 19px; } button { width: 100%; } }`,
    `<main><h1 data-part="Title">What we eat this week</h1><ul>${MEALS.map(([d, m, w]) => `<li data-part="${d}" class="${m === 'Pick a meal' ? 'open' : ''}"><b data-part="Day">${d}</b><h2 data-part="Meal">${m}</h2><p data-part="Who cooks">${w}</p></li>`).join('')}</ul><button data-part="Pick for Thursday">Pick for Thursday</button></main>`) },
  { name: 'Kitchen tile', idea: 'Hand-painted tiles behind the stove. A white tile is a day that is still empty.', html: page(
    '--paper: #f3efe6; --tile: #ffffff; --blue: #2257a5; --ink: #17315c; --soft: #6d7a90; --line: #d5dbe6; --go: #2257a5;', '--paper: #131a28; --tile: #1c273b; --blue: #86b1f0; --ink: #e6eefb; --soft: #97a6bf; --line: #2e3c56; --go: #3a72c6;',
    `body { font: 17px/1.4 'Trebuchet MS', 'Segoe UI', sans-serif; } main { max-width: 1060px; margin: 0 auto; padding: 56px 30px; } h1 { font: 700 44px Georgia, serif; } header { display: flex; align-items: end; justify-content: space-between; gap: 20px; margin-bottom: 30px; } ul { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
li { padding: 20px 22px 22px; background: var(--tile); border: 1px solid var(--line); min-height: 226px; display: flex; flex-direction: column; } li:first-child { grid-row: span 2; } li svg { width: 84px; margin: 4px 0 auto; } li:first-child svg { width: 210px; margin: 24px auto; } h2 { font: 700 23px Georgia, serif; margin-top: 12px; } li:first-child h2 { font-size: 36px; } li b { color: var(--blue); } li p { color: var(--soft); } .open { background: none; border: 2px dashed var(--blue); } svg path, svg circle { fill: none; stroke: var(--blue); stroke-width: 3; stroke-linecap: round; }
button { border: 0; border-radius: 999px; padding: 16px 28px; background: var(--go); color: #fff; font: 700 17px 'Trebuchet MS', sans-serif; }
@media (max-width: 600px) { main { padding: 26px 16px 34px; } h1 { font-size: 34px; } header { display: block; } header button { width: 100%; margin-top: 16px; } ul { grid-template-columns: 1fr 1fr; } li { min-height: 158px; padding: 14px; } li:first-child { grid-column: span 2; grid-row: auto; } li:first-child svg { width: 100px; margin: 0 auto; } li svg { width: 52px; } h2 { font-size: 18px; } li:first-child h2 { font-size: 27px; } }`,
    `<main><header data-part="Top"><h1 data-part="Title">This week at home</h1><button data-part="Fill Thursday">Fill Thursday</button></header><ul>${MEALS.map(([d, m, w], i) => `<li data-part="${d}" class="${m === 'Pick a meal' ? 'open' : ''}"><b data-part="Day">${d}</b><svg data-part="Picture" viewBox="0 0 80 56" aria-hidden="true"><path d="${['M10 26h60c0 16-12 24-30 24S10 42 10 26zM28 18c0-6 6-6 6-12M44 18c0-6 6-6 6-12', 'M8 40c4-22 60-22 64 0zM22 30l6 6M40 26v8M58 30l-6 6', 'M14 20h52v28H14zM10 20h60M34 12h12', 'M40 14v28M26 28h28', 'M40 8 70 48H10zM34 34h.1M46 38h.1M40 24h.1'][i]}"/></svg><h2 data-part="Meal">${m}</h2><p data-part="Who cooks">${w}</p></li>`).join('')}</ul></main>`) },
];
