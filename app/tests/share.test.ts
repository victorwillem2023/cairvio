import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { withoutPointed } from '../src/engine/pointed';
import { ASK, askFor, checkPage, heldBy, MOST_PAGE, repairFor, Sharing, whileWaiting, wordsFor } from '../src/engine/share';
import { forCmd } from '../src/engine/terminal';

const page = (inside = '') => `<!doctype html><html><head><title>Loops</title></head><body>${inside}</body></html>`;
const LINK = 'https://claude.ai/artifact/R32W9HvUnTbdRM7sJH5xHd';

describe('what a page may hold', () => {
  it('lets a page through that has everything inside', () => {
    expect(checkPage(page('<img src="data:image/png;base64,AAAA"><script>const at = "<img src=x.png>"; go(at)</script><a href="https://example.com">more</a><link rel="icon" href="/x.ico">'))).toEqual({ stops: [], notes: [] });
  });
  it('stops files that don’t come along, and only mentions other sites', () => {
    const is = checkPage(page('<script type="module" src="./assets/main.js"></script><link rel="stylesheet" href="https://fonts.example.com/a.css"><script>fetch("https://api.example.com/routes")</script>'));
    expect(is.stops).toEqual([expect.stringContaining('./assets/main.js')]);
    expect(is.notes).toEqual([expect.stringContaining('fonts.example.com, api.example.com')]);
  });
  it('lets the built code of real apps through', () => {
    const react = readFileSync(createRequire(createRequire(import.meta.url).resolve('react-dom')).resolve('./cjs/react-dom-client.production.js'), 'utf8');
    const model = randomBytes(60_000).toString('base64');
    expect(checkPage(page(`<script>${react.replaceAll('</script', '<\\/script')}</script><script>const key=e.key.toLowerCase();const GLB="${model}";const r={path:"/users/:id"}</script><a href="/home/index">home</a>`)).stops).toEqual([]);
  });
  it('stops keys however long they are, and passwords in quotes or in an address', () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'), long = randomBytes(300).toString('base64url');
    const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', ref: 'x'.repeat(300) })}.${long}`;
    const hex = 'a8f3k2l9q0z7x5c4'.repeat(4);
    for (const key of [jwt, `sk-proj-A1${long}`, `sk-or-v1-${hex}`, `sk-${hex.slice(0, 32)}`, `Bearer ${hex}`]) expect(checkPage(page(`<script>go("${key}")</script>`)).stops.join(), key.slice(0, 12)).toMatch(/password or a key/);
    for (const code of ['const API_KEY="a8f3k2l9q0z7x5c4";', '{"service_role_key": "a8f3k2l9q0z7x5c4"}', 'JSON.parse("{\\"apiKey\\":\\"a8f3k2l9q0z7x5c4\\"}")', "login({password:'hunter2hunter'})", 'x={password:"Pa$$w0rd{123"}', 'if(p.password==="Summer2024!")go()', 'DB_PASS="Summer2024!"', 'DB_PASSWORD="Summer2024!"',
      'open("postgres://app:s3cretpass@db.example.com/x")', 'open("redis://:s3cretpass@db.example.com")', '\n  S3_API_KEY=a8f3k2l9q0z7x5c4\n', '\nexport DB_PASSWORD=correcthorse\n'])
      expect(checkPage(page(`<script>${code}</script>`)).stops.join(), code).toMatch(/password or a key/);
    const in24 = hex.slice(0, 24), in68 = long.slice(0, 68);
    for (const hook of [`https://hooks.slack.com/services/T0A1B2C3D/B0A1B2C3D/${in24}`, `https://hooks.slack.com/workflows/T0A1B2C3D/A0A1B2C3D/123456/${in24}`, `https://hooks.slack.com/triggers/E0A1B2C3D/123456/${in24}`, `https://hooks.slack-gov.com/services/T0A1B2C3D/B0A1B2C3D/${in24}`,
      `https://discord.com/api/webhooks/123456789012345678/${in68}`, `https://discordapp.com/api/v10/webhooks/123456789012345678/${in68}`])
      for (const as of [hook, hook.replaceAll('/', '\\/'), hook.replaceAll('/', '\\\\/')]) expect(checkPage(page(`<script>post("${as}")</script>`)).stops.join(), as.slice(0, 40)).toMatch(/password or a key/);
    for (const code of [`"gsk_${hex.slice(0, 52)}"`, `"xai-${hex}"`, `"SG.${hex.slice(0, 22)}.${hex.slice(0, 43)}"`, `"Basic ${Buffer.from('sam:Summer2024').toString('base64')}"`, 'env["DB_PASSWORD"]="Summer2024!"']) expect(checkPage(page(`<script>go(${code})</script>`)).stops.join(), code).toMatch(/password or a key/);
    // the agent hears where it stands, and not the whole of it
    expect(checkPage(page('<script>const API_KEY="a8f3k2l9q0z7x5c4"</script>')).stops).toEqual(['It holds something that looks like a password or a key (behind API_KEY).']);
    expect(checkPage(page('<script>login({password:"correcthorsebattery"})</script>'))).toEqual({ stops: [], notes: [expect.stringMatching(/may hold a password/)] });
  });
  it('only mentions examples, and still finds a real one behind them', () => {
    for (const code of ['login({password:"demo1234"})', 'x={API_KEY:"YOUR_API_KEY_123456789"}', `post("https://hooks.slack.com/services/T00000000/B00000000/${'X'.repeat(24)}")`, `post("https://discord.com/api/webhooks/123456789012345678/${'x'.repeat(68)}")`, 'open("postgres://user:password@localhost")'])
      expect(checkPage(page(`<script>${code}</script>`)), code).toEqual({ stops: [], notes: [expect.stringMatching(/may hold a password or a key/)] });
    expect(checkPage(page('<script>a="postgres://user:password@localhost";b="postgres://app:s3cretpass@db.example.org"</script>')).stops).toHaveLength(1);
    expect(checkPage(page('<script>login({password:"demo1234"});login({password:"Summer2024!"})</script>')).stops).toHaveLength(1);
    // the name around it, or a word inside a longer one, makes no example of it
    for (const code of [`\nYOUR_API_KEY=${'a8f3k2l9q0z7x5c4'}\n`, 'open("postgres://your-shop:Zk39!qpL@db.host.org")', `\nAPI_KEY=xxxxxxxx&k=ghp_${'a8F3k2L9q0'.repeat(4)}\n`, 'x={password:"Latest2024!"}', 'x={password:"MyPassword1!"}', 'x={apiKey:"acme-test-a8f3k2l9q0z7x5c4b6n1"}'])
      expect(checkPage(page(`<script>${code}</script>`)).stops, code).toHaveLength(1);
    expect(checkPage(page('go("/Users/list/all")'))).toEqual({ stops: [], notes: [expect.stringContaining('/Users/list/all')] });
    for (const at of ['/Users/list/all /home/sam/projects/app', 'C:\\Users\\sam', 'C:/Users/you C:/Users/sam/x', 'C:\\\\Users\\\\User\\\\Documents', '/home/sam/My Projects']) expect(checkPage(page(at)).stops, at).toHaveLength(1);
  });
  it('knows the folder of this computer, also as code writes it', () => {
    for (const at of ['C:\\\\work\\\\sam\\\\x', 'C:\\work\\sam', 'C:/work/sam/x']) expect(checkPage(page(at), 1, 'C:\\work\\sam').stops, at).toHaveLength(1);
    expect(checkPage(page('C:/work/samples'), 1, 'C:\\work\\sam').stops).toEqual([]);
  });
  it('reads a row of millions of letters without breaking', () => {
    for (const t of ['sk-', 'ghp_', 'eyJ', 'Bearer ', 'npm_', 'https://hooks.slack.com/services/T0A1B2C3D/', '\nAPI_KEY=']) expect(() => checkPage(page(t + 'a1'.repeat(5_000_000))), t).not.toThrow();
  }, 30_000);
  it('takes names and settings for no key', () => {
    for (const code of ['x={token:"color-blue-500",key:"route-item-12345678"}', 'a={autoComplete:"password",token:"punctuation"}', 'const password="${typed}12345"', 'at="https://example.com:8080/@sam"', 'const STORAGE_KEY="todo-app-state-v1"', 'const SAVE_KEY="snakeGameHighScore2024"', 'const TOKEN_KEY="myApp.auth.token.v2"',
      'a={"password":"********",tokenUrl:"https://auth.example.com/oauth2/token",passwordResetUrl:"/auth/reset?step=1",passwordPattern:"^(?=.*[0-9]).+"}', 'a={"password":"Passwort!",passwordHint:"Minstens-8-tekens",passwordField:"_passwordField_1x9zq_12"}', '// http://user:pass@example.com', 'go("https://fonts.example.com?family=Inter:wght@400")', '.sk-folding-cube-animation-delay-100{}', 'SG.getDerivedStateFromProps.someLongMethodName()', 'a="Basic Mathematics101";b="Basic Introduction/Part2"'])
      expect(checkPage(page(`<script>${code}</script>`)).stops, code).toEqual([]);
  });
  it('sees what styles and scripts load, and not what is only a remark', () => {
    expect(checkPage(page('<style>@font-face{src:url(./font.woff2)} a{fill:url(#x)}</style>')).stops.join()).toContain('./font.woff2');
    expect(checkPage(page('<script type="importmap">{"imports":{"three":"https://unpkg.com/three"}}</script><script type="module">import * as T from "three"; import "./main.js"</script>')).notes.join()).toMatch(/unpkg\.com, \.\/main\.js/);
    expect(checkPage(page('<!-- <script src="old.js"></script> -->'))).toEqual({ stops: [], notes: [] });
  });
  it('is quick on marks that never close', () => {
    const from = performance.now();
    for (const t of ['-hf_a', '-sk-a', '-eyJ', 'xoxb-', 'password="', '://a', '_key']) checkPage(page(t.repeat(200_000)));
    checkPage(page('<script '.repeat(200_000) + '<!-- '.repeat(20_000)));
    expect(performance.now() - from).toBeLessThan(2000);
  });
  it('stops a key, a folder of this computer, a file that is no page, and one that is too large', () => {
    expect(checkPage(page(`<script>const k = "${'AKIA'}${'IOSFODNN7EXAMPLQ'}"</script>`)).stops.join()).toMatch(/key/);
    expect(checkPage(page('C:\\Users\\sam\\plans')).stops.join()).toMatch(/folder of your computer/);
    expect(checkPage('nothing').stops.join()).toMatch(/not a page/);
    expect(checkPage(page(), MOST_PAGE + 1).stops.join()).toMatch(/16\.0 MB/);
  });
});

describe('sharing a page', () => {
  let root = '', file = '', now = 0, s = new Sharing('');
  const project = '/work/loops';
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'share-'));
    file = join(root, 'share.html');
    now = Date.now();
    s = new Sharing(join(root, 'shared'), () => now);
  });
  const online = (url = LINK) => { mkdirSync(s.folder(project), { recursive: true }); const at = join(s.folder(project), 'link.txt'); writeFileSync(at, `${url}\n`); utimesSync(at, (now + 5000) / 1000, (now + 5000) / 1000); };

  it('goes from asked, to a page, to sent, to online', () => {
    now -= 5000;
    s.asked(file);
    expect(s.look(project, file)).toMatchObject({ page: null, asked: true, sent: false, link: null });
    now += 5000;
    writeFileSync(file, page());
    const { page: is, asked } = s.look(project, file);
    expect(asked).toBe(false);
    now = statSync(file).mtimeMs + 10;
    expect(() => s.ready(project, file, is!.mark)).toThrow(/Look at the page first/);
    expect(readFileSync(s.show(file), 'utf8')).toBe(page());
    const { folder, words } = s.ready(project, file, is!.mark);
    expect(readFileSync(join(folder, 'index.html'), 'utf8')).toBe(page());
    expect(words).toMatch(/as a new artifact/);
    expect(s.look(project, file)).toMatchObject({ sent: true, link: null });
    online();
    expect(s.look(project, file)).toMatchObject({ sent: false, link: { url: LINK }, newer: false });
  });
  it('a yes counts only for the page the person saw', () => {
    writeFileSync(file, page());
    const { mark } = s.page(file)!;
    s.show(file);
    writeFileSync(file, page('something else'));
    expect(() => s.ready(project, file, mark)).toThrow(/changed meanwhile/);
    expect(() => s.ready(project, file, s.page(file)!.mark)).toThrow(/Look at the page first/);
    expect(s.look(project, file)).toMatchObject({ sent: false, looked: false });
  });
  it('waits for the window only with the page it got, and until the person stops that', () => {
    writeFileSync(file, page());
    s.show(file);
    now += 10;
    const { mark } = s.page(file)!;
    s.ready(project, file, mark);
    expect(s.look(project, join(root, 'other-session.html')).sent).toBe(false);
    expect(new Sharing(join(root, 'shared'), () => now).ready(project, file, mark).words).toMatch(/new artifact/); // its window was closed
    writeFileSync(file, page('changed'));
    expect(s.look(project, file)).toMatchObject({ sent: false, newer: true });
    expect(() => s.ready(project, file, s.page(file)!.mark)).toThrow(/Look at the page first/);
    writeFileSync(file, page());
    expect(s.look(project, file).sent).toBe(true);
    s.stop(project);
    expect(s.look(project, file).sent).toBe(false);  });
  it('a page that is stopped never goes', () => {
    writeFileSync(file, page('<script src="main.js"></script>'));
    s.show(file);
    expect(() => s.ready(project, file, s.page(file)!.mark)).toThrow(/main\.js/);
  });
  it('updates the page it has, or starts a new one when asked', () => {
    writeFileSync(file, page());
    online();
    s.show(file);
    const { mark } = s.page(file)!;
    expect(s.ready(project, file, mark).words).toContain(`Update my artifact ${LINK} `);
    expect(s.ready(project, file, mark, true).words).toMatch(/as a new artifact/);
    // the earlier page is still online, so its address isn't lost before the new one is there
    expect(s.link(project)?.url).toBe(LINK);
    now += 9000;
    expect(s.ready(project, file, mark, true).words).toMatch(/as a new artifact/);
    expect(s.look(project, file).sent).toBe(true);
    expect(s.ready(project, file, mark).words).toMatch(/as a new artifact/);
    online(`${LINK}2`);
    expect(s.look(project, file)).toMatchObject({ sent: false, link: { url: `${LINK}2` } });
  });
  it('leaves nothing of a project that is thrown away for a new one in the same place', () => {
    writeFileSync(file, page());
    online();
    s.show(file);
    s.ready(project, file, s.page(file)!.mark);
    s.forget(project);
    expect(existsSync(s.folder(project))).toBe(false);
    expect(existsSync(join(root, 'shared/look'))).toBe(false);
    expect(s.look(project, file)).toMatchObject({ link: null, sent: false });
    expect(s.ready(project, file, s.page(file)!.mark).words).toMatch(/as a new artifact/);
  });
  it('takes only an address on claude.ai, and follows no link to another file', () => {
    for (const bad of ['https://claude.ai.example.com/artifact/a', 'http://claude.ai/artifact/a', `${LINK} & calc`, 'file:///etc/passwd']) { online(bad); expect(s.link(project)).toBe(null); }
    writeFileSync(join(root, 'other.html'), page());
    symlinkSync(join(root, 'other.html'), file);
    expect(s.page(file)).toBe(null);
  });
});

describe('the words that go out', () => {
  it('shows the person one sentence of what the agent gets', () => {
    expect(withoutPointed(askFor('/tmp/a/share.html'))).toBe(ASK);
    expect(askFor('/tmp/a/share.html')).toContain('Don\'t put it online yourself');
    expect(repairFor('/tmp/a/share.html', ['It is large.'])).toContain('It is large.');
  });
  it('asks for a page only when no step waits for a yes, and never as an answer', () => {
    expect([heldBy('quiet', undefined), heldBy('working', undefined), heldBy('waiting', undefined), heldBy('needs-you', 'tool'), heldBy('needs-you', 'reply')]).toEqual([null, 'works', 'works', 'asks', 'waits']);
    expect(whileWaiting('Make it.', 'waits')).toMatch(/no yes and no "done"/);
    expect(whileWaiting('Make it.', null)).toBe('Make it.');
  });
  it('has nothing in it that cmd would read as its own', () => {
    for (const link of [null, LINK]) expect(wordsFor(link)).not.toMatch(/["%&|<>^!\n]/);
  });
  it('keeps a program in a folder with a space in one piece', () => {
    expect(forCmd(['claude', '--resume', 'a-1'])).toEqual(['claude', '--resume', 'a-1']);
    expect(forCmd(['C:\\Users\\A B\\claude.exe', 'Publish it.'])).toEqual(['call', '"C:\\Users\\A B\\claude.exe"', '"Publish it."']);
  });
});
