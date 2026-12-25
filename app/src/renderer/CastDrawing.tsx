import { useMemo } from 'react';
import { drawLook, outline, tallOf, wideOf, type Cast as All, type Look, type Member, type Way } from '../shared/cast';
import type { Mood, View } from '../shared/figure';

export type Tab = 'sheet' | 'three' | 'moves' | 'game';
/** What each page about one character gets. */
export interface CastProps {
  m: Member; cast: All; project: string; busy: string; change: (how: (m: Member) => Member, tag?: string) => void; onBoard: () => void;
  ask: <T>(what: string, run: () => Promise<T>, done: (v: T) => void) => Promise<void>; onCard: (way: Way) => void; to: (tab: Tab) => void;
}

/** Someone as a picture. `scale`: how many pixels a centimetre is. `face`: only the head. */
export function Drawing({ look, view = 'front', mood = 'calm', scale, face, shape }: { look: Look; view?: View; mood?: Mood; scale?: number; face?: boolean; shape?: boolean }) {
  const src = useMemo(() => {
    const body = drawLook(look, view, mood), half = face ? look.head * .82 : wideOf(look) / 2 + 3, top = tallOf(look) + 2, high = face ? top - look.height + look.head * 1.25 : top + 2;
    return { w: half * 2, h: high, url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-half} ${-top} ${half * 2} ${high}" width="${half * 2}" height="${high}">${shape ? outline(body, '#e9e4d6') : body}</svg>`)}` };
  }, [look, view, mood, face, shape]);
  return <img src={src.url} alt="" draggable={false} {...(scale ? { style: { width: src.w * scale, height: src.h * scale } } : {})} />;
}
