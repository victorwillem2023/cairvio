import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { GAME_PAGES } from '../src/shared/gamepages';

it('offers only pages that a plugin of Cairvio for games really brings', () => {
  for (const g of GAME_PAGES) {
    if (!g.plugin) { expect(g.opens, g.id).toBe('game'); continue; }
    const own = JSON.parse(readFileSync(join(__dirname, '../../templates/plugins', g.plugin, 'plugin.json'), 'utf8')).extensions['com.cairvio'];
    expect(own.when.game, g.id).toBe(true);
    if (typeof g.opens === 'object' && 'page' in g.opens) expect(own.page, g.id).toBe(g.opens.page);
  }
  expect(new Set(GAME_PAGES.map((g) => g.id)).size).toBe(GAME_PAGES.length);
});

it('starts the Studio of a game with a sprite or a 3D scene, and of an app with a screen', async () => {
  vi.stubGlobal('window', { cairvio: {} });
  const { firstShape, offered } = await import('../src/renderer/Studio');
  expect(offered(true, ['sprite'])).toEqual(['sprite', 'scene', 'screen', 'music']);
  expect(offered(false, ['scene', 'screen'])).toEqual(['screen', 'post', 'story', 'banner', 'scene']);
  expect([firstShape(false, ['scene']), firstShape(true, []), firstShape(true, ['scene']), firstShape(true, ['scene', 'sprite'])]).toEqual(['screen', 'sprite', 'scene', 'sprite']);
});
