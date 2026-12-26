// The licences check (lib/licences.mjs): every outside host and data file is on the list, and each may be used by a product for others.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { draftEntries, licenceInputs, licenceVerdict, notCommercial } from '../../payload/workflow/tools/lib/licences.mjs';
import { matchesAny } from '../../payload/workflow/tools/lib/glob.mjs';

const project = (files: Record<string, string>) => licenceInputs({
  paths: Object.keys(files), read: (f) => files[f] ?? null, isCode: (f) => /\.ts$/.test(f), isTest: (f) => f.startsWith('tests/'),
});
const terrain = { name: 'Terrain', hosts: ['tiles.example-maps.org'], licence: 'CC BY 4.0', terms: 'https://example-maps.org/terms', commercial: 'yes', credit: '© Example Maps' };
const code = { 'src/map.ts': "const url = 'https://tiles.example-maps.org/{z}/{x}/{y}.png';\nexport const credit = '© Example Maps';" };
const verdict = (licences: unknown, files: Record<string, string>, phase = 'pilot') =>
  licenceVerdict({ licences: licences as never, ...project(files), matches: matchesAny, phase });

describe('licences', () => {
  it('passes when every host and data file is listed and allowed', () => {
    const v = verdict([terrain, { name: 'Heights', files: ['data/dem/**'], licence: 'CC0', terms: 'https://x.org', commercial: 'yes' }], { ...code, 'data/dem/n45e006.hgt': '' });
    assert.deepEqual([v.fail, v.advise], [[], []]);
  });
  it('fails on a host and a data folder no entry covers, naming a notice there that says non-commercial', () => {
    const v = verdict([], { ...code, 'data/dem/n45e006.hgt': '', 'data/dem/n46e006.hgt': '', 'data/README.md': 'Licence: CC BY-NC 4.0' });
    assert.equal(v.fail.length, 2);
    assert.match(v.fail[0], /calls tiles\.example-maps\.org, which no entry in licences covers/);
    assert.match(v.fail[1], /data\/dem holds 2 data files .*data\/README\.md says "CC BY-NC"/);
  });
  it('fails on a source that is not allowed while something uses it, and on one nobody checked', () => {
    const v = verdict([{ ...terrain, commercial: 'no', licence: 'CC BY-NC 4.0' }, { name: 'Fonts', files: ['src/fonts/**'], commercial: 'unchecked' }], { ...code, 'src/fonts/a.woff2': '' });
    assert.equal(v.fail.length, 2);
    assert.match(v.fail[0], /"Terrain" may not be used in a product for others .*src\/map\.ts:1/);
    assert.match(v.fail[1], /"Fonts": nobody has read its licence yet/);
  });
  it('fails on an entry marked allowed whose licence says non-commercial, or with no licence or terms page', () => {
    const v = verdict([{ ...terrain, licence: 'CC BY-NC-SA 4.0' }, { name: 'X', hosts: [], commercial: 'yes' }], code);
    assert.match(v.fail.join('\n'), /"X" says yes without the licence/);
    assert.match(v.fail.join('\n'), /"Terrain" is marked as allowed, but its licence says "CC BY-NC"/);
  });
  it('only advises in a prototype, and when there is no list yet in any phase', () => {
    assert.deepEqual(verdict([], code, 'prototype').fail, []);
    assert.equal(verdict([], code, 'prototype').advise.length, 1);
    const none = verdict(undefined, code, 'production');
    assert.deepEqual(none.fail, []);
    assert.match(none.advise[0], /nobody has checked the licences yet: the code calls 1 outside host/);
    assert.deepEqual(verdict(undefined, {}, 'production').advise, [], 'nothing from outside: nothing to say');
  });
  it('does not count a credit written only in a comment', () => {
    const v = verdict([terrain], { 'src/map.ts': "const url = 'https://tiles.example-maps.org/a.png'; // © Example Maps" });
    assert.match(v.advise[0], /asks for the credit "© Example Maps", which the app never shows/);
  });
  it('advises on a credit the app never shows, and on a not-allowed entry nothing uses any more', () => {
    const v = verdict([{ ...terrain, credit: 'Terrain: Example Maps' }, { ...terrain, name: 'Old', hosts: ['old.example-maps.org'], commercial: 'no' }], code);
    assert.deepEqual(v.fail, []);
    assert.match(v.advise[0], /asks for the credit "Terrain: Example Maps", which the app never shows/);
    assert.match(v.advise[1], /"Old" is listed as not allowed and nothing uses it any more/);
  });
  it('leaves tests, their fixtures and the kit\'s own folders out', () => {
    assert.deepEqual(verdict([], { 'tests/fixtures/a.gpx': '', 'src/fixtures/b.geojson': '', 'tests/cases.ts': "fetch('https://x.org/a')", 'workflow/tools/x.ts': "fetch('https://api.github.com/x')" }).fail, []);
  });
  it('takes a host the app takes no data from when the entry says why', () => {
    const links = { 'src/stays.ts': "const url = 'https://www.booking.com/searchresults.html';" };
    assert.deepEqual(verdict([{ name: 'Links people open', hosts: ['www.booking.com'], data: false, why: 'a search people open themselves' }], links).fail, []);
    assert.match(verdict([{ name: 'Links', hosts: ['www.booking.com'], data: false }], links).fail[0], /"Links" says the app takes no data from it without saying why/);
  });
  it('drafts an unchecked entry per host not listed and per data folder', () => {
    const p = project({ ...code, 'data/dem/a.hgt': '', 'data/dem/b.hgt': '' });
    assert.deepEqual(draftEntries({ licences: undefined, ...p, matches: matchesAny }).map((e) => [e.name, e.commercial, e.hosts ?? e.files]), [
      ['tiles.example-maps.org', 'unchecked', ['tiles.example-maps.org']], ['data/dem', 'unchecked', ['data/dem/**']]]);
    assert.deepEqual(draftEntries({ licences: [terrain], ...p, matches: matchesAny }).map((e) => e.name), ['data/dem']);
  });
  it('catches data files git does not hold from the code that reads them, never a property or a comment', () => {
    const files = { ...code, 'src/maps.ts': "// squares come as <name>.rd5'\nconst url = \`/map/\${name}.rd5\`;\nthis.dem = pick(this.dem); // as <x>.hgt'\nconst h = \`\${tile}.hgt.zip\`;" };
    const v = verdict([terrain], files);
    assert.equal(v.fail.length, 2);
    assert.match(v.fail[0], /src\/maps\.ts:2 reads \.rd5 files that git does not hold .*"\*\*\/\*\.rd5" to the "files"/);
    assert.match(verdict([terrain, { name: 'Routing map', files: ['**/*.rd5'], licence: 'ODbL', terms: 'https://x.org', commercial: 'yes' }], files).fail.join(), /src\/maps\.ts:4 reads \.hgt files/);
    const no = verdict([terrain, { name: 'Routing map', files: ['**/*.rd5'], licence: 'SRTM v4.1, no commercial use', terms: 'https://x.org', commercial: 'no' }], files);
    assert.match(no.fail.join('\n'), /"Routing map" may not be used .*src\/maps\.ts:2 \(\.rd5\)/);
    assert.deepEqual(draftEntries({ licences: [terrain], ...project(files), matches: matchesAny }).map((e) => e.files), [['**/*.rd5'], ['**/*.hgt']]);
    assert.match(verdict(null, { 'src/maps.ts': "const url = \`/map/\${name}.rd5\`;\nconst up = f.endsWith('.tiff');" }).advise[0], /holds 0 data files and reads \.rd5 files git does not hold/);
  });
  it('never calls a model, picture or sound allowed that no entry covers, and stops nothing for it', () => {
    const files = { 'Assets/Art/hero.fbx': '', 'Assets/Art/LICENSE.txt': 'Not for commercial use', 'Assets/Sound/step.wav': '' };
    const v = verdict([], files, 'production');
    assert.deepEqual([v.fail, v.note], [[], '0 listed, each allowed; 2 models, pictures or sounds not checked']);
    assert.match(v.advise.join('\n'), /^Assets\/Art\/LICENSE\.txt says "Not for commercial", and beside it stands Assets\/Art\/hero\.fbx/);
    assert.equal(verdict(undefined, { 'icon.png': '' }).note, 'no outside host or data file; 1 model, picture or sound not checked');
    const bought = { name: 'Pack', files: ['Assets/**'], licence: 'Store EULA', terms: 'https://x.org', commercial: 'yes' };
    assert.equal(verdict([bought], files).note, '1 listed, each allowed');
    assert.match(verdict([bought], files).advise.join('\n'), /^Assets\/Art\/LICENSE\.txt says "Not for commercial", and the list marks Assets\/Art\/hero\.fbx beside it as allowed/, 'the list never hides what stands beside the file');
    assert.match(verdict([{ ...bought, commercial: 'no' }], files).advise.join('\n'), /"Pack" may not be used in a product for others, and .*hero\.fbx, .*step\.wav came from it/);
  });
  it('reads the note named after an asset, and what a model says about itself', () => {
    const files = { 'art/hero.fbx': '', 'art/hero.txt': 'Personal use only', 'art/rock.fbx': '', 'art/fox.glb': '', 'art/plan.md': 'nothing non-commercial about the fox' };
    const inputs = licenceInputs({ paths: Object.keys(files), read: (f) => files[f as keyof typeof files], isCode: () => false, isTest: () => false, insideOf: (f) => (f.endsWith('.glb') ? 'CC-BY-NC-4.0 (http://creativecommons.org/licenses/by-nc/4.0/)' : '') });
    const v = licenceVerdict({ licences: [], ...inputs, matches: matchesAny, phase: 'production' });
    assert.deepEqual(v.advise.map((l) => l.slice(0, 79)), ['art/hero.txt says "Personal use only", and beside it stands art/hero.fbx: read ', 'art/fox.glb ("CC-BY-NC"): the file itself says so. Read whether a product for o']);
    assert.deepEqual(draftEntries({ licences: [], ...inputs, matches: matchesAny }).map((e) => e.files), [['art/**']]);
    assert.deepEqual(draftEntries({ licences: [], ...project({ 'icons/a.png': '' }), matches: matchesAny }), [], 'a picture nobody wrote about is most likely your own');
    const plate = project({ 'assets/cars/license_plate.png': '\x89PNG', 'assets/cars/wheel.png': '\x89PNG', 'assets/ui/notice_board.glb': 'glTF' });
    assert.deepEqual([...plate.notices.keys()], []);
    assert.deepEqual(draftEntries({ licences: [], ...plate, matches: matchesAny }), []);
    const dotted = project({ 'assets/pack/hero.glb': 'glTF', 'assets/pack/LICENSE-CC-BY-NC-4.0': 'CC-BY-NC', 'assets/pack/LICENSE-2.0': 'Apache', 'assets/pack/COPYING.LESSER': 'LGPL' });
    assert.deepEqual([...dotted.notices.keys()].sort(), ['assets/pack/COPYING.LESSER', 'assets/pack/LICENSE-2.0', 'assets/pack/LICENSE-CC-BY-NC-4.0']);
    const sidecars = licenceInputs({
      paths: ['Assets/Art/hero.fbx', 'Assets/Art/LICENSE.txt.meta', 'Assets/Art/license.import', 'Assets/Art/license.uid', 'Assets/Art/credits.tscn', 'Assets/Art/license.prefab', 'Assets/Art/license.mat', 'Assets/Art/notice.dds', 'Assets/Art/license.mtl', 'scripts/license.cs'],
      read: () => 'Non-commercial use only', isCode: () => false, isTest: () => false,
    });
    assert.deepEqual([...sidecars.notices.keys()], []);
  });
  it('drafts the folder of a readme only when it says non-commercial', () => {
    const drafted = (text: string) => draftEntries({ licences: [], ...project({ 'art/a.png': '', 'art/README.md': text }), matches: matchesAny }).length;
    assert.deepEqual([drafted('Our pictures'), drafted('Non-commercial use only')], [0, 1]);
  });
  it('looks for the credit of a model in the scenes and texts of the game', () => {
    const fox = { name: 'Fox', files: ['art/fox.glb'], licence: 'CC BY 4.0', terms: 'https://x.org', commercial: 'yes', credit: '© Ana Fox' };
    assert.match(verdict([fox], { 'art/fox.glb': '' }).advise.join(), /"Fox" asks for the credit "© Ana Fox" for art\/fox\.glb, and no text of the project that can be read holds it/);
    assert.deepEqual(verdict([fox], { 'art/fox.glb': '', 'Credits.unity': 'm_Text: "\\xA9 Ana Fox"' }).advise, []);
  });
  it('reads "non-commercial" denied right before it as allowed, and plain refusals as not allowed', () => {
    assert.equal(notCommercial('every source CC BY; none non-commercial'), null);
    assert.equal(notCommercial('no non-commercial source'), null);
    assert.equal(notCommercial('There is no charge for non-commercial use'), 'non-commercial');
    assert.equal(notCommercial('Attribution required: no\nNon-commercial use only'), 'Non-commercial');
    assert.equal(notCommercial('Public domain, no commercial use restrictions'), null);
    assert.equal(notCommercial('Users are prohibited from any commercial resale'), 'prohibited from any commercial');
    assert.equal(notCommercial('free for non-commercial use'), 'non-commercial');
    assert.equal(notCommercial('Free to use, no warranty. CC BY-NC 4.0'), 'CC BY-NC');
    assert.equal(notCommercial('No redistribution. Non-commercial use only'), 'Non-commercial');
  });
});
