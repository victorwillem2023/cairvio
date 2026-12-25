import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OWNERS_RULES, saysOwners } from '../../../src/owners.mjs';

const read = (file: string) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
/** What is the owner's, for an agent whose project has rules from before this was in them. */
export const ownersHint = (project: string): string => (existsSync(project) && !['CLAUDE.md', 'AGENTS.md'].some((f) => saysOwners(read(join(project, f)))) ? `What is the owner's:\n${OWNERS_RULES.join('\n')}` : '');
