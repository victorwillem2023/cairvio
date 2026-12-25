/** Letters from the web for a drawing. They are fetched once and stay beside it, so the drawing itself still reaches nothing. */
export type Get = (url: string) => Promise<Buffer>;
/** `missing`: what couldn't be fetched, so the page shows other letters there. */
export interface Lettered { html: string; missing: string[] }

const MOST_FAMILIES = 5, MOST_FILES = 20, MOST_BYTES = 1 << 20;
const SHEET = /<link\b[^>]*?href\s*=\s*(["'])(https:\/\/fonts\.googleapis\.com\/css2?\?[^"']+)\1[^>]*>|@import\s+(?:url\(\s*)?(["']?)(https:\/\/fonts\.googleapis\.com\/css2?\?[^"')\s]+)\3\s*\)?[^;<]*;/gi;
const FILE = /url\(\s*["']?(https:\/\/fonts\.gstatic\.com\/[\w./-]+\.woff2)["']?\s*\)/i;
const FAMILY = /^[\w +-]{1,60}(?::[\w@,.;+-]{1,200})?$/;

/** Google Fonts gives small files only to a browser it knows. */
export const fromGoogle: Get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'error', headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' } });
  if (!r.ok) throw Error(`These letters could not be fetched (${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
};

const said = (css: string, what: string, value: RegExp) => { const v = new RegExp(`(?:^|[;{\\s])${what}\\s*:\\s*([^;}]+)`, 'i').exec(css)?.[1]?.trim(); return v && value.test(v) ? v : undefined; };
/** The older way to ask, Roboto:400,700, said in the newer one. */
const newer = (f: string) => f.replace(/:([\d,]+)$/, (_all, w: string) => `:wght@${[...new Set(w.split(',').filter(Boolean))].sort((a, b) => Number(a) - Number(b)).join(';')}`);
/** Whether a page has a sign in this range. Without a range the file holds them all. */
const uses = (range: string | undefined, signs: number[]) => !range || range.split(',').some((part) => {
  const [, from, to] = /U\+([\da-f?]+)(?:-([\da-f]+))?/i.exec(part) ?? [];
  if (!from) return false;
  const low = parseInt(from.replaceAll('?', '0'), 16), high = parseInt(to ?? from.replaceAll('?', 'f'), 16);
  return signs.some((c) => c >= low && c <= high);
});

/** Puts the letters a page asks from Google Fonts beside it. Only the names of the letters go out, never anything of the page. */
export async function withLetters(html: string, keep: (bytes: Buffer) => string, get: Get = fromGoogle): Promise<Lettered> {
  const asked = new Set<string>();
  const page = html.replace(SHEET, (_all, _q, link?: string, _q2?: string, imported?: string) => {
    for (const f of new URL((link ?? imported)!.replaceAll('&amp;', '&')).searchParams.getAll('family').flatMap((x) => x.split('|'))) asked.add(newer(f));
    return '';
  });
  if (!asked.size) return { html, missing: [] };
  const signs = [...new Set(page.replace(/<style\b[\s\S]*?<\/style\s*>/gi, ''))].map((c) => c.codePointAt(0)!), missing: string[] = [], faces: string[] = [], kept = new Map<string, string>();
  for (const [i, family] of [...asked].entries()) {
    const name = family.split(':')[0]!;
    try {
      if (i >= MOST_FAMILIES || !FAMILY.test(family)) throw Error('Too many letters.');
      const css = (await get(`https://fonts.googleapis.com/css2?family=${family.replaceAll(' ', '+')}&display=swap`)).toString('utf8'), mine: string[] = [];
      for (const [block] of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
        const url = FILE.exec(block)?.[1], range = said(block, 'unicode-range', /^[U+\da-f?,\s-]+$/i);
        if (!url || !uses(range, signs)) continue;
        if (!kept.has(url)) {
          if (kept.size >= MOST_FILES) throw Error('Too many letters.');
          const bytes = await get(url);
          if (bytes.length > MOST_BYTES || bytes.toString('latin1', 0, 4) !== 'wOF2') throw Error('This is no font.');
          kept.set(url, keep(bytes));
        }
        const more = [['font-style', /^[\w .-]+$/], ['font-weight', /^[\w .]+$/], ['font-stretch', /^[\w .%]+$/]] as const;
        mine.push(`@font-face{font-family:'${name}';${more.map(([what, ok]) => { const v = said(block, what, ok); return v ? `${what}:${v};` : ''; }).join('')}font-display:block;src:url(${kept.get(url)}) format('woff2')${range ? `;unicode-range:${range}` : ''}}`);
      }
      if (!mine.length) throw Error('Nothing came back.');
      faces.push(...mine);
    } catch { missing.push(name); }
  }
  const sheet = faces.length ? `<style>${faces.join('\n')}</style>` : '';
  return { html: sheet ? page.replace(/<\/head\s*>|<body\b/i, (at) => `${sheet}${at}`) : page, missing };
}
