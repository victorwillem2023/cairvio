import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo, useState, type MouseEvent } from 'react';
import { faceOf, type LinkFace } from '../shared/links';
import { iconHtml, type IconName } from './Icon';
import { PeekCard, useHover, type Leaf } from './Peek';

/** The app that was just built, on this computer. A click on it opens the app beside the timeline. */
export const LOCAL = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?:[:/]|$)/;

/** What an agent writes can hold anything, so only plain formatting gets through. */
const clean = (pages: boolean) => ({
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'ul', 'ol', 'li', 'a', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ALLOWED_ATTR: ['href'],
  // a page of the docs also links to its neighbours
  ALLOWED_URI_REGEXP: new RegExp(`^https://|${LOCAL.source}${pages ? '|^[^:]*$' : ''}`),
});

const ICONS: Record<LinkFace['kind'], IconName> = { app: 'app', work: 'fork', page: 'docs', web: 'web' };

/** Every link becomes a bubble with a picture and a name, never a bare address. */
function bubbles(html: string): string {
  const t = document.createElement('template');
  t.innerHTML = html;
  for (const a of t.content.querySelectorAll('a')) {
    const href = a.getAttribute('href');
    if (!href) { a.replaceWith(...a.childNodes); continue; }
    if (href.startsWith('#')) continue;
    const face = faceOf(href, a.textContent ?? '');
    a.className = face.kind;
    a.innerHTML = iconHtml(ICONS[face.kind]);
    for (const [tag, says] of [['span', face.name], ['small', face.at]] as const) if (says) { const el = document.createElement(tag); el.textContent = says; a.append(el); }
  }
  return t.innerHTML;
}

export function Markdown({ text, onPage, onPeek }: { text: string; onPage?: (link: string) => void; onPeek?: (link: string) => Promise<Leaf | null> }) {
  const html = useMemo(() => bubbles(DOMPurify.sanitize(marked.parse(text, { async: false, breaks: !onPage }), clean(Boolean(onPage)))), [text, Boolean(onPage)]);
  const [at, setAt] = useState<{ link: string; face: LinkFace; box: DOMRect } | null>(null);
  const hover = useHover((a) => {
    const link = a?.getAttribute('href') ?? '';
    setAt(a && link && !link.startsWith('#') && (link.includes(':') || onPeek) ? { link, face: faceOf(link, a.querySelector('span')?.textContent ?? ''), box: a.getBoundingClientRect() } : null);
  });
  const linkOf = (e: MouseEvent) => (e.target as Element).closest<HTMLAnchorElement>('a');
  return (
    <>
      <div
        className="md" dangerouslySetInnerHTML={{ __html: html }}
        onMouseOver={(e) => hover(linkOf(e))} onMouseLeave={() => hover(null)}
        onClick={(e) => { hover(null); const a = linkOf(e); if (!a) return; e.preventDefault(); const link = a.getAttribute('href') ?? ''; if (onPage && !link.includes(':')) onPage(link); else if (!LOCAL.test(a.href)) window.open(a.href); }}
      />
      {at && <PeekCard key={at.link} {...at} {...(onPeek ? { onPeek } : {})} />}
    </>
  );
}
