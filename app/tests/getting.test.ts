import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { getNeed, nameGodot } from '../src/engine/getting';
import type { FreeTool } from '../src/shared/types';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
/** A computer after winget: `linked` when Windows may make links. */
function after(linked: boolean) {
  const home = temp(), env = { USERPROFILE: home, LOCALAPPDATA: join(home, 'local'), PATH: '' }, base = join(env.LOCALAPPDATA, 'Microsoft/WinGet');
  const own = join(base, 'Packages/GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe');
  mkdirSync(own, { recursive: true });
  for (const f of ['Godot_v4.9-stable_win64.exe', 'Godot_v4.10-stable_win64.exe', 'Godot_v4.10-stable_win64_console.exe']) writeFileSync(join(own, f), f);
  if (linked) { mkdirSync(join(base, 'Links')); writeFileSync(join(base, 'Links/godot.exe'), ''); }
  return { env, links: join(base, 'Links'), named: join(home, 'Godot/Godot.exe') };
}

test('Godot is found after winget, with its link and without one', () => {
  const a = after(true);
  expect(nameGodot(a.env)).toBe(true);
  expect(a.env.PATH).toBe(a.links);
  expect(existsSync(a.named), 'a tool that doesn’t know the link finds it too').toBe(true);
  const b = after(false);
  expect(nameGodot(b.env)).toBe(true);
  expect(readFileSync(b.named, 'utf8')).toBe('Godot_v4.10-stable_win64.exe');
  // a newer one takes its place, and one of the person's own never does
  const newer = join(b.env.LOCALAPPDATA, 'Microsoft/WinGet/Packages/GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe/Godot_v5.0-stable_win64.exe');
  writeFileSync(newer, 'five');
  nameGodot(b.env);
  expect(readFileSync(b.named, 'utf8')).toBe('five');
  const c = after(false);
  mkdirSync(join(c.named, '..'));
  writeFileSync(c.named, 'my own');
  expect(nameGodot(c.env)).toBe(true);
  expect(readFileSync(c.named, 'utf8')).toBe('my own');
  expect(nameGodot({ USERPROFILE: temp(), LOCALAPPDATA: temp(), PATH: '' })).toBe(false);
});

test('only what Cairvio itself names is fetched, once for two presses, and it says honestly whether it is there', async () => {
  let here = false;
  const list = async () => [{ name: 'uv-thing', needs: [{ name: 'uv', web: 'w', winget: 'a.uv', here }, { name: 'Unity', web: 'w', here: false }] }] as FreeTool[];
  const get = vi.fn(async () => { await new Promise((r) => setTimeout(r, 20)); here = true; }), parts = vi.fn(async () => undefined);
  await expect(getNeed('uv-thing', 'Unity', { list, get, parts })).rejects.toThrow('can’t get that one');
  await expect(getNeed('other', 'uv', { list, get, parts })).rejects.toThrow('can’t get that one');
  expect(await Promise.all([1, 2].map(() => getNeed('uv-thing', 'uv', { list, get, parts })))).toEqual([true, true]);
  expect(get.mock.calls).toEqual([['a.uv']]);
  here = false;
  expect(await getNeed('uv-thing', 'uv', { list, get: async () => undefined, parts })).toBe(false);
  expect(parts).not.toHaveBeenCalled();
  // Godot also gets what it needs to show a game in a page
  const { env } = after(false);
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const godot = async () => [{ name: 'godot', needs: [{ name: 'Godot', web: 'w', winget: 'g', here: true }] }] as FreeTool[];
  expect(await getNeed('godot', 'Godot', { list: godot, get, parts })).toBe(true);
  vi.unstubAllEnvs();
  expect(parts).toHaveBeenCalledTimes(1);
});
