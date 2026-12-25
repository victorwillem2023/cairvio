// "The app starts" (workflow/tools/starts.mjs): which server routes take a folder of the page's own files, how the main screen is
// seen, and what in the browser's events counts as a broken page (lib/pagewatch.mjs). The browser itself is not started here.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { outsideHost, pageProblem } from '../../payload/workflow/tools/lib/pagewatch.mjs';
import { criticalToWalk, mainScreenShown, overlapLines, prefixClaims, walkAdvice, walkKey } from '../../payload/workflow/tools/lib/starts.mjs';

describe('a server route that takes a folder of the page', () => {
  it('reads the folders a route claims every address under, in the shapes servers write them', () => {
    const code = [
      "app.get('/map/*', tiles);",
      "if (url.pathname.startsWith('/tiles/')) return tiles(req);",
      "router.get('/api/goals/:id', getGoal);",
      "app.use('/admin', adminRouter);",
      "{ method: 'GET', path: '/maps/{*rest}', handler }",
      "if (/^\\/old\\//.test(p)) gone();",
    ].join('\n');
    assert.deepEqual(prefixClaims(code).map((c) => [c.prefix, c.line]), [['map', 1], ['tiles', 2], ['admin', 4], ['maps', 5], ['old', 6]]);
  });
  it('leaves out the server\'s own /api/, exact addresses, the page fallback, folders served as files and comments', () => {
    const code = ["app.use('/api', api);", "if (p.startsWith('/api/')) return api(req);", "app.get('/api/goals', list);", "app.get('*', page);", "app.use('/assets', express.static('dist/assets'));", "app.use('/assets/*', serveStatic({ root: './dist' }));", "if (p.startsWith('/assets/')) return sendFile(res, p);", "// app.get('/map/*', x)"].join('\n');
    assert.deepEqual(prefixClaims(code), []);
  });
  it('fails a claim on a folder of the page, with the file, the line and what to do', () => {
    const claims = [{ file: 'src/server/routes.ts', prefix: 'map', line: 12 }, { file: 'src/server/routes.ts', prefix: 'api/goals', line: 13 }];
    const lines = overlapLines(claims, ['src/web/map', 'src/web/parts'], ['src/web/', 'public/']);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^src\/server\/routes\.ts:12: the server claims every address under \/map\/, and src\/web\/map\/ holds the page's own files there/);
    assert.match(lines[0], /exact addresses/);
    assert.deepEqual(overlapLines(claims, ['public/map'], ['src/web/', 'public/']).length, 1, 'a folder under public/ too');
  });
  // a real server's lines (a route planner: map files under /map/ beside the page's src/web/map/, help pages beside src/web/help/)
  // whose handlers hand every other address back, which the text cannot show: a sentinel returned, a test kept in a variable
  const REAL = {
    'src/server/app.ts': "      } else if (p.startsWith('/map/') && (await mapApi(req, res, url, resolve(o.mapDir ?? 'data/brouter/segments'))) !== NOT_MINE) {",
    'src/server/map-api.ts': [
      "  if (p !== '/map/squares.json' && !(p.startsWith('/map/') && p.endsWith('.rd5'))) return NOT_MINE;",
      '  const m = /^\\/map\\/([^/]+)\\/([^/]+)\\.rd5$/.exec(p);',
    ].join('\n'),
    'src/server/static-files.ts': "export const isHelpPage = (p: string) => p === '/help' || /^\\/help\\/[a-z0-9-]{1,40}$/.test(p);",
  };
  const realClaims = () => Object.entries(REAL).flatMap(([file, code]) => prefixClaims(code).map((c) => ({ ...c, file })));
  const PAGE: [string[], string[]] = [['src/web/map', 'src/web/help'], ['src/web/']];
  it('lets through the routes the settings name, each with a sentence of why', () => {
    assert.equal(overlapLines(realClaims(), ...PAGE).length, 4, 'the text alone flags all four');
    const exact = {
      'src/server/app.ts': { '/map/': 'mapApi answers squares.json and .rd5 files only, and NOT_MINE sends every other address on' },
      './src/server/map-api.ts': { map: 'only squares.json and .rd5 map files; every other address returns NOT_MINE' },
      'src/server/static-files.ts': { '/help/': 'help pages are names without a dot, so no file of the page matches' },
    };
    assert.deepEqual(overlapLines(realClaims(), ...PAGE, exact), [], 'a key with ./ or without slashes matches too');
  });
  it('still flags a catch-all, and a route named without a reason', () => {
    const catchAll = prefixClaims("if (p.startsWith('/map/')) return tiles(req, res);").map((c) => ({ ...c, file: 'src/server/tiles.ts' }));
    const exact = { 'src/server/app.ts': { '/map/': 'mapApi answers squares.json and .rd5 files only, and NOT_MINE sends every other address on' } };
    const lines = overlapLines([...realClaims().slice(0, 1), ...catchAll], ...PAGE, exact);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^src\/server\/tiles\.ts:1: the server claims every address under \/map\//, 'another file\'s /map/ route is not let through');
    assert.match(lines[0], /"exact": \{ "src\/server\/tiles\.ts": \{ "\/map\/": "<why>" \} \}/, 'and it says the entry to write');
    for (const why of ['ok', { why: '' }, ['mapApi answers only map files']]) {
      const out = overlapLines(realClaims().slice(0, 1), ...PAGE, { 'src/server/app.ts': { '/map/': why } } as never);
      assert.match(out[0], /without a reason/, `${JSON.stringify(why)} is not a sentence`);
    }
    const flat = overlapLines(realClaims().slice(0, 1), ...PAGE, { 'src/server/app.ts': 'mapApi answers squares.json and .rd5 only' } as never);
    assert.match(flat[0], /without its routes: write \{ "\/map\/": "<why>" \}/, 'a reason straight under the file says how to write it');
  });
});

describe('the main screen and the phases', () => {
  it('looks for the words or the element the project names, else anything shown', () => {
    assert.match(mainScreenShown('css:#app main'), /querySelector\("#app main"\)/);
    assert.match(mainScreenShown('Your routes'), /includes\("your routes"\)/);
    assert.match(mainScreenShown(), /innerText\.trim\(\)/);
  });
  it('walks the critical paths in every phase, five at most in a prototype', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    assert.deepEqual(criticalToWalk(names, 'prototype'), { run: names.slice(0, 5), later: ['f', 'g'] });
    assert.deepEqual(criticalToWalk(names, 'pilot'), { run: names, later: [] });
    assert.deepEqual(criticalToWalk(['a'], 'prototype'), { run: ['a'], later: [] });
  });
  it('names the slowest walk when the walks take over a minute together, and those left for pilot', () => {
    assert.deepEqual(walkAdvice([], [['the dev server', [['plan', 20_000], ['deck', 30_000]]]]), [], 'under a minute');
    const [slow] = walkAdvice([], [['the dev server', [['plan', 20_000], ['deck', 30_000]]], ['the built app', [['plan', 25_000], ['deck', 41_000]]]]);
    assert.match(slow, /^advice: the critical walks took 66 s on the built app, over 60 s: deck is the slowest \(41 s\)/);
    assert.deepEqual(walkAdvice([], [['the built app', [['plan', 25_000], ['deck', 41_000]], 42_000]]), [], 'two at a time they were done in under a minute');
    assert.match(walkAdvice(['f', 'g'], [])[0], /^advice: 7 walks are marked "critical": true; a prototype walks five and leaves f, g until pilot/);
  });
  it('the same code gives the same key, so a walk that fails and then passes with it is flaky', () => {
    assert.equal(walkKey('abc', 'diff', '{}'), walkKey('abc', 'diff', '{}'));
    assert.notEqual(walkKey('abc', 'diff', '{}'), walkKey('abc', 'other diff', '{}'));
    assert.notEqual(walkKey('abc', 'diff', '{}'), walkKey('abc', 'diff', '{ "critical": true }'), 'the walk itself changed');
  });
});

describe('a critical walk never reaches the network', () => {
  it('names the host of a request to another computer, never this one', () => {
    assert.equal(outsideHost('https://brouter.de/brouter?lonlats=1,2'), 'brouter.de');
    assert.equal(outsideHost('wss://tiles.example.org/live'), 'tiles.example.org');
    for (const own of ['http://127.0.0.1:5173/src/main.ts', 'http://localhost:8787/api/plan', 'ws://localhost:5173/', 'http://[::1]:3000/', 'http://app.localhost/', 'data:image/png;base64,AA', 'blob:http://localhost/1'])
      assert.equal(outsideHost(own), null, own);
  });
});

describe('what counts as a broken page', () => {
  const res = (type: string, url: string, status: number, mimeType = 'text/javascript') => pageProblem('Network.responseReceived', { type, response: { url, status, mimeType } });
  it('a file of the page that comes back with an error', () => {
    assert.equal(res('Script', 'http://localhost:5/map/app.js', 404), '/map/app.js came back with 404');
    assert.equal(res('Stylesheet', 'http://localhost:5/s.css', 500, 'text/css'), '/s.css came back with 500');
    assert.equal(res('Fetch', 'http://localhost:5/api/me', 401, 'application/json'), null, 'a data request may be refused: signed out');
    assert.equal(res('Fetch', 'http://localhost:5/api/me', 503, 'application/json'), '/api/me came back with 503');
    assert.equal(res('Image', 'http://localhost:5/favicon.ico', 404, 'text/html'), null, 'the browser asks for that one itself');
  });
  it('a script that comes back as a page: a route took its address', () => {
    assert.equal(res('Script', 'http://localhost:5/map/app.js', 200, 'text/html'), '/map/app.js came back as text/html, not a script');
    assert.equal(res('Script', 'http://localhost:5/app.js', 200), null);
  });
  it('a file that never arrives, unless the page itself let it go', () => {
    const urls = new Map([['7', 'http://localhost:5/app.js']]);
    assert.equal(pageProblem('Network.loadingFailed', { requestId: '7', type: 'Script', errorText: 'net::ERR_CONNECTION_REFUSED' }, urls), '/app.js did not load (net::ERR_CONNECTION_REFUSED)');
    assert.equal(pageProblem('Network.loadingFailed', { requestId: '7', type: 'Script', errorText: 'net::ERR_ABORTED', canceled: true }, urls), null);
  });
  it('an error in the console or thrown by the page, in its first line', () => {
    assert.equal(pageProblem('Runtime.consoleAPICalled', { type: 'error', args: [{ value: 'no map' }, { value: 42 }] }), 'the console shows an error: no map 42');
    assert.equal(pageProblem('Runtime.consoleAPICalled', { type: 'log', args: [{ value: 'hi' }] }), null);
    assert.equal(pageProblem('Runtime.exceptionThrown', { exceptionDetails: { exception: { description: 'TypeError: x is undefined\n    at a.js:1' } } }), 'the page threw: TypeError: x is undefined');
    assert.equal(pageProblem('Log.entryAdded', { entry: { level: 'error', source: 'security', text: 'Refused to load the script' } }), 'the console shows an error: Refused to load the script');
    assert.equal(pageProblem('Log.entryAdded', { entry: { level: 'error', source: 'network', text: 'Failed to load resource' } }), null, 'read from the network events instead');
  });
});
