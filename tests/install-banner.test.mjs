import test from 'node:test';
import assert from 'node:assert/strict';
import { installBanner } from '../install-report.mjs';

test('only fresh interactive installs show the Cairvio mark', () => {
  const banner = options => installBanner({ tty: true, columns: 40, ...options });
  assert.match(banner(), /Cairvio  >/);
  const rows = banner().split('\n');
  assert.equal(rows.length, 13);
  assert.ok(rows.every(row => /^[ -~]{1,40}$/.test(row)));
  assert.equal(banner({ columns: 39 }), 'Cairvio');
  for (const option of [{ tty: false }, { ci: 'true' }, { before: '5.6.0' }, { update: true }]) {
    assert.equal(banner(option), '');
  }
});
