import { readFileSync } from 'node:fs';
import { stripSaveScope } from '../../../payload/workflow/scripts/save-scope.mjs';
import { PULL_IT } from '../shared/pull';
import type { Pull } from '../shared/pull-types';
import { FIX_PULL } from './pulling';
import { wayOf, type PullTools } from './pulls';

/** An address that is nobody's: a made-up pull request leads to no real project. */
const PRACTICE_PULL = 'https://example.com/practice/pull/12';

/** How often the practice agent sent work to it, how often it was looked at since, and whether it is merged. */
const now = { sent: 0, looks: 0, merged: false };

/** GitHub in practice: the checks run for two looks. Someone else asks for one change first, and approves it after that. */
export const practicePulls: PullTools = {
  way: wayOf,
  read: async (project, url): Promise<Pull> => {
    const look = ++now.looks, { approval } = wayOf(project), base = { url, number: 12, title: 'Show five routes in a city', read: Date.now() };
    if (now.merged) return { ...base, state: 'merged' };
    if (look < 3) return { ...base, state: 'busy', checks: { of: 4, done: look + 1 } };
    const checks = { of: 4, done: 4 };
    if (!approval) return { ...base, state: 'ready', checks };
    if (now.sent > 1) return { ...base, state: 'ready', checks, approved: ['Anna'] };
    if (look < 5) return { ...base, state: 'waits', checks };
    return { ...base, state: 'asks', checks, asks: ['Anna'], remarks: [{ by: 'Anna', text: 'On a phone the last route falls off the screen.', where: 'src/web/list.css:4' }] };
  },
};

export const aboutPull = (text: string) => { const plain = stripSaveScope(text); return plain === PULL_IT || plain.startsWith(FIX_PULL) || /^Merge it:/.test(plain); };
type Use<M> = (name: string, input: Record<string, unknown>, output?: string) => AsyncGenerator<M>;
/** What the practice agent does with one: open it or put work in it, solve what GitHub says, and merge it. */
export async function* pullTurn<M>(text: string, use: Use<M>, talk: (text: string) => AsyncGenerator<M>, gate: string): AsyncGenerator<M> {
  if (stripSaveScope(text) === PULL_IT) {
    now.sent++; now.looks = 0; now.merged = false;
    yield* use('Bash', { command: 'cairvio session --finish city-options', description: 'Open the pull request' }, `Pull request: ${PRACTICE_PULL}\nGitHub runs the checks on it; the session folder stays for fixes (finish again to update it).`);
    yield* talk('The work is in the pull request. GitHub runs the checks on it now.');
  } else if (text.startsWith(FIX_PULL)) {
    for (const [, f] of text.matchAll(/^- (\S.*\.json)$/gm)) yield* use('Read', { file_path: f }, readFileSync(f!, 'utf8'));
    yield* use('Edit', { file_path: 'src/web/list.css', old_string: 'height: 100%', new_string: 'max-height: 60vh' });
    yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gate);
    yield* talk('The list scrolls on a phone now, so the last route stays on the screen.\n\nNeeded from you: say "done" when it works, or tell me what is wrong.');
  } else {
    now.merged = true;
    yield* use('Bash', { command: 'cairvio session --merge city-options', description: 'Merge the pull request' }, 'Merged "city-options" into main.');
    yield* talk('It is on main, on GitHub and on this computer.');
  }
}
