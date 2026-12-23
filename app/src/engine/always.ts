import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rewriteJson } from '../../../payload/workflow/tools/lib/jsonlayout.mjs';

/**
 * What the person allowed for good with "Yes, and don't ask again". Claude keeps it in the project itself, also for a session that
 * works in a folder of its own, in a file that only counts on this computer, and reads it again as soon as it changes: what is taken back here asks again in the same session.
 */
const file = (folder: string) => join(folder, '.claude', 'settings.local.json');
type Kept = { permissions?: { allow?: unknown } & Record<string, unknown> } & Record<string, unknown>;
function read(folder: string): { text: string; kept: Kept; allow: string[] } | null {
  const path = file(folder);
  if (!existsSync(path)) return null;
  try {
    const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, ''), kept = JSON.parse(text) as Kept, allow = kept?.permissions?.allow;
    return { text, kept, allow: Array.isArray(allow) ? allow.filter((r): r is string => typeof r === 'string') : [] };
  } catch { return null; }
}

export const alwaysAllowed = (folder: string): string[] => [...new Set(read(folder)?.allow ?? [])];

export function takeBack(folder: string, rule: string): string[] {
  const now = read(folder);
  if (!now) throw Error('The file with what you allowed can’t be read. Nothing was changed.');
  if (now.allow.includes(rule)) {
    const { kept } = now, path = file(folder);
    writeFileSync(`${path}.next`, rewriteJson(now.text, { ...kept, permissions: { ...kept.permissions, allow: (kept.permissions!.allow as unknown[]).filter((r) => r !== rule) } }));
    renameSync(`${path}.next`, path);
  }
  return alwaysAllowed(folder);
}
