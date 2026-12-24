import { useEffect, type RefObject } from 'react';

const { cairvio } = window;
const PHONE = { width: 390, height: 844 };

/** Keeps the running app over this element. The page itself is drawn by the program, in the room this leaves for it. */
export function useRoom(room: RefObject<HTMLElement | null>, open: boolean, phone: boolean) {
  useEffect(() => {
    const el = room.current;
    if (!el || !open) return;
    const put = () => {
      const r = el.getBoundingClientRect();
      const fit = phone ? Math.min(1, (r.height - 32) / PHONE.height, (r.width - 32) / PHONE.width) : 1;
      const [width, height] = phone ? [PHONE.width * fit, PHONE.height * fit] : [r.width, r.height];
      void cairvio.app.put({ x: r.left + (r.width - width) / 2, y: r.top + (r.height - height) / 2, width, height, phone });
    };
    const watch = new ResizeObserver(put);
    watch.observe(el);
    put();
    return () => { watch.disconnect(); void cairvio.app.put(null); };
  }, [open, phone]);
}

const EDGE = 8, NARROW = 240;

/** How far a menu has to go to the left to stay beside the app, how wide it can be there, and whether it still lies over the app. */
export function besideApp(menu: { left: number; right: number }, app: { left: number; right: number }): { by: number; wide?: number; over: boolean } {
  if (menu.right <= app.left || menu.left >= app.right) return { by: 0, over: false };
  const room = app.left - 2 * EDGE;
  if (menu.right - menu.left <= room) return { by: menu.right - app.left + EDGE, over: false };
  return room >= NARROW ? { by: menu.left - EDGE, wide: room, over: false } : { by: 0, over: true };
}

/** The app is drawn over everything in its room, menus too. So a menu that opens there moves aside, and where it can't, the app steps back until it closes. */
export function useMenusClear(room: RefObject<HTMLElement | null>) {
  useEffect(() => {
    // a window that opens closes the menu, and keeps the app away itself
    let over: EventTarget | null = null;
    const toggled = (e: Event) => {
      const menu = e.target as HTMLElement;
      if (!menu.matches?.('.menu') || !room.current) return;
      menu.style.translate = menu.style.maxWidth = '';
      if ((e as ToggleEvent).newState !== 'open') { if (over === menu) { over = null; if (!document.querySelector('dialog:modal')) void cairvio.app.cover(false); } return; }
      const at = menu.getBoundingClientRect(), app = room.current.getBoundingClientRect();
      if (at.bottom <= app.top || at.top >= app.bottom) return;
      const to = besideApp(at, app);
      if (!to.over) { if (to.by) menu.style.translate = `${-to.by}px 0`; if (to.wide) menu.style.maxWidth = `${to.wide}px`; return; }
      over = menu;
      void cairvio.app.cover(true);
    };
    document.addEventListener('toggle', toggled, true);
    return () => { document.removeEventListener('toggle', toggled, true); if (over) void cairvio.app.cover(false); };
  }, []);
}
