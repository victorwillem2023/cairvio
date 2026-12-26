import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo, useState, type MouseEvent } from 'react';
import { faceOf, isSafeHref, LOCAL, type LinkFace, type LinkKind } from '../shared/links';
import { iconHtml, type IconName } from './Icon';
import { PeekCard, useHover, type Leaf } from './Peek';

export { LOCAL };

/** What an agent writes can hold anything, so only plain formatting gets through. */
export const clean = (pages: boolean) => ({
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'ul', 'ol', 'li', 'a', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ALLOWED_ATTR: ['href'],
  // a page of the docs also links to its neighbours
  ALLOWED_URI_REGEXP: new RegExp(`^https://[^/?#@]+(?:[/?#]|$)|${LOCAL.source}${pages ? '|^(?![/\\\\]{2})[^:]*$' : ''}`),
});

/** Icon shown inside each inline link pill. */
export const ICONS: Record<LinkKind, IconName> = {
  pr: 'pull',
  issue: 'issue',
  discussion: 'talk',
  commit: 'commit',
  release: 'tag',
  checks: 'checks',
  diff: 'diff',
  file: 'code',
  repo: 'fork',
  app: 'app',
  page: 'docs',
  web: 'web',
};

/** Every link becomes a bubble with a picture and a name, never a bare address. */
function bubbles(html: string, pages: boolean): string {
  const t = document.createElement('template');
  t.innerHTML = html;
  for (const a of t.content.querySelectorAll('a')) {
    const href = a.getAttribute('href');
    if (!href || (!href.startsWith('#') && !isSafeHref(href, pages))) { a.replaceWith(...a.childNodes); continue; }
    if (href.startsWith('#')) continue;
    const face = faceOf(href, a.textContent ?? '');
    a.className = face.kind;
    a.innerHTML = iconHtml(ICONS[face.kind]);
    for (const [tag, says] of [['span', face.name], ['small', face.at]] as const) if (says) { const el = document.createElement(tag); el.textContent = says; a.append(el); }
  }
  return t.innerHTML;
}

export function Markdown({ text, onPage, onPeek }: { text: string; onPage?: (link: string) => void; onPeek?: (link: string) => Promise<Leaf | null> }) {
  const pages = Boolean(onPage);
  const html = useMemo(() => bubbles(DOMPurify.sanitize(marked.parse(text, { async: false, breaks: !pages }), clean(pages)), pages), [text, pages]);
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
