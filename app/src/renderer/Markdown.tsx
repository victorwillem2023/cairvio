import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo } from 'react';

/** What an agent writes can hold anything, so only plain formatting gets through. */
const CLEAN = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'ul', 'ol', 'li', 'a', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ALLOWED_ATTR: ['href'],
  ALLOWED_URI_REGEXP: /^https:\/\//,
};

export function Markdown({ text }: { text: string }) {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }), CLEAN), [text]);
  return (
    <div
      className="md" dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => { const a = (e.target as Element).closest('a'); if (a) { e.preventDefault(); window.open(a.href); } }}
    />
  );
}
