import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { apartIn, homeIn } from '../src/main/apart';

it('stands in its own folder, however that is written', () => {
  const folder = resolve('/tmp/a try');
  expect(apartIn(['Cairvio.exe', `--user-data-dir=${folder}`])).toBe(folder);
  expect(apartIn(['Cairvio.exe', '--user-data-dir', folder, '--x'])).toBe(folder);
  expect(apartIn(['Cairvio.exe', `--user-data-dir="${folder}"`])).toBe(folder);
  expect(apartIn(['Cairvio.exe', '--user-data-dir=try'], resolve('/tmp'))).toBe(resolve('/tmp/try'));
  expect(homeIn(folder)).toBe(join(folder, 'home'));
});

it('is the person’s own Cairvio without it, and never by accident', () => {
  expect(apartIn(['Cairvio.exe', '--demo'])).toBeNull();
  for (const bare of [['--user-data-dir'], ['--user-data-dir='], ['--user-data-dir', '--demo']]) expect(() => apartIn(['Cairvio.exe', ...bare])).toThrow('Say which folder');
});
