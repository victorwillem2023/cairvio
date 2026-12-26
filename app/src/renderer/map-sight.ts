import { inSight, type Box } from '../shared/maproom';
import type { useCamera } from './useCamera';

/** What can really be seen of the map, with everything that lies over it taken off. */
export function sightOf(camera: ReturnType<typeof useCamera>) {
  /** In the window. */
  const clear = (): Box | null => {
    const { size, box } = camera, at = box.current?.getBoundingClientRect();
    if (!at) return null;
    const edge = (what: string, side: 'left' | 'top' | 'bottom') => [...document.querySelectorAll(what)].map((e) => e.getBoundingClientRect()[side] - (side === 'left' ? at.left : at.top));
    return { left: 20, top: Math.max(0, ...edge('.pmap > .crumb', 'bottom')) + 20, right: Math.min(size.width, ...edge('.whopanel, .pm-picked', 'left')) - 20, bottom: Math.min(size.height, ...edge('.pmap .ideas-now, .pmap > .pzoom', 'top')) - 14 };
  };
  return {
    /** On the map itself. */
    sight: (): Box | null => { const { cam } = camera, c = clear(); return cam && c && { left: (c.left - cam.x) / cam.k, top: (c.top - cam.y) / cam.k, right: (c.right - cam.x) / cam.k, bottom: (c.bottom - cam.y) / cam.k }; },
    /** Brings a place on the map in sight, when it isn't yet. */
    show: (b: Box) => { const { cam } = camera, c = clear(); if (cam && c) camera.go(inSight(cam, b, c)); },
  };
}
