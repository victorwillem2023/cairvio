import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { alwaysAllowed, takeBack } from '../src/engine/always';
import { ownLooks } from '../src/engine/reads';
import { ruleSays } from '../src/shared/allowed';

const folderWith = (text?: string) => {
  const folder = mkdtempSync(join(tmpdir(), 'always-'));
  if (text !== undefined) { mkdirSync(join(folder, '.claude')); writeFileSync(join(folder, '.claude/settings.local.json'), text); }
  return folder;
};

describe('what the person allowed for good', () => {
  it('is read from the project, and one is taken back without touching the rest', () => {
    const text = JSON.stringify({ model: 'x', permissions: { allow: ['Bash(npm test *)', 'WebFetch(domain:a.com)'], deny: ['Bash(rm *)'] }, env: { A: '1' } }, null, 4) + '\n';
    const folder = folderWith(text);
    expect(alwaysAllowed(folder)).toEqual(['Bash(npm test *)', 'WebFetch(domain:a.com)']);
    expect(takeBack(folder, 'Bash(npm test *)')).toEqual(['WebFetch(domain:a.com)']);
    expect(JSON.parse(readFileSync(join(folder, '.claude/settings.local.json'), 'utf8'))).toEqual({ model: 'x', permissions: { allow: ['WebFetch(domain:a.com)'], deny: ['Bash(rm *)'] }, env: { A: '1' } });
    // one that is gone already changes nothing
    expect(takeBack(folder, 'Bash(npm test *)')).toEqual(['WebFetch(domain:a.com)']);
  });

  it('is nothing without a file, and a broken file stays as it is', () => {
    expect(alwaysAllowed(folderWith())).toEqual([]);
    const broken = folderWith('{ "permissions": ');
    expect(alwaysAllowed(broken)).toEqual([]);
    expect(() => takeBack(broken, 'x')).toThrow('Nothing was changed');
    expect(readFileSync(join(broken, '.claude/settings.local.json'), 'utf8')).toBe('{ "permissions": ');
  });

  it('is said in words', () => {
    expect(ruleSays('Bash(cairvio arch *)')).toEqual({ say: 'Run', code: 'cairvio arch …' });
    expect(ruleSays('Bash(npm run test:*)')).toEqual({ say: 'Run', code: 'npm run test …' });
    expect(ruleSays('PowerShell(*)')).toEqual({ say: 'Run any command' });
    expect(ruleSays('WebFetch(domain:a.com)')).toEqual({ say: 'Open', code: 'a.com' });
    expect(ruleSays('mcp__maps__find_route')).toEqual({ say: 'Use', code: 'find route of maps' });
    expect(ruleSays('Monitor')).toEqual({ say: 'Use', code: 'Monitor' });
  });
});

describe('Cairvio’s own commands that only look', () => {
  it('never hold a form that can write', () => {
    for (const rule of ownLooks()) expect(rule).not.toMatch(/arch \*|board .*\*|phase \*|config \*|skill \*|--approve|--propose |commit|push|ship|gate/);
  });
});
