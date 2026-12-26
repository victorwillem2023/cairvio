// `cairvio update --to VERSION`: previews changes, prepares the target runtime first, switches the pin,
// and runs `sync` with the new runtime (rolling back on failure and merging backups for one-step restore).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyPlan, buildPlan, combineManifests, formatPlan, readLatestManifest, restoreLatest } from './engine.mjs';
import { findHandEditedManagedBlocks } from './glue.mjs';
import { version as bundledVersion } from './project.mjs';
import { installVersion } from './setup.mjs';
import { isExactVersion, isInstalledVersion, resolveRuntime } from './versions.mjs';

export function runUpdateCli(args, context, project) {
  let targetVersion = null;
  let from = null;
  let sha256 = null;
  let dryRun = false;
  let json = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--dry-run') { dryRun = true; continue; }
    if (a === '--json') { json = true; continue; }
    if (a === '--to') { targetVersion = args[++i]; if (!targetVersion || targetVersion.startsWith('-')) throw Error('--to needs an exact X.Y.Z version'); }
    else if (a === '--from') { from = args[++i]; if (!from || from.startsWith('-')) throw Error('--from needs a tarball or directory'); }
    else if (a === '--sha256') { sha256 = args[++i]; if (!sha256 || sha256.startsWith('-')) throw Error('--sha256 needs a hex digest'); }
    else throw Error('Unsupported update option: ' + a);
  }
  if (!targetVersion) throw Error('Usage: cairvio update --to <X.Y.Z> [--from PATH] [--dry-run] [--json]');
  if (!isExactVersion(targetVersion)) {
    throw Error('update --to requires an exact release number (X.Y.Z), got ' + JSON.stringify(targetVersion));
  }

  const cfgPath = join(context.projectRoot, 'cairvio.json');
  const raw = readFileSync(cfgPath, 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed.version === targetVersion) {
    const msg = `Project already pins Cairvio ${targetVersion}.`;
    if (json) console.log(JSON.stringify({ changed: 0, from: parsed.version, to: targetVersion, dryRun }, null, 2));
    else console.log(msg);
    return;
  }

  const nextDoc = { ...parsed, version: targetVersion };
  const plan = buildPlan({
    command: `update ${parsed.version} -> ${targetVersion}`,
    projectRoot: context.projectRoot,
    worktreeRoot: context.worktreeRoot,
    home: context.home,
    operations: [{
      kind: 'write',
      path: 'cairvio.json',
      owner: 'project',
      content: JSON.stringify(nextDoc, null, 2) + '\n',
    }],
  });

  if (dryRun) {
    if (json) console.log(JSON.stringify({ dryRun: true, from: parsed.version, to: targetVersion, changed: plan.entries.filter(e => e.action !== 'noop').length }, null, 2));
    else console.log(formatPlan(plan));
    return;
  }

  // Stop without overwriting if someone edited a managed block by hand.
  const handEdited = findHandEditedManagedBlocks(context.worktreeRoot);
  if (handEdited.length) {
    const details = handEdited.map(e => `--- ${e.path} (${e.blockId}) ---\n${e.content}`).join('\n\n');
    throw Error(`Refusing to overwrite hand-edited managed block(s). Move your edits outside the managed block or run "cairvio sync" first:\n\n${details}`);
  }

  // Refuse to install a new runtime if an unfinished operation is already pending recovery.
  const pending = readLatestManifest(context.home, context.worktreeRoot);
  if (pending?.manifest.status === 'in_progress') {
    throw Error(`An unfinished Cairvio "${pending.manifest.command}" operation was detected. Run "cairvio restore" before updating.`);
  }

  // Prepare the target runtime BEFORE switching the pin (keeping the prior runtime intact for rollback).
  if (targetVersion !== bundledVersion && !isInstalledVersion(context.home, targetVersion)) {
    installVersion({ home: context.home, targetVersion, from, sha256 });
  }
  const resolved = resolveRuntime({
    pinnedVersion: targetVersion,
    bundledVersion,
    bundledRoot: context.runtimeRoot,
    home: context.home,
  });

  const applied = applyPlan(plan);

  // Run `sync` with the NEW version's runtime so integrations match targetVersion.
  const syncRun = spawnSync(process.execPath, [resolved.bin, '--project', context.projectRoot, 'sync'], {
    cwd: context.worktreeRoot,
    env: { ...process.env, CAIRVIO_HOME: context.home, CAIRVIO_DISPATCHED: targetVersion },
    encoding: 'utf8',
    windowsHide: true,
  });

  if (syncRun.status !== 0) {
    const latestAfterFail = readLatestManifest(context.home, context.worktreeRoot);
    if (latestAfterFail && latestAfterFail.manifest.id !== applied.id && latestAfterFail.manifest.status !== 'restored') {
      try { restoreLatest({ worktreeRoot: context.worktreeRoot, home: context.home }); } catch { /* best effort */ }
    }
    // Put the old pin back
    const rollbackPlan = buildPlan({
      command: `rollback update ${targetVersion} -> ${parsed.version}`,
      projectRoot: context.projectRoot,
      worktreeRoot: context.worktreeRoot,
      home: context.home,
      operations: [{ kind: 'write', path: 'cairvio.json', owner: 'project', content: raw }],
    });
    applyPlan(rollbackPlan);
    const out = ((syncRun.stderr || '') + (syncRun.stdout || '')).trim();
    throw Error(`Sync with Cairvio ${targetVersion} failed; restored pin to ${parsed.version}.\n${out}`);
  }

  // Combine pin + sync backups so a single `cairvio restore` undoes both.
  const latestAfterSync = readLatestManifest(context.home, context.worktreeRoot);
  if (applied.manifestPath && latestAfterSync && latestAfterSync.manifest.id !== applied.id) {
    combineManifests({
      home: context.home,
      worktreeRoot: context.worktreeRoot,
      firstManifestPath: applied.manifestPath,
      secondManifestPath: latestAfterSync.path,
      command: plan.command,
    });
  }

  if (json) {
    console.log(JSON.stringify({ dryRun: false, from: parsed.version, to: targetVersion, changed: applied.changed, backupId: latestAfterSync?.manifest.id ?? applied.id }, null, 2));
  } else {
    console.log(`Updated Cairvio: ${parsed.version} -> ${targetVersion} and synced integrations (prior runtime kept; run "cairvio restore" to roll back).`);
    const game = /^This is a game made in .*$/m.exec(syncRun.stdout ?? '')?.[0];
    if (game) console.log(game);
  }
}
