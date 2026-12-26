import type { BrowserWindow } from 'electron';
import { WINDOW_DOES, type WindowDoes } from '../shared/hear';

/** What the bar of the window does, for somebody who says it. Gives what it did, in words. */
export function windowDoes(w: BrowserWindow | null, to: WindowDoes): string {
  if (!w || !WINDOW_DOES.includes(to)) throw Error('The window can’t do that.');
  if (to === 'maximize') { if (w.isFullScreen()) w.setFullScreen(false); w.maximize(); return 'The window is as big as the screen'; }
  if (to === 'restore') { if (w.isFullScreen()) w.setFullScreen(false); if (w.isMinimized()) w.restore(); else w.unmaximize(); return 'The window is small again'; }
  if (to === 'minimize') { w.minimize(); return 'The window is put away'; }
  if (to === 'full screen' || to === 'leave full screen') { w.setFullScreen(to === 'full screen'); return to === 'full screen' ? 'Cairvio fills the whole screen' : 'Cairvio is in its window again'; }
  // it was asked first, and the answer is still read
  setTimeout(() => w.close(), 600);
  return 'Closing Cairvio';
}
