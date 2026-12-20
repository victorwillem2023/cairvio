#!/usr/bin/env node
// The style-drift check: the values a change adds to the stylesheets and pages under src that are outside the project's style
// (the tokens file and docs/STYLE.md), each with its file and line, and the token when one already holds it. The ui module's
// workflow/scripts/look.mjs --drift does the work; without the ui module there is no style to hold to, and it passes.
// A `checks` entry of the gate when stylesheets or pages change; it advises in a prototype and a pilot and fails in production.
//   node workflow/tools/drift.mjs [--base <commit>]   (--base: compare with that commit, not where the branch left main)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { standalone } from './lib/standalone.mjs';

const look = standalone
  ? (standalone.modules?.includes('ui') ? join(standalone.runtimeRoot, 'modules/ui/payload/workflow/scripts/look.mjs') : '')
  : 'workflow/scripts/look.mjs';
if (!look || !existsSync(look)) {
  console.log('style drift: no ui module, so no style to hold the change to');
} else {
  const r = spawnSync(process.execPath, [look, '--drift', ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
}
