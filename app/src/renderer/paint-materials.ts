import type { PaintMaterial } from '../shared/paint';
import { MOST_MATERIALS } from '../shared/paint-mask';

const found = import.meta.glob<{ default: PaintMaterial }>('./paint-materials/*.ts', { eager: true });
/** Every material that can be painted. One is a file in the folder paint-materials, and nothing else has to know it. */
export const PAINTS: PaintMaterial[] = Object.entries(found).sort(([a], [b]) => a.localeCompare(b)).map(([, m]) => m.default).filter((m) => m?.name && m.glsl.includes('void lay(')).slice(0, MOST_MATERIALS);
