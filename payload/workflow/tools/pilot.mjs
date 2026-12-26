#!/usr/bin/env node
// Run once after a successful landing crosses 25 distinct cards. Keep the report in local Git metadata.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MAIN } from './lib/branch.mjs';
import { shippedFile, shippedRecords } from './lib/codestate.mjs';
import { recordsText } from './lib/shipped.mjs';
import { pilotReport, qualityLines } from './lib/qualitytrends.mjs';
import { standalone } from './lib/standalone.mjs';

const pathOf = root => join(dirname(shippedFile(root)),'workflow-quality-pilot.txt');
export function savePilot(root, records) {
  const path = pathOf(root);
  if (existsSync(path)) return false;
  const report = pilotReport(records);
  if (!report) return false;
  writeFileSync(path,report + '\n',{flag:'wx'});
  console.log(report + '\nSaved in ' + path);
  return true;
}

function healthSnapshot(cwd) {
  const args = standalone?.cliBin ? [standalone.cliBin, 'health', '--snapshot'] : ['workflow/tools/health.mjs', '--snapshot'];
  return JSON.parse(execFileSync(process.execPath, args, {
    cwd, windowsHide: true, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  }));
}
// The landed commit is on the main branch; the main folder may be checked out on another branch or detached.
function snapshotOf(root) {
  const branch = execFileSync('git',['branch','--show-current'],{cwd:root,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
  if (branch === MAIN) return healthSnapshot(root);
  const base = mkdtempSync(join(tmpdir(),'kit-landed-')), tmp = join(base,'tree');
  try {
    execFileSync('git',['worktree','add','--detach','--quiet',tmp,MAIN],{cwd:root,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']});
    return healthSnapshot(tmp);
  } finally {
    try { execFileSync('git',['worktree','remove','--force',tmp],{cwd:root,windowsHide:true,stdio:'ignore'}); } catch { /* removed below */ }
    try { rmSync(base,{recursive:true,force:true,maxRetries:5}); } catch { /* temp cleanup */ }
  }
}

export function landed(root, topic, partial) {
  if (partial) return;
  try {
    let snapshot;
    try {
      snapshot = snapshotOf(root);
    } catch { console.warn('Structural snapshot unavailable for ' + topic); }
    const records = shippedRecords(root);
    const record = records.findLast(r => r.topic === topic);
    if (!record?.quality) throw Error('missing shipment record for ' + topic);
    if (!record.quality.landed) {
      record.quality.landed = new Date().toISOString();
      record.quality.snapshot = snapshot;
      const file = shippedFile(root), tmp = file + '.' + process.pid;
      writeFileSync(tmp, recordsText(records));
      renameSync(tmp,file);
    }
    if (!savePilot(root,records)) console.log(qualityLines(records)[0]);
  } catch (e) { console.warn('Quality evaluation incomplete: ' + e.message); }
}

const isMain = import.meta.main || (Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href);
if (isMain) {
  const root = process.cwd(), file = pathOf(root);
  if (process.argv.includes('--trends')) console.log(qualityLines(shippedRecords(root)).join('\n'));
  else if (existsSync(file)) console.log(readFileSync(file,'utf8'));
  else if (!savePilot(root,shippedRecords(root))) console.log(qualityLines(shippedRecords(root))[0]);
}
