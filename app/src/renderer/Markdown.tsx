import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo } from 'react';

/** The app that was just built, on this computer. A click on it opens the app beside the timeline. */
export const LOCAL = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?:[:/]|$)/;

/** What an agent writes can hold anything, so only plain formatting gets through. */
const clean = (pages: boolean) => ({
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'ul', 'ol', 'li', 'a', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ALLOWED_ATTR: ['href'],
  // a page of the docs also links to its neighbours
  ALLOWED_URI_REGEXP: new RegExp(`^https://|${LOCAL.source}${pages ? '|^[^:]*$' : ''}`),
});

export function Markdown({ text, onPage }: { text: string; onPage?: (link: string) => void }) {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { async: false, breaks: !onPage }), clean(Boolean(onPage))), [text, Boolean(onPage)]);
  return (
    <div
      className="md" dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => { const a = (e.target as Element).closest('a'); if (!a) return; e.preventDefault(); const link = a.getAttribute('href') ?? ''; if (onPage && !link.includes(':')) onPage(link); else if (!LOCAL.test(a.href)) window.open(a.href); }}
    />
  );
}
