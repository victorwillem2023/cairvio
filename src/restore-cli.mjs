// `cairvio restore`: detects unfinished operations and restores files, permissions and Git settings.
import { readLatestManifest, restoreLatest } from './engine.mjs';

export function runRestoreCli(args, context) {
  if (!context.worktreeRoot) {
    throw Error('Select a Git worktree with --project or run cairvio restore inside one.');
  }
  let dryRun = false;
  let statusOnly = false;
  let json = false;
  for (const a of args) {
    if (a === '--dry-run') dryRun = true;
    else if (a === '--status') statusOnly = true;
    else if (a === '--json') json = true;
    else throw Error('Unsupported restore option: ' + a + '. Usage: cairvio restore [--dry-run | --status] [--json]');
  }
  if (dryRun && statusOnly) throw Error('Cannot combine --dry-run and --status.');

  if (statusOnly) {
    const found = readLatestManifest(context.home, context.worktreeRoot);
    const out = found
      ? { available: true, status: found.manifest.status, command: found.manifest.command, id: found.manifest.id, entries: found.manifest.entries.length }
      : { available: false };
    if (json) return console.log(JSON.stringify(out, null, 2));
    if (!found) return console.log('No recovery backup pending for this worktree.');
    console.log(`Recovery backup available: ${found.manifest.command} (${found.manifest.status}, ${found.manifest.entries.length} entries)`);
    return;
  }

  const res = restoreLatest({ worktreeRoot: context.worktreeRoot, home: context.home, dryRun });
  if (json) return console.log(JSON.stringify(res, null, 2));
  if (dryRun) {
    console.log(`Would restore ${res.count} change${res.count === 1 ? '' : 's'} from "${res.command}" (${res.status}):`);
    for (const e of res.entries) console.log('  ' + (e.kind === 'git-config' ? `git config ${e.key}` : e.path));
    return;
  }
  console.log(`Restored ${res.count} change${res.count === 1 ? '' : 's'} from "${res.command}".`);
}
