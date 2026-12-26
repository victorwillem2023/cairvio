// The plugins for FMOD and Wwise: which tools are passed on, and whether a game and its sound project agree.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { asked, fmodEvents, inBank, look, wwiseId } from '../templates/plugins/fmod/skills/fmod/names.mjs';

const plugins = fileURLToPath(new URL('../templates/plugins/', import.meta.url)), NAMES = join(plugins, 'fmod/skills/fmod/names.mjs');
function place(t, files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-sound-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  for (const [f, what] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), what); }
  return dir;
}

test('both plugins have the same two files', () => {
  for (const [a, b] of [['fmod/only.mjs', 'wwise/only.mjs'], ['fmod/skills/fmod/names.mjs', 'wwise/skills/wwise/names.mjs']]) assert.equal(readFileSync(join(plugins, a), 'utf8'), readFileSync(join(plugins, b), 'utf8'), a);
});

// stands in for a server: has these tools, and says which one it was asked for
const SERVER = `const names = JSON.parse(process.argv[2]), fs = require('node:fs'), wait = process.argv[3];
if (wait && !fs.existsSync(wait)) { console.error('no Wwise is open'); process.exit(1); }
require('node:readline').createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l); if (m.id === undefined) return;
  const r = m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: {}, serverInfo: { name: 's', version: '1' } } : m.method === 'tools/list' ? { tools: names.map(name => ({ name, inputSchema: { type: 'object' } })) } : { content: [{ type: 'text', text: 'did ' + m.params.name + ' ' + (m.params.arguments?.toolName ?? '') }] };
  console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r })); });`;
async function agent(t, kind, names, ...more) {
  const dir = place(t, { 'server.cjs': SERVER }), child = spawn(process.execPath, [join(plugins, kind, 'only.mjs'), kind, process.execPath, join(dir, 'server.cjs'), JSON.stringify(names), ...more], { stdio: ['pipe', 'pipe', 'inherit'] }), waits = new Map(), news = [];
  t.after(() => child.kill());
  let n = 0;
  createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); if (m.id === undefined) news.push(m.method); else waits.get(m.id)(m); });
  const ask = (method, params = {}) => new Promise(done => { waits.set(++n, done); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`); });
  await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  return { news, list: async () => (await ask('tools/list')).result.tools.map(x => x.name), call: async (name, args = {}) => (await ask('tools/call', { name, arguments: args })).result };
}
// on Windows the stand-in would go through cmd.exe, which takes no quotes inside a word
const posix = { skip: process.platform === 'win32' };

test('of FMOD only what works on sound is passed on, also when an agent asks for the rest by name', posix, async t => {
  const a = await agent(t, 'fmod', ['fmod_create_event', 'fmod_project_build', 'fmod_system_start', 'fmod_system_startAsync', 'fmod_system_require', 'fmod_window_triggerAction', 'fmod_menu_addMenuItem', 'fmod_workspace_createPlugin', 'fmod_project_buildEnded_connect']);
  assert.deepEqual(await a.list(), ['fmod_create_event', 'fmod_project_build']);
  assert.equal((await a.call('fmod_create_event')).content[0].text.trim(), 'did fmod_create_event');
  const no = await a.call('fmod_system_start', { filename: 'x' });
  assert.ok(no.isError && /Not passed on/.test(no.content[0].text));
});

test('of Wwise the name inside its one tool counts, and names have no dots for the agent', posix, async t => {
  const a = await agent(t, 'wwise', ['catalog.listTools', 'catalog.executeTool', 'something.new']);
  assert.deepEqual(await a.list(), ['catalog_listTools', 'catalog_executeTool']);
  const run = async toolName => (await a.call('catalog_executeTool', { toolName })).content[0].text;
  for (const n of ['ak.wwise.core.object.set', 'ak.wwise.core.soundbank.generate', 'ak.soundengine.postEvent', 'ak.wwise.core.project.save', 'ak.wwise.core.sourceControl.getStatus']) assert.equal(await run(n), `did catalog.executeTool ${n}`);
  for (const n of ['ak.wwise.core.executeLuaScript', 'ak.wwise.ui.commands.register', 'ak.wwise.ui.commands.execute', 'ak.wwise.core.sourceControl.commit', 'ak.wwise.console.project.open', 'ak.wwise.core.remote.connect', 'catalog.executeTool', 'ak.wwise.core.object.set\nx', undefined]) assert.match(await run(n), /^Not passed on/, String(n));
});

test('when the program is not open yet the agent hears what is missing, and gets the tools once it is', posix, async t => {
  const open = join(place(t), 'open'), a = await agent(t, 'wwise', ['catalog.listTools'], open);
  assert.deepEqual(await a.list(), ['where_is_wwise']);
  const no = await a.call('where_is_wwise');
  assert.ok(no.isError && /no Wwise is open/.test(no.content[0].text) && /Authoring API/.test(no.content[0].text));
  writeFileSync(open, '');
  assert.match((await a.call('where_is_wwise')).content[0].text, /are here now/);
  assert.ok(a.news.includes('notifications/tools/list_changed'));
  assert.deepEqual(await a.list(), ['catalog_listTools']);
});

const id = n => `{0c8363b4-23af-4f9c-af4b-0000000000${n}}`, object = (kind, n, name, more = '') => `<?xml version="1.0"?>\n<objects serializationModel="Studio.02.02.00">\n\t<object class="${kind}" id="${id(n)}">\n\t\t<property name="name">\n\t\t\t<value>${name}</value>\n\t\t</property>${more}\n\t</object>\n</objects>\n`;
const to = (name, n) => `\n\t\t<relationship name="${name}">\n\t\t\t<destination>${id(n)}</destination>\n\t\t</relationship>`;
const FMOD = { 'sound/a.fspro': '', 'sound/Metadata/EventFolder/m.xml': object('MasterEventFolder', '01', 'Master'), 'sound/Metadata/EventFolder/s.xml': object('EventFolder', '02', 'SFX', to('folder', '01')),
  'sound/Metadata/Event/a.xml': object('Event', '11', 'Step &amp; go', to('folder', '02') + to('banks', '90')), 'sound/Metadata/Event/b.xml': object('Event', '12', 'Loose', to('folder', '02')), 'sound/Metadata/Event/c.xml': object('Event', '13', 'Never', to('folder', '01') + to('banks', '90')), 'sound/Metadata/Snapshot/d.xml': object('Snapshot', '14', 'Cave') };

test('a sound of FMOD that is missing, in no bank or not built yet is named, with where the game asks for it', t => {
  const dir = place(t, { ...FMOD,
    'main.gd': 'func a():\n\tFmodServer.play_one_shot("event:/SFX/Step & go")\n\tFmodServer.play_one_shot("event:/SFX/Loose")\n\t# play("event:/Old")\n\tplay("event:/Gone")\n\tplay("snapshot:/Cave")\n\tplay("event:/SFX/" + kind)\n\tplay("event:/Voices/%s" % who)\n',
    'level.tscn': `event_guid = "${id('99')}"\nevent_guid = "{00000000-0000-0000-0000-000000000000}"\n`, 'addons/fmod/x.gd': 'play("event:/Theirs")\n', 'x.scn': '' });
  assert.deepEqual(fmodEvents(join(dir, 'sound')).map(e => [e.name, e.bank]), [['event:/SFX/Step & go', true], ['event:/SFX/Loose', false], ['event:/Never', true], ['snapshot:/Cave', null]]);
  const said = look(dir, join(dir, 'sound'), 'fmod');
  assert.deepEqual(said.wrong.sort(), ['"event:/Gone" is not in the sound project: main.gd:5', '"event:/SFX/Loose" is in no bank, so the game can\'t play it: main.gd:3', `"${id('99')}" is not in the sound project: level.tscn:1`, 'No sound begins with "event:/Voices/": main.gd:8'].sort());
  assert.deepEqual([said.idle, said.banks, said.unread], [['event:/Never'], 0, 1]);
  // the number of an event stands in a bank with its first three parts turned around
  const bank = Buffer.concat([Buffer.from('RIFF----'), Buffer.from('b463830caf239c4faf4b000000000014', 'hex')]);
  mkdirSync(join(dir, 'banks')); writeFileSync(join(dir, 'banks/Master.bank'), bank); writeFileSync(join(dir, 'banks/Big.bank'), 'version https://git-lfs.github.com/spec/v1\n');
  const again = look(dir, join(dir, 'sound'), 'fmod');
  assert.deepEqual([again.banks, again.notes, again.wrong.filter(w => /Build them again/.test(w))], [1, 1, ['"event:/SFX/Step & go" is not in the banks that were built. Build them again: main.gd:2']]);
});

/** A bank as Wwise builds it, with these events in it and a sound before them. */
function bank(...names) {
  const item = (type, n) => { const b = Buffer.alloc(13); b[0] = type; b.writeUInt32LE(8, 1); b.writeUInt32LE(n, 5); return b; }, part = (tag, body) => { const b = Buffer.alloc(8); b.write(tag); b.writeUInt32LE(body.length, 4); return Buffer.concat([b, body]); };
  const count = Buffer.alloc(4); count.writeUInt32LE(names.length + 1);
  return Buffer.concat([part('BKHD', Buffer.alloc(20)), part('HIRC', Buffer.concat([count, item(2, 7), ...names.map(n => item(4, wwiseId(n)))]))]);
}

test('Wwise: names without regard to capitals, its own list of names, and what is in the banks', t => {
  assert.equal(wwiseId('Play_ABC'), wwiseId('play_abc'));
  assert.equal(wwiseId('a'), 84696446, 'FNV-1');
  assert.deepEqual([inBank(bank('Play_One')), inBank(Buffer.from('version https://git-lfs'))], [[wwiseId('Play_One')], null]);
  const events = names => `<WwiseDocument><Events>${names.map(n => `<Event Name="${n}" ID="{1}">`).join('')}</Events></WwiseDocument>`;
  const dir = place(t, { 'sound/a.wproj': '', 'sound/Events/Default Work Unit.wwu': events(['Play_One', 'Play_Two', 'Play_Three', 'Play_Four', 'Idle']), 'sound/GeneratedSoundBanks/Windows/Main.bnk': bank('Play_One', 'Play_Three', 'Play_Four'),
    'a.cs': 'AkSoundEngine.PostEvent("play_one", gameObject);\nAkUnitySoundEngine.PostEvent(AK.EVENTS.PLAY_TWO, gameObject);\nanalytics.PostEvent("bought");\n', 'b.cpp': 'AK::SoundEngine::PostEvent(L"Play_Gone", id);\n', 'c.json': JSON.stringify({ hit: 'Play_Three', other: wwiseId('Play_Four') }), 'Wwise/x.cs': 'AkSoundEngine.PostEvent("Theirs", a);\n' });
  const said = look(dir, join(dir, 'sound'), 'wwise');
  assert.deepEqual([said.wrong, said.idle], [['"Play_Two" is not in the banks that were built. Build them again: a.cs:2', '"Play_Gone" is not in the sound project: b.cpp:1'], ['Idle']]);
});

test('the script finds the sound project itself, and says so when there is none or more than one', t => {
  const run = (...a) => spawnSync(process.execPath, [NAMES, ...a], { encoding: 'utf8', windowsHide: true });
  const dir = place(t, { ...FMOD, 'main.gd': 'play("event:/Gone")\n' }), one = run(dir);
  assert.deepEqual([one.status, /Not right \(1\)/.test(one.stdout), /No built banks/.test(one.stdout)], [1, true, true]);
  writeFileSync(join(dir, 'main.gd'), 'play("event:/Never")\n');
  assert.equal(run(dir).status, 0);
  mkdirSync(join(dir, 'more')); writeFileSync(join(dir, 'more/b.wproj'), '');
  assert.match(run(dir).stderr, /more than one sound project: more, sound/);
  assert.match(run(place(t)).stderr, /no FMOD/);
});

test('what is no fixed name is not called missing', () => {
  assert.deepEqual(asked('play($"event:/SFX/{kind}/Hit")', 'fmod'), [{ line: 1, name: 'event:/SFX/', start: true }]);
  assert.deepEqual(asked('    Path: event:/UI/Click on', 'fmod'), [{ line: 1, name: 'event:/UI/Click on' }], 'as Unity writes it in a scene');
  assert.deepEqual(asked('Wwise.post_event("Play_" + kind, self)', 'wwise'), [{ line: 1, name: 'Play_', start: true }]);
});
