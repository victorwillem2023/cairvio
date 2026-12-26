import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { externalAppsOf, externalRoster, matchExternalWindow, OVERLAY_FOLDED, OVERLAY_WIDE, overlayBounds, type ForegroundWindow, type PluginMeta, type Rect } from '../src/engine/ext-apps';
import { parseWindowProbe, readForegroundWindow } from '../src/engine/ext-windows';
import { createExternalOverlay, type OverlayWin } from '../src/engine/ext-controller';
import { Store } from '../src/engine/store';
import { FIRST_TEAM } from '../src/shared/roles';
import type { ExternalWho, SessionInfo } from '../src/shared/types';

const win = (over: Partial<ForegroundWindow> = {}): ForegroundWindow => ({
  pid: 4242, processName: 'blender', title: 'hero.blend - Blender 4.3',
  bounds: { x: 100, y: 50, width: 1400, height: 900 }, minimized: false, ...over,
});

function fakeOverlayWin() {
  let visible = false, focused = false, destroyed = false, bounds: Rect | null = null;
  const sent: { channel: string; data: unknown }[] = [];
  const w: OverlayWin = {
    setBounds: (r) => { bounds = r; },
    showInactive: () => { visible = true; },
    hide: () => { visible = false; focused = false; },
    isVisible: () => visible,
    isFocused: () => focused,
    isDestroyed: () => destroyed,
    send: (channel, data) => { sent.push({ channel, data }); },
    destroy: () => { destroyed = true; visible = false; focused = false; },
  };
  return {
    w,
    get visible() { return visible; },
    set focused(v: boolean) { focused = v; },
    get destroyed() { return destroyed; },
    get bounds() { return bounds; },
    sent,
  };
}

describe('externalAppsOf', () => {
  it('derives matchers dynamically from bundled plugin manifests without false browser or runtime matches', () => {
    const dir = join(import.meta.dirname, '../../templates/plugins');
    const plugins: PluginMeta[] = readdirSync(dir).map((name) => {
      const m = JSON.parse(readFileSync(join(dir, name, 'plugin.json'), 'utf8')) as PluginMeta;
      return { ...m, state: 'on' };
    });
    const apps = externalAppsOf(plugins);
    const ids = apps.map((a) => a.id).sort();
    expect(ids).toEqual(['blender', 'flstudio', 'fmod', 'godot', 'love', 'reaper', 'synkopa', 'unity', 'unreal', 'wwise']);
    expect(apps.find((a) => a.id === 'flstudio')?.processes).toContain('fl64');
    expect(apps.find((a) => a.id === 'blender')?.processes).not.toContain('uvx');
    expect(apps.find((a) => a.id === 'godot')?.processes).not.toContain('npx');
    expect(ids).not.toContain('shorts');
    expect(ids).not.toContain('music');
    expect(ids).not.toContain('jira');
  });

  it('works dynamically for a brand-new custom plugin with zero code changes', () => {
    const apps = externalAppsOf([
      { name: 'my-cad', title: 'My CAD', state: 'on', needs: [{ name: 'My CAD', programs: ['mycad'], places: ['/Applications/My CAD.app'] }, { name: 'Node.js', programs: ['node'] }] },
      { name: 'disabled-app', title: 'Disabled App', state: 'off', needs: [{ name: 'Disabled App', programs: ['disabled'] }] },
      { name: 'changed-app', title: 'Changed App', state: 'changed', needs: [{ name: 'Changed App', programs: ['changed'] }] },
    ]);
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({ id: 'my-cad', title: 'My CAD' });
    expect(apps[0]!.processes).toContain('mycad');
    expect(apps[0]!.processes).not.toContain('node');
    expect(matchExternalWindow(win({ processName: 'mycad.exe', title: 'wheel.step - My CAD' }), apps)?.id).toBe('my-cad');
  });
  it('does not false-match short helper needs by interior substring (e.g. git inside digital-paint)', () => {
    const apps = externalAppsOf([
      { name: 'digital-paint', title: 'Digital Paint', state: 'on', needs: [{ name: 'Git', programs: ['git'] }] },
    ]);
    expect(apps).toEqual([]);
  });
});

describe('matchExternalWindow', () => {
  const apps = externalAppsOf([
    { name: 'blender', title: 'Blender', state: 'on', needs: [{ name: 'Blender', programs: ['blender'] }] },
    { name: 'godot', title: 'Godot', state: 'on', needs: [{ name: 'Godot', programs: ['godot'] }] },
    { name: 'unity', title: 'Unity', state: 'on', needs: [{ name: 'Unity', places: ['%ProgramFiles%/Unity/Hub/Editor'] }, { name: 'Unity CLI', programs: ['unity'] }] },
    { name: 'unreal', title: 'Unreal', state: 'on', needs: [{ name: 'Unreal Engine', places: ['%ProgramFiles%/Epic Games/UE_*'] }] },
    { name: 'flstudio', title: 'FL Studio', state: 'on', needs: [{ name: 'FL Studio', programs: ['FL64'] }] },
    { name: 'my-cad', title: 'My CAD', state: 'on', needs: [{ name: 'My CAD', programs: ['mycad'] }] },
  ]);

  it('matches by process name including versioned binaries and suffixes', () => {
    expect(matchExternalWindow(win({ processName: 'blender.exe' }), apps)?.title).toBe('Blender');
    expect(matchExternalWindow(win({ processName: 'Godot_v4.5-stable_win64', title: 'Game - Godot Engine' }), apps)?.title).toBe('Godot');
    expect(matchExternalWindow(win({ processName: 'UnrealEditor', title: 'World - Unreal Editor' }), apps)?.title).toBe('Unreal');
    expect(matchExternalWindow(win({ processName: 'FL64', title: 'Song - FL Studio 2024' }), apps)?.title).toBe('FL Studio');
  });

  it('matches by trailing app title segment only for generic runtimes or empty process names', () => {
    expect(matchExternalWindow(win({ processName: 'javaw', title: 'bracket.cad - My CAD' }), apps)?.title).toBe('My CAD');
    expect(matchExternalWindow(win({ processName: 'electron', title: 'hero.blend - Blender 4.3' }), apps)?.title).toBe('Blender');
    expect(matchExternalWindow(win({ processName: '', title: 'hero.blend - Blender 4.3' }), apps)?.title).toBe('Blender');
  });

  it('rejects unrelated desktop apps even when their window title matches a plugin app name', () => {
    expect(matchExternalWindow(win({ processName: 'Spotify', title: 'Blender' }), apps)).toBeNull();
    expect(matchExternalWindow(win({ processName: 'Safari', title: 'Docs - Unity 6' }), apps)).toBeNull();
    expect(matchExternalWindow(win({ processName: 'Discord', title: 'Blender' }), apps)).toBeNull();
    expect(matchExternalWindow(win({ processName: 'WindowsTerminal', title: 'Blender' }), apps)).toBeNull();
  });

  it('ignores Cairvio own PID, minimized windows, empty bounds, and unrelated apps', () => {
    expect(matchExternalWindow(win({ pid: 9999 }), apps, { ownPid: 9999 })).toBeNull();
    expect(matchExternalWindow(win({ minimized: true }), apps)).toBeNull();
    expect(matchExternalWindow(win({ bounds: { x: 0, y: 0, width: 0, height: 800 } }), apps)).toBeNull();
    expect(matchExternalWindow(win({ processName: 'chrome', title: 'Blender 4.3 Docs - Google Chrome' }), apps)).toBeNull();
    expect(matchExternalWindow(win({ processName: 'explorer', title: 'blender' }), apps)).toBeNull();
    expect(matchExternalWindow(win({ processName: 'notepad', title: 'notes.txt - Notepad' }), apps)).toBeNull();
  });

  it('skips Godot when Cairvio atop overlay is already open in Godot', () => {
    const godotWin = win({ processName: 'Godot_v4.5', title: 'Town - Godot Engine' });
    expect(matchExternalWindow(godotWin, apps, { godotAtopOpen: true })).toBeNull();
    expect(matchExternalWindow(godotWin, apps, { godotAtopOpen: false })?.id).toBe('godot');
  });
});

describe('overlayBounds', () => {
  it('positions cleanly on the right edge for wide (214px) and folded (74px) modes', () => {
    const area: Rect = { x: 0, y: 0, width: 1920, height: 1080 };
    const wide = overlayBounds(area, false, 300);
    const small = overlayBounds(area, true, 300);
    expect(wide).toEqual({ x: 1920 - OVERLAY_WIDE - 14, y: 48, width: 214, height: 300 });
    expect(small).toEqual({ x: 1920 - OVERLAY_FOLDED - 14, y: 48, width: 74, height: 300 });
  });

  it('clamps cleanly inside small windows and supports negative monitor coordinates', () => {
    const tiny = overlayBounds({ x: 100, y: 100, width: 160, height: 120 }, false, 400);
    expect(tiny.x).toBeGreaterThanOrEqual(100);
    expect(tiny.x + tiny.width).toBeLessThanOrEqual(260);
    expect(tiny.y).toBeGreaterThanOrEqual(100);
    expect(tiny.y + tiny.height).toBeLessThanOrEqual(220);

    const leftScreen = overlayBounds({ x: -1920, y: 0, width: 1920, height: 1080 }, false, 240);
    expect(leftScreen.x).toBe(-1920 + 1920 - 214 - 14);
    expect(leftScreen.width).toBe(214);
  });
});

describe('parseWindowProbe', () => {
  it('parses valid Windows, macOS, and Linux xdotool probe outputs', () => {
    expect(parseWindowProbe('1234\t0\t-100\t20\t1280\t720\tblender\thero.blend - Blender 4.3\n')).toEqual({
      pid: 1234, minimized: false, bounds: { x: -100, y: 20, width: 1280, height: 720 }, processName: 'blender', title: 'hero.blend - Blender 4.3',
    });
    expect(parseWindowProbe('5678\ttrue\t0\t0\t0\t0\tBlender\tBlender')).toEqual({
      pid: 5678, minimized: true, bounds: { x: 0, y: 0, width: 0, height: 0 }, processName: 'Blender', title: 'Blender',
    });
    expect(parseWindowProbe('10485765\n7777\nMy Song - REAPER\nWINDOW=10485765\nX=10\nY=30\nWIDTH=1200\nHEIGHT=800\nSCREEN=0\n', 'reaper')).toEqual({
      pid: 7777, minimized: false, bounds: { x: 10, y: 30, width: 1200, height: 800 }, processName: 'reaper', title: 'My Song - REAPER',
    });
  });

  it('returns null for empty, malformed, zero-pid, or non-minimized empty-size outputs', () => {
    expect(parseWindowProbe('')).toBeNull();
    expect(parseWindowProbe('   \n  ')).toBeNull();
    expect(parseWindowProbe('not valid output')).toBeNull();
    expect(parseWindowProbe('0\t0\t0\t0\t800\t600\tblender\tBlender')).toBeNull();
    expect(parseWindowProbe('1234\t0\t0\t0\t0\t600\tblender\tBlender')).toBeNull();
    expect(parseWindowProbe('1234\tmaybe\t0\t0\t800\t600\tblender\tBlender')).toBeNull();
  });
});

describe('externalRoster', () => {
  it('lists You in the external app, active sessions first, and awake team roles', () => {
    const sessions: SessionInfo[] = [
      { id: 's1', project: '/p', title: 'Rig character', state: 'working', stages: [], updated: 1 },
      { id: 's2', project: '/p', title: 'Pick lighting', state: 'needs-you', stages: [], updated: 2 },
      { id: 's3', project: '/p', title: 'Old talk', state: 'quiet', stages: [], updated: 3 },
      { id: 's4', project: '/p', title: 'Closed talk', state: 'working', closed: 10, stages: [], updated: 4 },
    ];
    const team = FIRST_TEAM.map((m) => (m.id === 'seller' ? { ...m, paused: true as const } : m));
    const list = externalRoster({ appTitle: 'Blender', team, game: true, sessions });
    expect(list[0]).toMatchObject({ kind: 'you', name: 'You', says: 'In Blender' });
    expect(list[1]).toMatchObject({ kind: 'session', id: 's1', is: 'busy' });
    expect(list[2]).toMatchObject({ kind: 'session', id: 's2', is: 'asks' });
    expect(list.some((e) => e.id === 's3' || e.id === 's4')).toBe(false);
    expect(list.some((e) => e.kind === 'agent' && e.name === 'Player')).toBe(true);
    expect(list.some((e) => e.kind === 'agent' && e.id === 'seller')).toBe(false);
  });
});

describe('ExternalOverlayController lifecycle', () => {
  it('shows on match, folds/unfolds, routes clicks to Cairvio, hides on switch/minimize, and cleans up timers', async () => {
    const fake = fakeOverlayWin();
    let current: ForegroundWindow | null = win({ processName: 'mycad', title: 'wheel - My CAD' });
    let godotOpen = false;
    let enabled = true;
    const called: [string, string][] = [];
    const opened: string[] = [];
    const stopSpy = vi.fn();
    let emit: ((w: ForegroundWindow | null) => void) | null = null;
    const apps = externalAppsOf([
      { name: 'my-cad', title: 'My CAD', state: 'on', needs: [{ name: 'My CAD', programs: ['mycad'] }] },
      { name: 'godot', title: 'Godot', state: 'on', needs: [{ name: 'Godot', programs: ['godot'] }] },
    ]);

    const ctrl = createExternalOverlay({
      demo: false,
      enabled: () => enabled,
      project: () => '/proj/cad',
      apps: async () => apps,
      godotAtopOpen: () => godotOpen,
      roster: (_p, appTitle) => externalRoster({ appTitle, team: FIRST_TEAM, game: false, sessions: [] }),
      createWindow: async () => fake.w,
      watch: (cb) => { emit = cb; return stopSpy; },
      probe: async () => current,
      ownPid: 100,
      onCall: (p, r) => called.push([p, r]),
      onSession: (id) => opened.push(id),
    });

    ctrl.start();
    expect(emit).toBeTruthy();

    await ctrl.pollOnce();
    expect(fake.visible).toBe(true);
    expect(fake.bounds?.width).toBe(214);
    expect((fake.sent.at(-1)?.data as ExternalWho).entries[0]?.says).toBe('In My CAD');

    // Keep overlay visible when user clicks the overlay window itself (ownPid + overlay focused)
    fake.focused = true;
    current = win({ pid: 100, processName: 'electron', title: 'Cairvio' });
    await ctrl.pollOnce();
    expect(fake.visible).toBe(true);

    // Fold to 74px wide
    ctrl.fold(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(fake.bounds?.width).toBe(74);
    expect((fake.sent.at(-1)?.data as ExternalWho).folded).toBe(true);

    // Clicking an agent hides overlay and brings Cairvio forward on that role
    ctrl.clickCall('doubter');
    expect(fake.visible).toBe(false);
    expect(called).toEqual([['/proj/cad', 'doubter']]);

    // Clicking a session hides overlay and brings Cairvio forward on that session
    ctrl.clickSession('sess-9');
    expect(opened).toEqual(['sess-9']);

    // Show again, then hide on minimize and on unrelated app
    current = win({ processName: 'mycad', title: 'wheel - My CAD' });
    await ctrl.pollOnce();
    expect(fake.visible).toBe(true);
    current = win({ processName: 'mycad', title: 'wheel - My CAD', minimized: true });
    await ctrl.pollOnce();
    expect(fake.visible).toBe(false);

    // Skip Godot when atop is open
    godotOpen = true;
    current = win({ processName: 'Godot_v4.5', title: 'Game - Godot Engine' });
    await ctrl.pollOnce();
    expect(fake.visible).toBe(false);

    // Toggle off in Settings stops watcher
    enabled = false;
    ctrl.setEnabled(false);
    expect(stopSpy).toHaveBeenCalledTimes(1);

    // Close destroys window cleanly
    ctrl.close();
    expect(fake.destroyed).toBe(true);
  });

  it('never starts or creates a window in practice/demo mode', async () => {
    const createWindow = vi.fn(async () => fakeOverlayWin().w);
    const watch = vi.fn(() => () => undefined);
    const ctrl = createExternalOverlay({
      demo: true,
      enabled: () => true,
      project: () => '/proj/practice',
      apps: async () => externalAppsOf([{ name: 'blender', title: 'Blender', state: 'on', needs: [{ name: 'Blender', programs: ['blender'] }] }]),
      godotAtopOpen: () => false,
      roster: () => [],
      createWindow,
      watch,
      probe: async () => win(),
      onCall: () => undefined,
      onSession: () => undefined,
    });

    ctrl.start();
    await ctrl.pollOnce();
    expect(watch).not.toHaveBeenCalled();
    expect(createWindow).not.toHaveBeenCalled();
    ctrl.close();
  });

  it('short-circuits before calling apps() when own window, minimized, or null is in front', async () => {
    const appsSpy = vi.fn(async () => externalAppsOf([{ name: 'blender', title: 'Blender', state: 'on', needs: [{ name: 'Blender', programs: ['blender'] }] }]));
    const ctrl = createExternalOverlay({
      demo: false, enabled: () => true, project: () => '/proj/a', apps: appsSpy, godotAtopOpen: () => false,
      roster: () => [], createWindow: async () => fakeOverlayWin().w, ownPid: 777, onCall: () => undefined, onSession: () => undefined,
    });
    await ctrl.handleWindow(null);
    await ctrl.handleWindow(win({ pid: 777, processName: 'electron', title: 'Cairvio' }));
    await ctrl.handleWindow(win({ minimized: true }));
    expect(appsSpy).not.toHaveBeenCalled();
    ctrl.close();
  });

  it('does not leave overlay stuck visible when disabled mid-flight during async apps/roster', async () => {
    const fake = fakeOverlayWin();
    let enabled = true;
    let resolveApps!: (list: ReturnType<typeof externalAppsOf>) => void;
    const appsPromise = new Promise<ReturnType<typeof externalAppsOf>>((r) => { resolveApps = r; });
    const ctrl = createExternalOverlay({
      demo: false, enabled: () => enabled, project: () => '/proj/a', apps: () => appsPromise, godotAtopOpen: () => false,
      roster: (_p, appTitle) => externalRoster({ appTitle, team: FIRST_TEAM, game: false, sessions: [] }),
      createWindow: async () => fake.w, ownPid: 100, onCall: () => undefined, onSession: () => undefined,
    });
    const pending = ctrl.handleWindow(win({ processName: 'blender', title: 'Blender' }));
    enabled = false;
    ctrl.setEnabled(false);
    resolveApps(externalAppsOf([{ name: 'blender', title: 'Blender', state: 'on', needs: [{ name: 'Blender', programs: ['blender'] }] }]));
    await pending;
    expect(fake.visible).toBe(false);
    ctrl.close();
  });

  it('cancels an in-flight handleWindow when the open project changes before active is set', async () => {
    const fake = fakeOverlayWin();
    let project = '/proj/a';
    let resolveApps!: (list: ReturnType<typeof externalAppsOf>) => void;
    const appsPromise = new Promise<ReturnType<typeof externalAppsOf>>((r) => { resolveApps = r; });
    const ctrl = createExternalOverlay({
      demo: false, enabled: () => true, project: () => project, apps: () => appsPromise, godotAtopOpen: () => false,
      roster: (_p, appTitle) => externalRoster({ appTitle, team: FIRST_TEAM, game: false, sessions: [] }),
      createWindow: async () => fake.w, ownPid: 100, onCall: () => undefined, onSession: () => undefined,
    });
    const pending = ctrl.handleWindow(win({ processName: 'blender', title: 'Blender' }));
    project = '/proj/b';
    ctrl.setProject('/proj/b');
    resolveApps(externalAppsOf([{ name: 'blender', title: 'Blender', state: 'on', needs: [{ name: 'Blender', programs: ['blender'] }] }]));
    await pending;
    expect(fake.visible).toBe(false);
    ctrl.close();
  });

  it('re-sends payload and bounds when the overlay window is recreated after destroy', async () => {
    const first = fakeOverlayWin(), second = fakeOverlayWin();
    let count = 0;
    const ctrl = createExternalOverlay({
      demo: false, enabled: () => true, project: () => '/proj/a',
      apps: async () => externalAppsOf([{ name: 'blender', title: 'Blender', state: 'on', needs: [{ name: 'Blender', programs: ['blender'] }] }]),
      godotAtopOpen: () => false,
      roster: (_p, appTitle) => externalRoster({ appTitle, team: FIRST_TEAM, game: false, sessions: [] }),
      createWindow: async () => (++count === 1 ? first.w : second.w),
      ownPid: 100, onCall: () => undefined, onSession: () => undefined,
    });
    const w = win({ processName: 'blender', title: 'Blender' });
    await ctrl.handleWindow(w);
    expect(first.visible).toBe(true);
    expect(first.sent.length).toBe(1);
    // Simulate unexpected external destroy/crash of the overlay window
    first.w.destroy();
    await ctrl.handleWindow(w);
    expect(second.visible).toBe(true);
    expect(second.bounds).toEqual(overlayBounds(w.bounds, false, 260));
    expect(second.sent.length).toBe(1);
    expect((second.sent[0]!.data as ExternalWho).app).toBe('Blender');
    ctrl.close();
  });

  it('dispatches platform probes gracefully and persists overlay preference in Store', async () => {
    const winRes = await readForegroundWindow('win32', async (_f, _a, opts) => {
      expect(opts.windowsHide).toBe(true);
      return '222\t0\t10\t20\t1000\t700\tblender\tScene - Blender 4.3';
    });
    expect(winRes?.processName).toBe('blender');
    const macDenied = await readForegroundWindow('darwin', async () => null);
    expect(macDenied).toBeNull();

    const dir = mkdtempSync(join(tmpdir(), 'ext-store-'));
    try {
      const file = join(dir, 'cairvio.json');
      const s1 = new Store(file);
      expect(s1.overlay).toBe(true);
      s1.overlay = false;
      const s2 = new Store(file);
      expect(s2.overlay).toBe(false);
      s2.overlay = true;
      expect(new Store(file).overlay).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
