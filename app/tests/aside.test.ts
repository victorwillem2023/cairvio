import { expect, test, vi } from 'vitest';
import type { BrowserWindow } from 'electron';

const right = { x: 1920, y: 0, width: 1920, height: 1080 }, left = { x: 0, y: 0, width: 1920, height: 1080 };
let screens = [left, right];
vi.mock('electron', () => ({ screen: {
  screenToDipRect: (_: unknown, r: object) => r, getPrimaryDisplay: () => ({ scaleFactor: 1 }), getAllDisplays: () => screens,
  getDisplayMatching: (r: { x: number; width: number }) => ({ id: r.x + r.width / 2 >= 1920 ? 2 : 1 }),
} }));
const { stepAside } = await import('../src/main/aside');
const gone = (ours: object, where?: { x: number; y: number; width: number; height: number }) => {
  const minimize = vi.fn();
  stepAside({ isMinimized: () => false, isVisible: () => true, getBounds: () => ours, minimize } as unknown as BrowserWindow, where);
  return minimize.mock.calls.length === 1;
};

test('Cairvio steps aside only for a program that lies over it', () => {
  const ours = { x: 100, y: 100, width: 1360, height: 880 };
  expect(gone(ours, { x: -8, y: -8, width: 1936, height: 1056 })).toBe(true);
  expect(gone(ours, right)).toBe(false);
  expect(gone({ x: 0, y: 0, width: 960, height: 1040 }, { x: 952, y: 0, width: 968, height: 1040 })).toBe(false);
});
test('without a place it does so only when there is one screen', () => {
  expect(gone(left)).toBe(false);
  screens = [left];
  expect(gone(left)).toBe(true);
});
