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
