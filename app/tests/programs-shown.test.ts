import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const screen = vi.hoisted(() => ({ windows: [] as { id: string; name: string }[], taken: [] as string[] }));
vi.mock('electron', () => ({
  desktopCapturer: { getSources: async () => screen.windows },
  systemPreferences: { getMediaAccessStatus: () => 'granted' },
  nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  shell: { openPath: async () => '' },
  BrowserWindow: class {
    give: (r: object, cb: (v: { video?: { name: string } }) => void) => void = () => undefined;
    webContents = { setWindowOpenHandler: () => undefined, session: { setDisplayMediaRequestHandler: (h: typeof this.give) => { this.give = h; } },
      executeJavaScript: async () => { this.give({}, ({ video }) => screen.taken.push(video!.name)); return `data:image/jpeg;base64,${screen.taken.length}`; } };
    loadFile = async () => undefined; isDestroyed = () => false; destroy = () => undefined;
  },
}));
import { handlePrograms } from '../src/main/programs';
import type { ProgramNow } from '../src/shared/types';

let open: (s: string) => Promise<string>, aside = 0;
let dir: string, now: ProgramNow | null, n = 0, p: ReturnType<typeof handlePrograms>;
beforeEach(() => {
  vi.stubEnv('WAYLAND_DISPLAY', ''); vi.stubEnv('XDG_SESSION_TYPE', '');
  dir = mkdtempSync(join(tmpdir(), 'programs-')); now = null; aside = 0; screen.windows = []; screen.taken = [];
  p = handlePrograms((name, run) => { if (name === 'program-open') open = run as never; }, { aside: () => { aside++; }, keeps: join(dir, 'keeps'), folders: async () => [dir], tell: (t) => { now = 'gone' in t ? null : t; } });
});
afterEach(() => { p.close(); vi.useRealTimers(); vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });
const starts = (name: string, input: object) => { const id = `t${++n}`; p.heard('s', { type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } } as unknown as SDKMessage); return id; };
const ends = (id: string, content: unknown = 'ok', failed = false) => { p.heard('s', { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: failed }] } } as unknown as SDKMessage); return new Promise((r) => setTimeout(r, 360)); };
const blender = (failed = false) => ends(starts('mcp__blender__execute_blender_code', { code: 'x' }), 'ok', failed);
const UNSAVED = { id: 'window:7:0', name: '(Unsaved) - Blender 5.1' };

it('takes a picture of that window alone after each step, and keeps the last one with its age when the window goes', async () => {
  screen.windows = [{ id: 'window:1:0', name: 'My bank - Google Chrome' }, UNSAVED];
  await blender();
  expect(now).toMatchObject({ program: 'Blender', how: 'window', picture: 'data:image/jpeg;base64,1' });
  const { at } = now!;
  screen.windows = [];
  await blender();
  expect(now).toMatchObject({ how: 'away', at, picture: 'data:image/jpeg;base64,1' });
  expect(screen.taken).toEqual([UNSAVED.name]);
});

it('never takes one of the person’s own file', async () => {
  screen.windows = [{ id: 'window:1:0', name: 'cake [/own/cake.blend] - Blender 5.1' }];
  await blender();
  expect(now).toMatchObject({ how: 'other' });
  expect(screen.taken).toEqual([]);
});

it('says nothing about a step that was refused', async () => {
  screen.windows = [UNSAVED];
  await blender(true);
  expect(now).toBeNull();
  expect(screen.taken).toEqual([]);
});

it('says that it runs without a window only as long as that is so', async () => {
  writeFileSync(join(dir, 'tower.blend'), 'x');
  await ends(starts('Bash', { command: 'blender -b tower.blend' }));
  expect(now).toMatchObject({ how: 'unseen', file: 'tower.blend' });
  expect([await open('s'), aside]).toEqual(['', 1]);
  screen.windows = [UNSAVED];
  await blender();
  expect(now).toMatchObject({ how: 'window' });
  screen.windows = [];
  await blender();
  expect(now).toMatchObject({ how: 'away' });
  now = null;
  await ends(starts('Bash', { command: 'godot --headless --import' }));
  expect(now).toBeNull();
});

it('clears it when new work begins, and takes none while the agent waits', async () => {
  screen.windows = [UNSAVED];
  await blender();
  vi.useFakeTimers();
  starts('mcp__blender__look', {});
  await vi.advanceTimersByTimeAsync(5100);
  expect(screen.taken).toHaveLength(2);
  p.works('s', false);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(screen.taken).toHaveLength(2);
  p.works('s', true);
  await vi.advanceTimersByTimeAsync(5100);
  expect(screen.taken).toHaveLength(3);
  p.heard('s', { type: 'result' } as SDKMessage);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(screen.taken).toHaveLength(3);
  expect(now).toMatchObject({ how: 'window' });
  p.heard('s', { type: 'assistant', message: { content: [{ type: 'text', text: 'Hi' }] } } as unknown as SDKMessage);
  expect(now).toBeNull();
});
