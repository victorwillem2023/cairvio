// "What do you use today?": what Cairvio finds in a project and on this computer before it is set up, the answers it suggests, and
// the questions in a terminal. It looks only: no network, nothing written. `cairvio init --found --json` gives it to the window.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { readRemote, SERVICES, serviceAt } from './services.mjs';

const AGENTS = [
  { value: 'claude', name: 'Claude Code', programs: ['claude'], files: ['.claude', 'CLAUDE.md'] },
  { value: 'codex', name: 'Codex', programs: ['codex'], files: ['.codex'] },
  { value: 'opencode', name: 'OpenCode', programs: ['opencode'], files: ['.opencode', 'opencode.json'] },
  { value: 'antigravity', name: 'Antigravity', programs: ['agy', 'antigravity'], files: ['.agents/hooks.json', 'GEMINI.md'] },
  { value: 'pi', name: 'Pi', programs: ['pi'], files: ['.pi'] },
];

/** Whether a program is on the PATH, without starting it. */
export function onPath(program, env = process.env) {
  const path = env.PATH ?? env.Path ?? '';
  const ends = process.platform === 'win32' ? (env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  return path.split(delimiter).filter(Boolean).some(dir => ends.some(end => {
    try { return statSync(join(dir.replace(/^"|"$/g, ''), program + end)).isFile(); } catch { return false; }
  }));
}

const hasFiles = dir => { try { return readdirSync(dir).length > 0; } catch { return false; } };

/**
 * What a project uses (`root`; null: one that is still to be made), with the choices for each question: { code, cards, agents, checks }. A choice is { value, name, why?, found? }.
 * `suggested` is what to go on with when the person says nothing. Only choices that work are given.
 */
export function findUses(root, { env = process.env } = {}) {
  let url = null, ownGitlab = '';
  if (root) {
    try { url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* no remote */ }
    try { ownGitlab = execFileSync('git', ['config', '--get', 'cairvio.gitlab'], { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* none */ }
  }
  const at = readRemote(url);
  const id = at && serviceAt(at.host, ownGitlab);
  const service = id ? SERVICES.get(id) : null;
  const code = !url ? { value: 'here', name: 'this computer' } : { value: id ?? 'other', name: service?.name ?? at?.host ?? 'another folder', ...(at ? { repo: at.repo } : {}) };

  const cards = [{ value: 'cairvio', name: 'Cairvio’s own board', why: 'on this computer, without internet or an account' }];
  if (service?.cards && /^[\w-]+\/[\w.-]+$/.test(at.repo)) cards.push({ value: id, name: service.name, why: `as issues of ${at.repo}` });

  const agents = AGENTS.map(({ value, name, programs, files }) => {
    const here = programs.some(p => onPath(p, env));
    const inProject = root && files.some(f => existsSync(join(root, f)));
    return { value, name, ...(here || inProject ? { found: true, why: here ? 'on this computer' : 'used in this project' } : {}) };
  });

  const checks = [{ value: 'here', name: 'Only this computer', why: 'before your yes, as always' }];
  const online = service?.checks && hasFiles(join(root, service.checks.folder));
  if (service?.checks) checks.push({ value: id, name: `Also on ${service.name}`, why: 'again after each push, which catches a step that was skipped', ...(online ? { found: true } : {}) });

  return {
    code,
    cards: { choices: cards, suggested: 'cairvio' },
    agents: { choices: agents, suggested: agents.filter(a => a.found).map(a => a.value) },
    checks: { choices: checks, suggested: online ? id : 'here' },
  };
}

export const sayCode = ({ value, name, repo }) => (value === 'here' ? 'Your code stays on this computer.' : `Your code goes to ${name}${repo ? ` (${repo})` : ''}.`);

/** What was found, for a person or an agent to read. */
export function formatUses(uses) {
  const part = (title, { choices, suggested }) => [title, ...choices.map(c => `  ${[suggested].flat().includes(c.value) ? '*' : ' '} ${c.value.padEnd(12)} ${c.name}${c.why ? `: ${c.why}` : ''}`)];
  return [sayCode(uses.code), '', ...part('Where do your cards live? (--cards)', uses.cards), '', ...part('Which agents do you work with? (--agents, with commas)', uses.agents), '',
    ...part('Where do the checks run? (--checks)', uses.checks), '', '* what Cairvio suggests. cairvio init --yes goes on with that.'].join('\n');
}

/** The picks in a typed answer, "1" or "1,3", or null when it is none. Nothing typed: the suggestion. */
export function readAnswer(typed, { choices, suggested }, many) {
  const words = typed.split(/[\s,]+/).filter(Boolean);
  if (!words.length) return suggested;
  const picks = [...new Set(words.map(w => (/^\d+$/.test(w) ? choices[Number(w) - 1] : choices.find(c => c.value === w.toLowerCase()))?.value))];
  if (picks.includes(undefined) || (!many && picks.length > 1)) return null;
  return many ? picks : picks[0];
}

/** Asks the three questions one by one: { cards, agents, checks }. `ask(question)` gives what was typed. A question with one answer is not asked. */
export async function askUses(uses, ask, say = console.log) {
  const one = async (title, part, many = false) => {
    if (part.choices.length < 2) return part.suggested;
    const picked = [part.suggested].flat();
    say(`\n${title}`);
    part.choices.forEach((c, i) => say(`  ${i + 1}. ${c.name}${c.why ? `: ${c.why}` : ''}${picked.includes(c.value) ? ' (suggested)' : ''}`));
    const usual = part.choices.flatMap((c, i) => (picked.includes(c.value) ? [i + 1] : [])).join(',');
    for (;;) {
      const answer = readAnswer(await ask(`${many ? 'Numbers, with commas' : 'Number'}${usual ? ` [${usual}]` : ' [none]'}: `), part, many);
      if (answer !== null) return answer;
      say(`  Type ${many ? 'one or more numbers' : 'a number'} from 1 to ${part.choices.length}, or press Enter for the suggestion.`);
    }
  };
  say(`What do you use today? ${sayCode(uses.code)}`);
  const cards = await one('Where do your cards live?', uses.cards);
  const agents = await one('Which agents do you work with?', uses.agents, true);
  return { cards, agents, checks: await one('Where do the checks run?', uses.checks) };
}

/** The same at a real terminal. */
export async function askAtTerminal(uses) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+C or the end of the input: nothing is set up
  const stop = new Promise((_, fail) => rl.once('close', () => fail(Error('Stopped. Nothing was changed.'))));
  try { return await askUses(uses, q => Promise.race([rl.question(q), stop])); } finally { stop.catch(() => undefined); rl.close(); }
}
