import type { Command } from './steps';

/** Cairvio's own commit first brings main in and runs the checks, and one of those can still stop it. Behind a pipe, or in the background, it ends well all the same, so then its own words decide. */
const IN = /^(?:On local main\b|Merged "[^"]+" into |"[^"]+" was already on |Pull request: https:|Merge request: https?:|Git(?:Hub|Lab) runs the checks on it; |After checks and required reviews pass, |Proof page: on the pull request|The proof page stays on this computer|No proof page for this change)/m;
export const stopped = (ran: string, output: string) => FINISH.test(ran) && !IN.test(output) && (/[|;&\n]/.test(ran.replace(/"[^"]*"|'[^']*'|\d?>&\d|&&/g, '').trim()) || /\brunning in (?:the )?background\b/i.test(output));
const FINISH = /\bsession(?:\.mjs)?\b[^&|;]*?\s--finish\b/, MAIN = /^(?:On local main\b|Merged "[^"]+" into |"[^"]+" was already on )/m;
/** Tidying up after a commit can fail, such as a folder that is still open: the work is on main all the same. */
export const onMain = (command: Command, ran: string, output: string) => command.stage === 'commit' && FINISH.test(ran) && MAIN.test(output);

/** Where a commit went. Cairvio makes one new commit of all the work, on its main, or first on a pull request that still has to be merged. */
export function landedAt(command: Command, output: string): string | null {
  if (MAIN.test(output)) return 'main';
  if (command.stage !== 'commit' && command.stage !== 'push') return null;
  // one command can commit and push; a push alone says nothing about a new commit
  return [...output.matchAll(/^\[[^\]\n]*\b([0-9a-f]{7,40})\] /gm)].at(-1)?.[1] ?? (command.stage === 'commit' ? '?' : null);
}
