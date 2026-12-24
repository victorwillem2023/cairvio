import { screen, type BrowserWindow, type Rectangle } from 'electron';

/** The window of another program, in the pixels that windows of this program count in. */
export function inDips({ x, y, width, height }: Rectangle): Rectangle {
  if (process.platform === 'win32') return screen.screenToDipRect(null, { x, y, width, height });
  const by = screen.getPrimaryDisplay().scaleFactor;
  return { x: Math.round(x / by), y: Math.round(y / by), width: Math.round(width / by), height: Math.round(height / by) };
}

/** Whether one window lies over the other for more than an edge. A window that fills its screen sticks out a little on the next one. */
export function overEachOther(a: Rectangle, b: Rectangle): boolean {
  const shared = (from: number, long: number, other: number, its: number) => Math.min(from + long, other + its) - Math.max(from, other);
  return shared(a.x, a.width, b.x, b.width) > 40 && shared(a.y, a.height, b.y, b.height) > 40;
}

/**
 * Takes Cairvio out of the way once the person went to a real program, and only where it is in the way: side by side or on two screens both stay.
 * `where`: the window of that program in real pixels. Work goes on meanwhile, and a question flashes in the taskbar and gives a notice.
 */
export function stepAside(win: BrowserWindow | null, where?: Rectangle): void {
  if (!win || win.isMinimized() || !win.isVisible()) return;
  if (where) {
    const its = inDips(where), ours = win.getBounds();
    if (screen.getDisplayMatching(its).id !== screen.getDisplayMatching(ours).id || !overEachOther(its, ours)) return;
  } else if (screen.getAllDisplays().length > 1) return;
  win.minimize();
}
