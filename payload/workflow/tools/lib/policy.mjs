// The gate's policy checks, kept apart so gate.mjs stays small: no spike code on main, an image that holds only what runs, model calls only through one wrapper,
// outbound hosts and IP rules as code, the licences of what the app uses, a person's sign-off on sensitive files, migrations that never change once they ran, and docs that change with what they cover.
// Each entry is [name, () => { ok, out?, note? }] or false when it does not apply, the same shape as the gate's own steps.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { staleDocs, parseNameStatus } from './doccovers.mjs';
import { imageProblems } from './dockercheck.mjs';
import { ipRuleProblems, unlistedEgress } from './network.mjs';
import { licenceInputs, licenceVerdict } from './licences.mjs';
import { assetsStep, insideOf } from './assets.mjs';
import { forOthers } from './audience.mjs';
import { SIGNERS, SIGNOFFS, deadPaths, signoffVerdict } from './signoff.mjs';
import { MAIN } from './branch.mjs';
import { aiProblems } from './aicheck.mjs';
import { editedMigrations } from './datacheck.mjs';
import { configFrom, DEFAULTS, fileFor, FILES } from './config.mjs';
import { standalone, inMode } from './standalone.mjs';
import { OK_FILE, loosenedSince, notAccepted, orphanedBaselineRules } from './loosened.mjs';
import { decidedStep } from './decided.mjs';
import { heldStep } from './held.mjs';
import { guardState, guardRecord, guardRemovals, guardSeed, guardRecordPath } from './guardsettings.mjs';

export { dataAdvice } from './datacheck.mjs';

/**
 * The guard settings (sensitive.paths, naming) now vs at `base` and vs the last recorded state: taking either out is said.
 * While the guards are present and nothing was recorded yet, the record is written (the gate and doctor share this).
 */
export function guardLoosenings({ gitOk, base, readText, write }) {
  const now = guardState(readText);
  const before = guardState((p) => gitOk('show', `${base}:${p}`));
  const record = guardRecord(readText(guardRecordPath()));
  const seed = guardSeed(now, record);
  if (seed && write) write(guardRecordPath(), seed);
  return guardRemovals(now, before, record);
}

/** Unaccepted rule, baseline, and smoke-walk loosenings compared with `base`. Shared by the gate check and --ok-loosened. */
export function unacceptedLoosenings({ config, gitOk, base, readText, write }) {
  const smokeFiles = (gitOk('ls-tree', '-r', '-z', '--name-only', base, '--', 'tests/smoke') ?? '').split('\0').filter((f) => f.endsWith('.json'));
  const show = (path) => {
    const prior = gitOk('show', `${base}:${path}`);
    if (!standalone || path !== config.baseline) return prior;
    // No installer seeds the baseline. Compare new sections against empty lists or counts.
    const before = JSON.parse(prior ?? '{}');
    const current = JSON.parse(readText(path) ?? '{}');
    for (const [key, value] of Object.entries(current)) {
      if (value && typeof value === 'object') before[key] ??= Array.isArray(value) ? [] : {};
    }
    // The standalone gate starts every configured ratchet at zero.
    before.ratchets ??= {};
    for (const { name } of config.ratchets ?? []) before.ratchets[name] ??= 0;
    return JSON.stringify(before);
  };
  const currentBaseline = (() => {
    try { const t = readText(config.baseline); return t ? JSON.parse(t) : null; } catch { return null; }
  })();
  const orphaned = standalone && currentBaseline ? orphanedBaselineRules(currentBaseline, config) : [];
  return notAccepted([
    ...loosenedSince({
      configFrom: standalone?.configAt ?? configFrom,
      ruleKeys: FILES.rules.keys,
      config,
      baselineFile: config.baseline,
      defaultBaseline: standalone ? config.baseline : DEFAULTS.baseline,
      show,
      readText,
      smokeFiles,
      paths: () => (gitOk('ls-files', '-z', '--cached', '--others', '--exclude-standard') ?? '').split('\0').filter((f) => f && existsSync(f)),
    }),
    ...orphaned,
    ...guardLoosenings({ gitOk, base, readText, write }),
  ], readText(standalone ? '.cairvio/loosened-ok.json' : OK_FILE));
}

/** The steps, from what the gate already knows: the config, git, the base commit, the code files, the docs. */
export function policySteps({ config, git, gitOk, base, files, isTest, matchesAny, readText, docTexts, phase, advise = () => {} }) {
  return [
  ['loosened', () => {
    // a rule bent to fit the code, an exception accepted into the baseline, or a smoke walk deleted/weakened is the owner's call (lib/loosened.mjs)
    const lines = unacceptedLoosenings({ config, gitOk, base, readText, write: (p, t) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); } });
    if (standalone && lines.length) return { ok: false, out: `${lines.join('\n')}\nThe code rules got looser in this change. That is the owner's call: restore the prior rules or baseline, or tell the owner what you would loosen and why. They accept it with cairvio gate --ok-loosened in their own terminal.` };
    return lines.length ? { ok: false, out: inMode`${lines.join('\n')}\nThe code rules got looser in this change. That is the owner's call, as workflow/levels.json is: put the code where the rule wants it, or tell the owner what you would loosen and why. They accept it with npm run gate -- --ok-loosened in their own terminal.` }
      : { ok: true, note: 'no rule loosened' };
  }],
  ['spikes', () => {
    // a spike's code is thrown away (node workflow/scripts/session.mjs --drop spike-<topic>); what it taught is in docs/decisions/
    if (/^spike-/.test(gitOk('branch', '--show-current') ?? '')) return { ok: true, note: 'a spike: its code never lands' };
    const kept = git('ls-files', '--cached', '--others', '--exclude-standard', '--', 'spikes').split('\n').filter(Boolean);
    return kept.length ? { ok: false, out: `${kept.slice(0, 5).join(', ')}${kept.length > 5 ? ` and ${kept.length - 5} more` : ''}: spike code outside a spike session. A spike is thrown away; build the idea properly from a card (its decision note says what it proved).` } : { ok: true };
  }],
  heldStep('.'),
  decidedStep('.'),
  existsSync('Dockerfile') && ['image', () => {
    // the image holds only what runs, as a user who is not root, from a pinned base; no secret in its history
    const p = imageProblems(readText('Dockerfile'), existsSync('.dockerignore') ? readText('.dockerignore') : null);
    return p.length ? { ok: false, out: `${p.join('\n')}\nThe rules and why: docs/run/INFRA.md, *Container images*.` } : { ok: true };
  }],
  (Array.isArray(config.security?.egress) || config.security?.ipRules?.length) && ['network', () => {
    // every outside host the code calls is on the allowlist; every IP rule is a real range with a reason and an end date
    const code = new Map([...files].filter(([f]) => !isTest(f) && matchesAny(f, config.settings?.include ?? ['src/**'])));
    const p = [...(Array.isArray(config.security.egress) ? unlistedEgress(code, config.security.egress) : []),
      ...ipRuleProblems(config.security.ipRules).filter((x) => !/^ended on/.test(x.what)).map((x) => `${x.where} ${x.what}`)];
    return p.length ? { ok: false, out: p.join('\n') } : { ok: true, note: Array.isArray(config.security.egress) ? `${config.security.egress.length} hosts allowed out` : '' };
  }],
  forOthers(config) && ['licences', () => {
    // every outside host and data file is on the licences list, and each one may be used in a product for others (lib/licences.mjs)
    const paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((f) => f && existsSync(f)); // -z: a name with ÃƒÂ© is not quoted
    const v = licenceVerdict({ licences: config.licences, ...licenceInputs({ paths, read: readText, isCode: (f) => files.has(f), isTest, insideOf }), matches: matchesAny, phase });
    for (const line of v.advise) advise(`advice: licences: ${line}`);
    const why = existsSync('workflow/guides/LICENCES.md') ? inMode`workflow/guides/LICENCES.md says how to check a licence and what to do when it does not` : inMode`workflow/tools/README.md, *licences*, says what it checks`;
    return v.fail.length ? { ok: false, out: inMode`${v.fail.join('\n')}\nOther people use this app, so everything it is built on must allow that: ${why}. npm run licences lists it; -- --draft adds the entries to fill in.` } : { ok: true, note: v.note };
  }],
  assetsStep({ limits: config.assets, git, gitOk, base, advise }),
  config.sensitive?.paths?.length && ['signoff', () => {
    // a change to money, health, legal or personal-data files needs a person's sign-off for this exact version (npm run signoff)
    const all = [...git('diff', '--name-only', base).split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')].filter(Boolean);
    // each row is signed with a signer's private key and checked here with the public keys in SIGNERS.md as they are on main: where
    // the branch left it, and the local main itself, so the first signer counts once committed there, before any push (a key the
    // change adds counts only when one of those endorsed it); the same on every computer and on CI
    const onMain = [gitOk('show', `${base}:${SIGNERS}`), gitOk('show', `${MAIN}:${SIGNERS}`)].filter(Boolean).join('\n');
    const verdictWith = (baseSigners) => signoffVerdict({
      changed: all, paths: config.sensitive.paths, matches: matchesAny, read: (f) => readText(f) ?? undefined,
      signoffs: readText(SIGNOFFS), baseSigners, signers: readText(SIGNERS),
    });
    const v = verdictWith(onMain);
    if (!v.ok) return { ok: false, out: v.line };
    // the local main is trusted for convenience; GitHub checks against what is pushed, so say when only the local one signs it
    const pushed = gitOk('show', `${base}:${SIGNERS}`);
    const localOnly = v.files.length && !verdictWith(pushed).ok;
    // an entry that covers no file guards nothing (a typing mistake, or code that is not written yet): said on every run, never silent
    const dead = deadPaths(config.sensitive.paths, [...git('ls-files', '--cached', '--others', '--exclude-standard').split('\n'), ...all].filter(Boolean), matchesAny);
    // while prototyping the list may name code that is not written yet; once people depend on the product, a guard that guards nothing stops the gate
    if (dead.length && phase && phase !== 'prototype') return { ok: false, out: `sensitive.paths names ${dead.join(', ')}, which cover${dead.length === 1 ? 's' : ''} no file, so a change there would pass with no sign-off (phase ${phase}). Write the folder as it is in the project (src/accounts/ covers every file under it), or take the entry out of ${fileFor('sensitive')}.` };
    const deadNote = dead.length ? `sensitive.paths: ${dead.join(', ')} cover${dead.length === 1 ? 's' : ''} no file, so nothing there is guarded (a folder is written as src/accounts/; fix it or take it out of ${fileFor('sensitive')})` : '';
    const signedNote = v.files.length ? `${v.files.length} signed${localOnly ? ` (by a signer only on the local main: push ${SIGNERS} first, or GitHub's check refuses it)` : ''}` : '';
    return { ok: true, note: [signedNote, deadNote].filter(Boolean).join('; ') };
  }],
  config.data?.migrations?.length && ['migrations', () => {
    // a migration that was there before this change has run somewhere: it is never edited, renamed or deleted (workflow/guides/DATA.md)
    const hit = editedMigrations(gitOk('diff', '--name-status', '-M', base) ?? '', config.data.migrations, matchesAny);
    return hit.length ? { ok: false, out: inMode`${hit.map((m) => `${m.file} is a migration that was ${m.how}`).join('\n')}\nA migration that has run is never changed: put it back and write a new one (workflow/guides/DATA.md, *Migrations*).` } : { ok: true };
  }],
  ['covers', () => {
    // a doc that names what it covers (<!-- covers: infra/** -->) changes with it, or the spec or a commit says why not
    const changes = parseNameStatus(gitOk('diff', '--name-status', '-M', base) ?? '', git('ls-files', '--others', '--exclude-standard').split('\n'));
    const specDir = standalone?.specDir ?? 'workflow/specs';
    const specs = existsSync(specDir) ? readdirSync(specDir).filter((f) => f.endsWith('.md')).map((f) => readFileSync(`${specDir}/${f}`, 'utf8')).join('\n') : '';
    // (a tree as the base, the ship pass --finish passes, has no history: the commits since main then)
    const waivers = `${specs}\n${gitOk('log', `${base}..HEAD`, '--format=%B') ?? gitOk('log', `${MAIN}..HEAD`, '--format=%B') ?? ''}`;
    const stale = staleDocs({ docs: docTexts, changes, matches: matchesAny, waivers, ignore: [config.map?.out, config.map?.infraOut ?? 'docs/run/INFRA-MAP.md', config.baseline].filter(Boolean) });
    if (stale.length) return { ok: false, out: `${stale.map((s) => `${s.doc} covers ${s.files.slice(0, 5).join(', ')}${s.files.length > 5 ? ` and ${s.files.length - 5} more` : ''}, which changed; the doc did not`).join('\n')}\nUpdate the doc in the same change. If it truly needs nothing, write in the spec (or the commit body) one line: "Docs: no change to <doc> (<why>)".` };
    return { ok: true };
  }],
  ['ai', () => {
    // every model call goes through the one wrapper file, where the guards live (workflow/guides/AI-SECURITY.md)
    const code = new Map([...files].filter(([f]) => !isTest(f)));
    const p = aiProblems(code, config.ai?.wrapper, fileFor('ai'));
    return p.length ? { ok: false, out: p.join('\n') } : { ok: true, note: config.ai?.wrapper ? `models only through ${config.ai.wrapper}` : '' };
  }],
  ];
}
