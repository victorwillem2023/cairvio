import type { Doc } from './types';

/** How much of the code a page is about moved on, from 0 to 1. A name that is gone counts as moved. */
export const drift = (d: Pick<Doc, 'named' | 'moved' | 'gone'>) => (d.moved.length + d.gone.length) / Math.max(d.named + d.gone.length, 1);
/** Most of a page's code changed: worth reading again. One small change in thirty files is not. */
export const worthALook = (d: Pick<Doc, 'named' | 'moved' | 'gone'>) => drift(d) >= 0.4 && d.moved.length + d.gone.length > 1;
