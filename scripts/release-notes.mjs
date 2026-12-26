#!/usr/bin/env node
// Extracts the release notes section for a Cairvio version from CHANGELOG.md.
//   node scripts/release-notes.mjs [X.Y.Z]
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER_RE = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/;
const HEADING_RE = /^## \[([^\]]+)\](?:\s|$)/;

/** Extracts and trims the body under `## [version]` from Keep a Changelog markdown text. */
export function extractReleaseNotes(changelogText, version) {
  const ver = String(version ?? '').trim();
  if (!SEMVER_RE.test(ver)) throw Error(`Invalid release version: ${ver || '(empty)'}`);
  const lines = String(changelogText ?? '').split(/\r?\n/);
  const start = lines.findIndex((line) => HEADING_RE.exec(line)?.[1] === ver);
  if (start < 0) throw Error(`CHANGELOG.md has no section for version ${ver} (expected "## [${ver}]").`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end).join('\n').trim();
  if (!body) throw Error(`CHANGELOG.md section for version ${ver} is empty.`);
  return body;
}

/** Reads release notes for `version` (or the repository's VERSION file) from CHANGELOG.md. */
export function readReleaseNotes(root = kitRoot, version) {
  const ver = version ?? readFileSync(join(root, 'VERSION'), 'utf8').trim();
  const changelogPath = join(root, 'CHANGELOG.md');
  if (!existsSync(changelogPath)) throw Error(`Missing CHANGELOG.md in ${root}`);
  return { version: ver, notes: extractReleaseNotes(readFileSync(changelogPath, 'utf8'), ver) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const arg = process.argv[2];
    const { notes } = readReleaseNotes(kitRoot, arg);
    process.stdout.write(notes + '\n');
  } catch (err) {
    console.error(`release-notes: ${err.message}`);
    process.exit(1);
  }
}
