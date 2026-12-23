import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { proofFiles, withoutPictures } from '../../payload/workflow/tools/lib/proof.mjs';
import { keepProof, proofFor, proofOf, proofPage, type Proof } from '../src/engine/proof';
import { Proofs } from '../src/main/proof';
import type { SessionView, TryTest } from '../src/shared/types';

const JPG = 'data:image/jpeg;base64,AAAA';
const test: TryTest = { name: 'Bruges shows', page: '/', steps: [{ do: 'press', on: 'Bruges', say: 'Press Bruges' }, { do: 'see', on: 'Five routes', say: 'Five routes show' }], run: { state: 'good', steps: 2 } };
const proof = (more: Partial<Proof> = {}): Proof => ({
  title: 'Five routes', changes: [{ topic: 'routes', tree: 'abcdef0123456789', code: 'one' }],
  promises: [
    { id: 'a', say: 'Five routes show', stage: 'proven', proof: [{ by: 'film', test: 0, of: test }] },
    { id: 'b', say: 'The best one stands on top', stage: 'built', proof: [] },
  ],
  examples: [{ input: 'Bruges', topic: 'routes', file: 'a.ts', fn: 'f', args: '[]', ran: { is: 'unknown', why: 'It never answered' } }],
  checks: [{ name: 'tests', label: 'Tests', state: 'ok' }], lines: [], tests: [test], ...more,
});
const view = (more: Partial<SessionView> = {}) => ({
  id: 's', project: '/p', title: 'T', items: [], verdict: { state: 'good', look: 0, lines: [] }, changes: [{ topic: 'routes', tree: 't', code: 'one' }], ...more,
}) as unknown as SessionView;
const repo = () => { const dir = mkdtempSync(join(tmpdir(), 'cairvio-proof-')); execFileSync('git', ['init', '-q', dir]); return dir; };

describe('the proof page', () => {
  it('never shows as proven what nothing shows', () => {
    const page = proofPage(proof(), [[JPG, JPG]], new Date(0));
    expect(page).toContain('1 of 2 promises proven');
    expect(page).toContain('<b class="open">Built, nothing shows it yet</b> The best one stands on top');
    expect(page).toContain('<b class="open">Couldn’t be checked</b><small>It never answered</small>');
    expect(page).toContain('abcdef012345');
  });

  it('says of a change that only the owner can judge whether they did', () => {
    const of = { ...proof().examples[0]!, ran: { is: 'changed' as const, before: { say: 'three' }, after: { say: 'four' } } };
    expect(proofPage(proof({ examples: [of] }), [], new Date(0))).toContain('<b class="look">Changed, and the owner hasn’t judged it yet</b>');
    expect(proofPage(proof({ examples: [{ ...of, choice: 'keep' }] }), [], new Date(0))).toContain('<b class="open">Changed, and the owner keeps it</b>');
  });

  it('takes words of the project as words, and leaves out keys, addresses and places on this computer', () => {
    const say = `<script>x</script> ${homedir()}/a C:\\Users\\victo\\b C:/Users/Jan Smit/app/x.ts D:\\klant\\a.ts /var/folders/x1/a me@example.com`;
    const page = proofPage(proof({ title: say, checks: [{ name: 'k', label: `ghp_${'a'.repeat(36)} not a secret`, state: 'failed' }] }), [['data:image/jpeg;base64,A" onload="x', JPG]], new Date(0));
    for (const bad of ['<script', homedir() + '/a', 'victo', 'Smit', 'klant', 'folders', 'me@example', 'ghp_', 'onload']) expect(page).not.toContain(bad);
  });

  it('doesn’t call a check passed that ran on older code', () => {
    const page = proofPage(proof({ stale: true, checks: [{ name: 'tests', label: 'Tests', state: 'ok' }, { name: 'size', label: 'Size', state: 'failed' }] }), [], new Date(0));
    expect(page).toContain('<b class="open">Passed on older code</b> Tests');
  });

  it('doesn’t wait for whether the tests notice broken code', () => {
    const busy = { id: 'guards' as const, tone: 'busy' as const, say: 'Breaking' }, checks = { id: 'checks' as const, tone: 'good' as const, say: 'ok' };
    expect(proofOf(view({ verdict: { state: 'busy', look: 0, lines: [checks, busy] } }))?.lines).toEqual([checks]);
    expect(proofOf(view({ verdict: { state: 'busy', look: 0, lines: [{ ...checks, tone: 'busy' }, busy] } }))).toBeNull();
  });

  it('can go without its pictures', () => {
    const page = proofPage(proof(), [[JPG, JPG]], new Date(0));
    expect(page.split('<img').length).toBe(3);
    const light = withoutPictures(page);
    expect(light).not.toContain('<img');
    expect(light).toContain('Five routes show');
    expect(light.trimEnd().endsWith('</html>')).toBe(true);
  });

  it('waits until everything has been looked at', () => {
    expect(proofOf(view())).not.toBeNull();
    expect(proofOf(view({ verdict: { state: 'busy', look: 0, lines: [] } }))).toBeNull();
    expect(proofOf(view({ replayed: 'busy' }))).toBeNull();
    expect(proofOf(view({ promised: { rows: [], now: 'reading', open: true } }))).toBeNull();
    expect(proofOf(view({ changes: [] }))).toBeNull();
  });

  it('is kept in git’s own folder, and says when the code changed after it', async () => {
    const dir = repo();
    await keepProof(dir, proof(), [[JPG]]);
    expect(execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' })).toBe('');
    const page = (await proofFor(dir, { topic: 'routes', code: 'one' }))!;
    expect(readFileSync(page, 'utf8')).not.toContain('older code');
    for (const now of [{ code: 'two' }, { code: 'one', tests: 'changed' }]) expect(readFileSync((await proofFor(dir, { topic: 'routes', ...now }))!, 'utf8')).toContain('about older code');
    expect(readFileSync(page, 'utf8')).not.toContain('older code');
    expect(await proofFor(dir, { topic: 'other', code: 'one' })).toBeNull();
    expect(await proofFor(dir, { topic: '../x', code: 'one' })).toBeNull();
  });

  it('keeps its pictures when the same proof comes again after a new start', async () => {
    const dir = repo(), now = { topic: 'routes', code: 'one' };
    await keepProof(dir, proof(), [[JPG]]);
    await keepProof(dir, proof(), [[]]);
    expect(readFileSync((await proofFor(dir, now))!, 'utf8')).toContain('<img');
    await keepProof(dir, proof({ stale: true }), [[]]);
    expect(readFileSync((await proofFor(dir, now))!, 'utf8')).not.toContain('<img');
  });

  it('is made by itself after a hand-over, and again only when more is known', async () => {
    const dir = repo();
    let now = view({ project: dir });
    const pictures = vi.fn(async () => [JPG]);
    const proofs = new Proofs(() => now, pictures);
    proofs.seen(now);
    const info = { project: dir, changes: now.changes } as unknown as SessionView;
    const page = (await proofs.page('s', info))!;
    expect(existsSync(page)).toBe(true);
    writeFileSync(page, 'mine');
    proofs.seen(now);
    await proofs.page('s', info);
    expect(readFileSync(page, 'utf8')).toBe('mine');
    now = view({ project: dir, trying: { tests: [test] } });
    proofs.seen(now);
    await proofs.page('s', info);
    expect(readFileSync(page, 'utf8')).toContain(JPG);
    // a yes that comes before the page was made doesn't lose what was found
    const said = view({ project: dir, title: 'Seen last', trying: { tests: [test] } });
    now = view({ project: dir, verdict: undefined as never });
    proofs.seen(said);
    expect(readFileSync((await proofs.page('s', info))!, 'utf8')).toContain('Seen last');
    // the work is on main, and the page stays
    now = view({ project: dir, verdict: undefined as never });
    proofs.seen(now);
    expect(await proofs.page('s', info)).toBe(page);
    expect(page).toBe(proofFiles(join(dir, '.git'), 'routes').page);
  });
});
