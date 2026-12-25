import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ownersHint } from '../src/engine/owners';
import { OWNERS_RULES } from '../../src/owners.mjs';

it('tells an agent to leave the owner’s data alone, where the rules of the project don’t yet', () => {
  const p = mkdtempSync(join(tmpdir(), 'owners-'));
  expect(ownersHint(p)).toContain('DATA_DIR');
  writeFileSync(join(p, 'CLAUDE.md'), OWNERS_RULES.join('\n'));
  expect(ownersHint(p)).toBe('');
});
