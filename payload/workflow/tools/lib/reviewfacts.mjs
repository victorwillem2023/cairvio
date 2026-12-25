// What the checks found on exactly the files under review, for the reviewer: so it isn't looked up again.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { FILE, readRuns } from './gatelog.mjs';
import { secretsIn } from './secrets.mjs';
import { gatePassAdvice, gatePassOf } from './shippass.mjs';

const MOST = 3000;
/** The lines for the reviewer. Empty when no pass on these files is known. */
export function gateFacts(dir, { tree, topic }) {
  try {
    if (!topic || gatePassOf(dir)?.split(' ')[0] !== tree) return '';
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const run = readRuns(join(common, FILE)).findLast((r) => r.branch === topic && !r.stopped);
    const told = gatePassAdvice(dir).filter((l) => !/^(?:review|outgrew|phase|ship):/.test(l)).join('\n').slice(0, MOST);
    const facts = [
      'What the checks showed on exactly these files. Rely on it: do not run them again or look for the same things.',
      ...(run ? [`Passed: ${Object.keys(run.took).join(', ')}.`] : []),
      ...(told ? [`They remarked:\n${told}`] : []),
    ];
    return facts.length === 1 || secretsIn(new Map([['checks.txt', facts.join('\n').split('\n')]])).length ? '' : facts.join('\n');
  } catch { return ''; }
}
