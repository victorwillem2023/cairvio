import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { learnedOf, linesUnder, weeksOf } from '../src/engine/learned';
import { coloursOf, looksOf, tasteLines } from '../src/engine/taste';
import { versionsIn } from '../src/renderer/versions';

vi.setConfig({ testTimeout: 60_000 });
const DAY = 86_400_000;
function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
  const git = (args: string[], env = {}) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });
  git(['init', '-q', '-b', 'main']);
  return (files: Record<string, string>, days: number, name = 'x') => {
    for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
    const on = new Date(Date.now() - days * DAY).toISOString();
    git(['add', '-A']);
    git(['commit', '-qm', name], { GIT_AUTHOR_DATE: on, GIT_COMMITTER_DATE: on });
    return dir;
  };
}
const css = (path: string, more = '') => `:root {\n  --page: #fff;\n  --path: ${path};${more}\n  --gap: 12px;\n}\n@media (prefers-color-scheme: dark) {\n  :root { --page: #111; }\n}\n`;
const style = (...lines: string[]) => `# Style\n\n## Taste lines\nOne per pick, newest last: date · board · pick · what it teaches.\n${lines.map((l) => `- ${l}\n`).join('')}`;

describe('the taste of a project', () => {
  it('reads colours by day and by night, also where the night is a setting of the computer', () => {
    expect(coloursOf(css('#080'))).toEqual([{ name: 'page', day: '#fff', night: '#111' }, { name: 'path', day: '#080' }]);
    expect(coloursOf(':root { --a: #fff } :root[data-theme="dark"] { --a: #000 }')).toEqual([{ name: 'a', day: '#fff', night: '#000' }]);
  });
  it('reads the taste lines, and not the words that explain them', () => {
    expect(tasteLines(style('2026-12-01 · board 4 sign · the **tall** one · a sign\n  stands out', 'no date · x', '<date> · y'))).toEqual([{ at: '2026-12-01', pick: 'the tall one', teaches: 'a sign stands out' }]);
    expect(tasteLines(style('2026-12-01 · a · b · one\n  two').replaceAll('\n', '\r\n'))).toMatchObject([{ teaches: 'one two' }]);
    expect(tasteLines('# Style\n')).toEqual([]);
  });
  it('walks through the versions, and leaves out a change that has nothing to do with the look', async () => {
    const put = repo();
    put({ 'src/web/styles.css': css('#00f'), 'docs/STYLE.md': style('2026-11-01 · a · calm · quiet colours') }, 40, 'feat: the first look');
    put({ 'src/web/styles.css': `${css('#00f')}.x { padding: 3px; }\n` }, 30, 'fix: a gap');
    const dir = put({ 'src/web/styles.css': css('#080', '\n  --sign: #fc0;'), 'docs/STYLE.md': style('2026-11-01 · a · calm · quiet colours', '2026-12-01 · b · the sign · the best one gets a sign') }, 10, 'feat(web): a sign (#12)');
    expect(await looksOf(dir)).toMatchObject([
      { name: 'The first look', changed: [], taught: ['quiet colours'] },
      { name: 'A sign', changed: ['path', 'sign'], taught: ['the best one gets a sign'], colours: [{ name: 'page' }, { name: 'path', day: '#080' }, { name: 'sign' }] },
    ]);
  });
  it('follows a style sheet that was cut up', async () => {
    const put = repo();
    put({ 'src/web/styles.css': css('#00f') }, 40, 'feat: the first look');
    put({ 'src/web/styles.css': '', 'src/web/css/base.css': css('#00f') }, 20, 'refactor: cut up');
    const dir = put({ 'src/web/css/base.css': css('#080') }, 10, 'feat: green');
    expect((await looksOf(dir)).map((l) => [l.name, l.changed])).toEqual([['The first look', []], ['Green', ['path']]]);
  });
  it('reads main also when it is called master and another branch is open, with the line ends of Windows', async () => {
    const put = repo();
    const dir = put({ 'docs/STYLE.md': '# S\r\n\r\n## Taste lines\r\n- 2026-11-01 · a · calm · quiet\r\n  colours\r\n' }, 5, 'feat: a look');
    execFileSync('git', ['branch', '-m', 'main', 'master'], { cwd: dir });
    execFileSync('git', ['switch', '-qc', 'try-out'], { cwd: dir });
    put({ 'docs/STYLE.md': style('2026-12-01 · b · loud · red') }, 1, 'feat: not on main yet');
    expect(await looksOf(dir)).toMatchObject([{ name: 'A look', taught: ['quiet colours'] }]);
  });
  it('has none in a project without a style', async () => { expect(await looksOf(repo()({ 'a.ts': '1' }, 1))).toEqual([]); });
});

describe('what it learned', () => {
  it('takes the rules from where a lesson puts them, and leaves out what still has to be filled in', async () => {
    const put = repo();
    const dir = put({
      'CLAUDE.md': "# X\n\n## Other\n- not this\n\n## This project's own rules\nOne line each.\n- Always **kilometres**,\n  never miles.\n- <your rule>\n\n## After\n- nor this\n",
      'src/web/CLAUDE.md': '## Rules here\n1. Big buttons.\n', '.claude/project/ship.md': '- After step 3, tell the group.\n', '.claude/project/README.md': '- no\n', 'docs/STYLE.md': style('2026-11-01 · a · calm · quiet colours'),
    }, 2);
    expect(await learnedOf(dir)).toMatchObject({
      taste: [{ teaches: 'quiet colours' }], weeks: null, busy: [],
      rules: expect.arrayContaining([{ text: 'Always kilometres, never miles.', when: null, own: true }, { text: 'After step 3, tell the group.', when: 'Put finished work on main', own: true }, { text: 'Big buttons.', when: 'Work on Web', own: false }]),
    });
    expect((await learnedOf(dir)).rules).toHaveLength(3);
    expect(linesUnder('', 'Rules here')).toEqual([]);
  });
  it('counts new work and repairs, and stays quiet when the commits don’t say', () => {
    const now = Date.now();
    const at = (days: number, subject: string) => ({ at: now - days * DAY, subject });
    const weeks = weeksOf([at(1, 'feat: a'), at(2, 'fix(web): b'), at(3, 'docs: c'), at(20, 'feat!: d'), at(400, 'feat: e')], now)!;
    expect(weeks).toHaveLength(12);
    expect(weeks.at(-1)).toMatchObject({ made: 1, repaired: 1 });
    expect(weeks.at(-3)).toMatchObject({ made: 1, repaired: 0 });
    expect(weeksOf([1, 2, 3, 4, 5].map((d) => at(d, 'some work')), now)).toBeNull();
  });
  it('says which file changes most', async () => {
    const put = repo();
    let dir = '';
    for (let i = 0; i < 6; i++) dir = put({ 'src/a.ts': `${i}`, 'docs/a.md': `${i}`, ...(i < 2 ? { 'src/b.ts': `${i}` } : {}) }, 10 - i, 'feat: x');
    expect((await learnedOf(dir)).busy).toEqual([{ name: 'A', file: 'src/a.ts', times: 6 }]);
  });
});

describe('versions in the collection', () => {
  it('puts pictures and plans with the same name behind each other, but not two that are only called a screenshot', () => {
    const t = (id: string, name: string, kind: 'picture' | 'plan' | 'page' = 'picture') => ({ id, name, kind });
    expect(versionsIn([t('1', 'Route list'), t('2', 'Screenshot'), t('3', 'route list'), t('4', 'Screenshot 2'), t('5', 'Route list', 'plan'), t('6', 'Screenshot'), t('7', 'before bruges'), t('8', 'after bruges')]).map((g) => g.map((x) => x.id))).toEqual([['1', '3'], ['2'], ['4'], ['5'], ['6'], ['7', '8']]);
  });
});
