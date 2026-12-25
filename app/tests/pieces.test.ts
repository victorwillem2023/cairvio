import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardsHint, pieceOf, piecesWith, toCard } from '../src/engine/chatcards';
import { pieces } from '../src/main/pieces';

const fresh = () => mkdtempSync(join(tmpdir(), 'cairvio pieces '));
const put = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); return file; };
const card = (...tries: unknown[]) => ({ title: 'Start', show: [{ choose: 'The button', from: tries.map((t, i) => ({ name: `Way ${i}`, ...(t === undefined ? {} : { try: t }) })) }], button: 'answer' });
/** A small app with a button and its styles, and the packages of Cairvio itself. */
function app() {
  const dir = fresh();
  put(join(dir, 'src/StartButton.tsx'), "import './button.css'; export const StartButton = ({ hold }: { hold?: boolean }) => <button className=\"start\">{hold ? 'Hold me' : 'Press me'}</button>;");
  put(join(dir, 'src/button.css'), ".start { color: #123456; background: url('./dot.svg'); } .x::after { content: '</style><script>1</script>'; }");
  put(join(dir, 'src/dot.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  put(join(dir, 'tsconfig.json'), '{ "compilerOptions": { "jsx": "react-jsx" } }');
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'dir');
  return dir;
}
const REAL = "import { createRoot } from 'react-dom/client'; import { StartButton } from 'part/src/StartButton'; export default (el: HTMLElement) => createRoot(el).render(<StartButton hold />);";

describe('a small working version on a card', () => {
  it('is a file beside the card, and nothing else', () => {
    const dir = fresh(), made = toCard(card('hold.tsx', join(dir, 'slide.ts')), dir)!;
    expect(made.blocks[0]).toMatchObject({ from: [{ piece: 'hold.tsx' }, { piece: 'slide.ts' }] });
    for (const bad of ['../a.ts', 'a.html', 'https://x.example/a.ts', '/etc/a.ts', 3]) expect(toCard(card('hold.tsx', bad), dir), String(bad)).toBeNull();
    put(join(dir, 'hold.tsx'), ''); put(join(dir, 'other.ts'), ''); symlinkSync(join(dir, 'hold.tsx'), join(dir, 'slide.ts'));
    expect(['hold.tsx', 'slide.ts', 'other.ts'].map((f) => pieceOf(dir, made, f))).toEqual(['hold.tsx', null, null]);
  });
  it('runs the real parts and styles of the project, on a page that reaches nothing', async () => {
    const dir = app(), look = fresh(), all = pieces('cairvio-drawing', fresh());
    put(join(look, 'hold.tsx'), REAL);
    const { page, own } = await all.open(look, 'hold.tsx', dir, dir), r = all.answer(new URL(page).pathname), text = await r.text();
    expect(own).toBe(true);
    expect(text).toContain('Hold me');
    const styles = /<style>([\s\S]*?)<\/style>/.exec(text.slice(text.indexOf('</style>') + 8))![1]!;
    expect(styles.replace(/\s/g, '')).toMatch(/^\.start\{color:#123456;background:url\(["']?data:image\/svg/);
    // two ends of a style and one script, all of them Cairvio's own
    expect([text.match(/<\/style>/g)?.length, text.match(/<\/div><script>/g)?.length]).toEqual([3, 1]);
    const rules = r.headers.get('content-security-policy')!;
    for (const no of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", 'sandbox allow-scripts']) expect(rules).toContain(no);
    expect(rules).not.toMatch(/https?:|allow-same-origin|'self'|script-src[^;]*unsafe-inline|nonce/);
    expect(all.answer('/nothing').status).toBe(404);
    // asked again it is the same page, so nothing that is shown already has to go for it
    for (let i = 0; i < 30; i++) expect((await all.open(look, 'hold.tsx', dir, dir)).page).toBe(page);
  });
  it('says when nothing of the app is in it, and why one can’t be shown', async () => {
    const dir = app(), look = fresh(), all = pieces('cairvio-drawing', fresh()), go = (text: string) => { put(join(look, 'a.ts'), text); return all.open(look, 'a.ts', dir, dir); };
    expect((await go("export default (el: HTMLElement) => { el.textContent = 'x'; };")).own).toBe(false);
    await expect(go("import x from 'part/src/Gone'; export default x;")).rejects.toThrow('has no src/Gone');
    await expect(go(`import x from ${JSON.stringify(put(join(fresh(), 'secret.txt'), 'x'))}; export default () => x;`)).rejects.toThrow('outside the project');
    for (const f of ['.env', '.env.local', 'cert.pem']) { put(join(dir, f), 'KEY=x'); await expect(go(`import x from 'part/${f}?raw'; export default () => x;`), f).rejects.toThrow('holds keys'); }
    put(join(dir, 'src/A.vue'), '<template/>');
    await expect(go("import x from 'part/src/A.vue'; export default x;")).rejects.toThrow('vue file');
  });
  it('can be tried by the agent, that only hears of it when it can', () => {
    expect(cardsHint('/n/cards.json', false)).not.toContain('"try"');
    const dir = app(), look = fresh(), command = pieces('cairvio-drawing', fresh()).command(), run = (file: string) => execFileSync('node', [/"(.+?)"/.exec(command)![1]!, join(look, file), dir], { encoding: 'utf8', stdio: 'pipe' });
    piecesWith(command);
    expect(cardsHint('/n/cards.json', false)).toContain(command);
    piecesWith('');
    put(join(look, 'hold.tsx'), REAL); put(join(look, 'bad.ts'), "import 'part/src/Gone'; export default 1;"); put(join(look, 'tail.ts'), "import './t.css'; export default () => {};"); put(join(look, 't.css'), '@tailwind base;');
    expect(run('hold.tsx')).toMatch(/2 files of the project|3 files of the project/);
    expect(run('tail.ts')).toMatch(/only an example[\s\S]*Tailwind/);
    expect(() => run('bad.ts')).toThrow(/can't be put together/);
  });
});
