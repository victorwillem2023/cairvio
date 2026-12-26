import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Peek } from '../shared/types';
import type { LinkFace } from '../shared/links';
import { Markdown } from './Markdown';

/** Long enough that a mouse on its way to something else opens nothing. */
const REST = 260;
const WIDTH = 380, HEIGHT = 282, EDGE = 10;

/** A page of the project's own docs. */
export interface Leaf { title: string; text: string }

/** Tells which link the mouse rests on, and null as soon as it leaves. */
export function useHover(on: (a: HTMLAnchorElement | null) => void) {
  const wait = useRef<{ a: HTMLAnchorElement | null; timer: ReturnType<typeof setTimeout> | undefined }>({ a: null, timer: undefined });
  useEffect(() => () => clearTimeout(wait.current.timer), []);
  return (a: HTMLAnchorElement | null) => {
    if (a === wait.current.a) return;
    clearTimeout(wait.current.timer);
    wait.current = { a, timer: a ? setTimeout(() => on(a), REST) : undefined };
    if (!a) on(null);
  };
}

/** The page behind a link, beside it. It stays inside the part of the window the link is in, because the running app is drawn over everything. */
export function PeekCard({ link, face, box, onPeek }: { link: string; face: LinkFace; box: DOMRect; onPeek?: (link: string) => Promise<Leaf | null> }) {
  const [shown, setShown] = useState<{ peek?: Peek | null; leaf?: Leaf | null }>();
  useEffect(() => {
    let here = true;
    const got = link.includes(':') ? window.cairvio.peek(link).then((peek) => ({ peek })) : onPeek!(link).then((leaf) => ({ leaf }));
    got.catch(() => ({ peek: null })).then((s) => { if (here) setShown(s); });
    return () => { here = false; };
  }, [link, onPeek]);
  // a page that can't be shown gets no empty frame; rich links still show their short note
  const compact = Boolean(shown && !shown.peek && !shown.leaf);
  if (compact && !face.hint) return null;
  const right = document.querySelector('.live')?.getBoundingClientRect().left ?? innerWidth;
  const left = Math.max(EDGE, Math.min(box.left, right - WIDTH - EDGE));
  const tall = compact ? 44 : HEIGHT;
  const top = box.top > tall + EDGE * 2 ? box.top - tall - 8 : Math.min(box.bottom + 8, innerHeight - tall - EDGE);
  const title = shown?.leaf?.title || shown?.peek?.title || face.name;
  const sub = face.hint && face.hint !== title ? face.hint : face.at && face.at !== title ? face.at : undefined;
  return createPortal(
    <div className={compact ? 'peek compact' : 'peek'} role="tooltip" style={{ left, top, width: compact ? undefined : Math.min(WIDTH, right - EDGE * 2) }}>
      {!compact && (shown?.leaf ? <div className="leaf"><Markdown text={shown.leaf.text.slice(0, 3000)} /></div> : shown?.peek ? <img src={shown.peek.picture} alt="" /> : <div className="wait"><span className="spin" /></div>)}
      <p><strong>{title}</strong>{sub && <span>{sub}</span>}</p>
    </div>, document.body);
}
