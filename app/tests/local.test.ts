import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { contextIn, contextNote, findBasalt, localModels, readJsonc, serverState, startBasalt, whyNot, type ServerState } from '../src/engine/local';

const SECRET = 'sk-very-secret';
const home = () => mkdtempSync(join(tmpdir(), 'local-'));
const put = (file: string, data: unknown) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); return file; };
const pi = (apiKey = SECRET, url = 'http://127.0.0.1:18083/v1') => ({ providers: { basalt: { baseUrl: url, apiKey, models: [{ id: 'qwen4', name: 'Qwen4 35B (Basalt)', contextWindow: 65536 }] } } });
const two = (url = 'http://localhost:18083/v1/') => ({ providers: { localqwen: { settings: { baseURL: url, apiKey: SECRET }, models: { qwen4: { name: 'Qwen4 35B (Basalt)', limit: { context: 262144 } } } } } });

describe('the local models the agents know', () => {
  it('joins one model of Pi and OpenCode, and gives no key away', async () => {
    const at = home();
    put(join(at, '.pi/agent/models.json'), pi());
    put(join(at, '.config/opencode/opencode.json'), two());
    const all = await localModels(at, {});
    expect(all).toEqual([{ id: 'qwen4', name: 'Qwen4 35B (Basalt)', baseURL: 'http://127.0.0.1:18083/v1', agents: ['pi', 'opencode'], refs: { pi: 'basalt/qwen4', opencode: 'localqwen/qwen4' }, contexts: { pi: 65536, opencode: 262144 } }]);
    expect(JSON.stringify(all)).not.toContain(SECRET);
  });
  it('leaves out what runs elsewhere, also when its name looks local', async () => {
    const at = home();
    for (const url of ['https://api.example.com/v1', 'http://localhost.example.com/v1', 'http://127.0.0.1.example.com/v1', 'http://192.168.1.5:8080/v1', 'file:///x']) {
      put(join(at, '.pi/agent/models.json'), pi('', url));
      expect(await localModels(at, {})).toEqual([]);
    }
  });
  it('reads version 1 of OpenCode with comments in it, from the folders the person chose', async () => {
    const at = home();
    put(join(at, 'xdg/opencode/opencode.jsonc'), `{ // mine\n "provider": { "lm": { "options": { "baseURL": "http://[::1]:1234/v1" }, "models": { "a": {}, } } }, /* end */ }`);
    const own = put(join(at, 'own.json'), two());
    expect((await localModels(at, { XDG_CONFIG_HOME: join(at, 'xdg'), OPENCODE_CONFIG: own })).map((m) => m.refs.opencode)).toEqual(['lm/a', 'localqwen/qwen4']);
  });
  it('has no trouble with nothing, or with a broken file', async () => {
    const at = home();
    expect(await localModels(at, {})).toEqual([]);
    put(join(at, '.pi/agent/models.json'), '{ no');
    expect(await localModels(at, {})).toEqual([]);
    expect(readJsonc('{"a":"http://x//y, }"}')).toEqual({ a: 'http://x//y, }' });
  });
  it('says when they count on a different size', () => {
    expect(contextNote({ contexts: { pi: 65536, opencode: 262144 } }, 262144)).toBe('Pi uses 64K, OpenCode uses 256K, the server gives 256K.');
    expect(contextNote({ contexts: { opencode: 262144 } }, 65536)).toBe('OpenCode uses 256K, the server gives 64K. OpenCode can ask for more than fits.');
    expect(contextNote({ contexts: { pi: 65536 } }, 65536)).toBeNull();
  });
});

const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close(); } });
const answer = (code: number, body: unknown) => new Promise<string>((done) => {
  const s = createServer((q, r) => { if (code) { r.statusCode = q.url === '/health' && !q.headers.authorization ? code : 401; r.end(typeof body === 'string' ? body : JSON.stringify(body)); } });
  servers.push(s);
  s.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(s.address() as AddressInfo).port}/v1`));
});
const health = { status: 'ok', service: 'basalt', model: 'qwen4', max_context: 262144, api_key: true, loaded: true, loading: false, percent: null };
const IS = { program: 'Basalt', model: 'qwen4', context: 262144 };

describe('how the server is doing', () => {
  it('knows ready, unloaded, loading and starting', async () => {
    expect(await serverState(await answer(200, health))).toEqual({ state: 'ready', ...IS });
    expect(await serverState(await answer(200, { ...health, loaded: false }))).toEqual({ state: 'idle', ...IS });
    expect(await serverState(await answer(200, { ...health, loaded: false, loading: true, percent: 42 }))).toEqual({ state: 'loading', ...IS, percent: 42 });
    expect(await serverState(await answer(503, { ...health, status: 'loading', loaded: false, loading: true, percent: 0 }))).toEqual({ state: 'loading', ...IS, percent: 0 });
    expect(await serverState(await answer(503, { status: 'starting', service: 'basalt' }))).toEqual({ state: 'loading', program: 'Basalt' });
  });
  it('knows off, another program, and one that never answers', async () => {
    const url = await answer(200, health);
    servers.splice(0).forEach((s) => s.close());
    expect(await serverState(url)).toEqual({ state: 'off' });
    expect(await serverState(await answer(200, { status: 'ok' }))).toEqual({ state: 'other' });
    expect(await serverState(await answer(404, '<html>'))).toEqual({ state: 'other' });
    expect(await serverState(await answer(0, ''), 100)).toEqual({ state: 'other' });
  });
});

/** Victor's kind of folder: Basalt with settings, older copies of them, a start file, and the key one folder up. */
function folder(at: string, port = 18093) {
  const top = join(at, 'Documents/Codex/LocalAI');
  const own = join(top, 'Basalt-0.8.0');
  const settings = { version: 2, models: [{ model: 'm.basalt', alias: 'qwen4', 'max-context': 262144 }], server: { host: '127.0.0.1', port, lazy: true } };
  put(join(top, 'qwen-local.key'), SECRET);
  put(join(own, 'coding.json'), settings);
  put(join(own, 'coding.before-256k.json'), settings);
  put(join(own, 'package.json'), {});
  put(join(own, 'start.bat'), '@echo off\r\ncd /d "%~dp0"\r\nbin\\basalt.exe serve --config coding.json --api-key-file ..\\qwen-local.key\r\npause\r\n');
  return { top, own, program: join(own, 'bin/basalt') };
}

describe('finding Basalt', () => {
  it('looks beside the key file Pi names, and puts the way of the start file first', async () => {
    const at = home();
    const { top, own } = folder(at);
    const program = put(join(own, 'bin/basalt.exe'), '');
    put(join(at, '.pi/agent/models.json'), pi(`!node -e "process.stdout.write(require('fs').readFileSync(require('os').homedir()+'/Documents/Codex/LocalAI/qwen-local.key','utf8').trim())"`, 'http://127.0.0.1:18093/v1'));
    const all = await findBasalt(at, 'http://127.0.0.1:18093/v1', {}, true);
    expect(all).toEqual([
      { program, config: join(own, 'coding.json'), keyFile: join(top, 'qwen-local.key') },
      { program, config: join(own, 'coding.before-256k.json') },
    ]);
    expect(contextIn(all[0]!)).toBe(262144);
    expect(JSON.stringify(all)).not.toContain(SECRET);
    expect(await findBasalt(at, 'http://127.0.0.1:9/v1', {}, true)).toEqual([]);
  });
  it('finds nothing where nothing is', async () => { expect(await findBasalt(home(), undefined, {})).toEqual([]); });
});

/** A stand-in for Basalt: it takes the same words, and answers /health as its documentation says. */
const FAKE = (body: string) => `#!${process.execPath}
const fs = require('fs'); const a = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(a[a.indexOf('--config') + 1], 'utf8'));
const fail = (why, code) => { console.error('[server] error: ' + why); process.exit(code); };
${body}
let n = 0;
require('http').createServer((q, r) => {
  n++; const loading = n < 3;
  r.end(JSON.stringify({ status: 'ok', service: 'basalt', model: 'qwen4', max_context: 262144, loaded: false, loading, percent: loading ? n * 40 : null }));
}).listen(cfg.server.port, '127.0.0.1');
fs.writeFileSync('args.json', JSON.stringify(a));
`;
const freePort = async () => { const url = await answer(200, ''); await new Promise((r) => servers.pop()!.close(r)); return Number(new URL(url).port); };

describe.skipIf(process.platform === 'win32')('starting Basalt', () => {
  const setup = async (body = '') => {
    const at = home();
    const port = await freePort();
    const { own, top, program } = folder(at, port);
    put(program, FAKE(body));
    chmodSync(program, 0o755);
    return { own, url: `http://127.0.0.1:${port}/v1`, start: { program, config: join(own, 'coding.json'), keyFile: join(top, 'qwen-local.key') }, log: join(at, 'log') };
  };
  it('waits until it can take a question, and can end it', async () => {
    const { own, url, start, log } = await setup();
    const seen: ServerState['state'][] = [];
    const { state, stop } = await startBasalt(start, url, { log, every: 30, on: (s) => seen.push(s.state) });
    expect(state).toEqual({ state: 'idle', ...IS });
    expect(seen).toContain('loading');
    expect(JSON.parse(readFileSync(join(own, 'args.json'), 'utf8'))).toEqual(['serve', '--config', start.config, '--api-key-file', start.keyFile]);
    const again = await startBasalt(start, url, { log });
    expect(again.stop).toBeUndefined();
    stop!();
    await expect.poll(() => serverState(url)).toEqual({ state: 'off' });
  });
  it('says why it stopped', async () => {
    for (const [body, words] of [
      [`fail('max-context 262144 does not fit', 78)`, /doesn't fit with these settings.*max-context 262144/],
      [`fail('port 1 is in use (--port N)', 2)`, /already uses the port/],
      [`fail('the GPU is in use by another program: 10 MiB of VRAM free', 1)`, /too little memory/],
      [`process.exit(1)`, /stopped right after/],
    ] as const) {
      const { url, start, log } = await setup(body);
      await expect(startBasalt(start, url, { log, every: 20 })).rejects.toThrow(words);
    }
  });
  it('gives up, and ends it, when it answers somewhere else', async () => {
    const { start, log, url } = await setup();
    const port = await freePort();
    await expect(startBasalt(start, `http://127.0.0.1:${port}/v1`, { log, every: 30, wait: 400 })).rejects.toThrow(/Check the port/);
    await expect.poll(() => serverState(url)).toEqual({ state: 'off' });
  });
  it('starts nothing over another program, or without its files', async () => {
    const { start, log, url } = await setup();
    await expect(startBasalt(start, await answer(200, {}), { log })).rejects.toThrow(/isn’t Basalt/);
    await expect(startBasalt({ ...start, config: '/nowhere.json' }, url, { log })).rejects.toThrow(/isn’t there anymore/);
    await expect(startBasalt({ program: start.program }, url, { log })).rejects.toThrow(/settings file/);
  });
});

it('reads the last error it printed', () => {
  expect(whyNot(2, '[server] error: a\n[server] error: --api-key-file x: no key in its first line\n')).toBe('Basalt can\'t read its key file. It says: --api-key-file x: no key in its first line');
});
