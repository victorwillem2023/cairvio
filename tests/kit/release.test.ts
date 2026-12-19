// A release of a package other apps use (workflow/tools/lib/release.mjs): the next version, the version line, each app's line.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { appLines, nextVersion, withVersion } from '../../payload/workflow/tools/lib/release.mjs';

describe('a package release', () => {
  it('raises the version by how big the change is', () => {
    assert.deepEqual(['patch', 'minor', 'major', '2.0.0', 'huge', '0.1.0', '0.1.1'].map((k) => nextVersion('0.1.1', k)), ['0.1.2', '0.2.0', '1.0.0', '2.0.0', null, null, null], 'never down, never the same');
  });
  it("rewrites only the package's own version, in package.json and the lock file", () => {
    const lock = '{\n  "name": "route-engine",\n  "version": "0.1.1",\n  "packages": {\n    "": {\n      "name": "route-engine",\n      "license": "MIT",\n      "version": "0.1.1"\n    },\n    "node_modules/x": { "name": "x", "version": "0.1.1" }\n  }\n}';
    const out = withVersion(lock, '0.1.1', '0.1.2');
    assert.equal(out.match(/0\.1\.2/g)?.length, 2);
    assert.match(out, /"name": "x", "version": "0.1.1"/, 'another package with the same version is left alone');
    assert.equal(JSON.parse(withVersion('{"name":"lib","private":true,"version":"0.1.1"}', '0.1.1', '0.1.2')).version, '0.1.2', 'whatever stands between');
    const nested = JSON.parse(withVersion('{"version":"0.1.1","packages":{"":{"engines":{"node":">=24"},"version":"0.1.1"}}}', '0.1.1', '0.1.2'));
    assert.equal(nested.packages[''].version, '0.1.2', 'past a field of its own in the lock file');
  });
  it("gives each app the line to change: a GitHub tag or a plain version", () => {
    const app = { dependencies: { 'route-engine': 'github:me/route-engine#v0.1.1', ui: 'github:me/route-engine-ui#v1.0.0' }, devDependencies: { engine2: 'me/route-engine' } };
    assert.deepEqual(appLines(app, { name: 'route-engine', repo: 'me/route-engine', to: '0.1.2' }), [
      { dep: 'route-engine', from: 'github:me/route-engine#v0.1.1', to: 'github:me/route-engine#v0.1.2' },
      { dep: 'engine2', from: 'me/route-engine', to: 'me/route-engine#v0.1.2' },
    ], 'another repo whose name starts the same is not this one');
    assert.deepEqual(appLines({ dependencies: { lib: '^0.1.1' } }, { name: 'lib', to: '0.2.0' }), [{ dep: 'lib', from: '^0.1.1', to: '^0.2.0' }]);
    assert.deepEqual(appLines({ dependencies: { lib: 'file:../lib' }, devDependencies: { lib: '>=0.1.0 <0.2.0' } }, { name: 'lib', to: '0.2.0' }), [{ dep: 'lib', from: 'file:../lib', to: null }, { dep: 'lib', from: '>=0.1.0 <0.2.0', to: null }], 'a folder or a range with two ends is the owner\'s to check');
    assert.deepEqual(appLines({ dependencies: { 'route-engine': 'github:me/route-engine#v0.1.2' } }, { name: 'route-engine', repo: 'me/route-engine', to: '0.1.2' }), [{ dep: 'route-engine', from: 'github:me/route-engine#v0.1.2', to: 'github:me/route-engine#v0.1.2' }], 'an app already on it: found, nothing to change');
    assert.deepEqual(appLines({ dependencies: { fork: 'github:other/route-engine#v0.1.1' } }, { name: 'route-engine', repo: 'route-engine', to: '0.1.2' }), [], 'a bare repo name never matches someone else\'s');
  });
});
