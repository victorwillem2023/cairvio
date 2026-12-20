// Decide once for gate, handover and finish. Identity includes ignored plans and the actual Git tree.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readConfig } from './config.mjs';
import { changeBase } from './branch.mjs';
import { readLevels, needs, FILE } from './levels.mjs';
import { standalone } from './standalone.mjs';
import { mainOf, specOf } from './sessionclaims.mjs';
import { treeOf } from './shippass.mjs';
import { sensitiveFiles } from './signoff.mjs';
import { matchesAny } from './glob.mjs';
import { ghRun } from './gh.mjs';
import { envFiles } from './secrets.mjs';
import { latestPlan } from './board.mjs';
import { comingBack, parseNumstat } from './shipped.mjs';
import { shippedRecords } from './codestate.mjs';
import { changeSize, reviewDue, securityYes } from './reviewdue.mjs';

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const read = p => existsSync(p) ? readFileSync(p, 'utf8') : '';
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore','pipe','pipe'] }).trimEnd();
export const reviewFile = dir => resolve(dir, git(dir, 'rev-parse', '--git-path', 'workflow-review.json'));

function requirements(repo, cards, legacy) {
  if (cards.length && !repo && !legacy) throw Error('A linked card requires a board repository or a legacy plan.');
  const efforts = ['small','medium','large'];
  const plans = [], labels = [];
  for (const n of repo ? cards : []) {
    const r = ghRun(['issue','view',String(n),'--repo',repo,'--json','comments,labels'], undefined, {timeout: 20000});
    if (r.status !== 0) throw Error('Cannot verify the current plan for #' + n + '. Retry when the board is available.');
    const issue = JSON.parse(r.stdout);
    const plan = latestPlan(issue.comments);
    if (plan ? !plan.approvedOn : !legacy) throw Error('An approved plan is required for #' + n + '.');
    if (plan) plans.push('#' + n + '\n' + plan.body);
    for (const l of issue.labels ?? []) labels.push(/^effort:\s*(\w+)/i.exec(l.name)?.[1]?.toLowerCase());
  }
  return { plans, effort: efforts.findLast(e => labels.includes(e)) ?? null };
}

export function reviewContext(dir, { tree = treeOf(dir), base } = {}) {
  const config = readConfig(dir);
  const levelsPath = join(dir, standalone?.levelsFile ?? FILE);
  const levels = readLevels(existsSync(levelsPath) ? readFileSync(levelsPath, 'utf8') : null, (config.checks ?? []).map(c => c.name));
  const optional = (...args) => { try { return git(dir, ...args); } catch { return null; } };
  const topic = git(dir, 'branch','--show-current');
  if (!topic) throw Error('Review requires a session branch.');
  const setting = name => optional('config','--get','branch.' + topic + '.' + name);
  base ??= changeBase(optional);
  if (!base) throw Error('Cannot determine the review base.');
  const names = git(dir,'diff','--no-renames','--name-only','-z',base,tree).split('\0').filter(Boolean);
  const present = git(dir,'diff','--no-renames','--diff-filter=ACMR','--name-only','-z',base,tree).split('\0').filter(Boolean);
  if (envFiles(present).length) throw Error('Remove tracked environment files before review.');
  const size = changeSize(parseNumstat(git(dir,'diff','--no-renames','--numstat',base,tree)));
  const cards = (setting('card') ?? '').split(',').map(Number).filter(n => Number.isSafeInteger(n) && n > 0);
  const legacy = specOf(mainOf(dir), topic, dir);
  const {plans, effort} = requirements(config.board?.repo, cards, legacy);
  if (legacy) plans.push(legacy);
  const sensitive = sensitiveFiles(names, config.sensitive?.paths ?? [], matchesAny);
  const security = !!setting('kitSecurity') || plans.some(securityYes);
  const hot = new Set(comingBack(shippedRecords(dir)).files.map(f => f.file));
  const decision = reviewDue({size, effort, label: needs(levels.process.review, effort ?? 'medium'),
    at: levels.reviewAt, back: names.filter(f => hot.has(f)), security, sensitive, names,
    shared: names.filter(f => matchesAny(f, config.review?.shared ?? []))});
  const scope = digest([topic, cards, plans]);
  let modelsText = read(join(dir, 'workflow/config/models.json'));
  if (!modelsText && standalone?.home) {
    const rawUser = read(join(standalone.home, 'config.json'));
    if (rawUser) {
      try {
        const u = JSON.parse(rawUser);
        modelsText = JSON.stringify({
          models: u?.models ?? null,
          assignments: u?.assignments ?? null,
          overrides: u?.overrides ?? null,
          defaultProfile: u?.defaultProfile ?? null,
          profiles: u?.profiles ?? null,
          retry: u?.retry ?? null,
          localCoding: u?.localCoding ?? null,
        });
      } catch { modelsText = rawUser; }
    }
  }
  const key = digest([1, base, tree, scope, decision, effort, security, sensitive, modelsText]);
  return { ...decision, key, scope, base, tree, topic, plans, size, effort, security: security || !!sensitive.length };
}
