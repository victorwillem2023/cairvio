/** A screen of the running app as it stands there. `css`: its style sheets in order, each with the address its links start from. `holes`: what only a picture can keep, like a map. */
export interface Screen {
  title: string;
  page: string;
  html: string;
  css: ({ text: string; base: string } | { href: string })[];
  pictures: string[];
  holes: { left: number; top: number; width: number; height: number }[];
}

const MOST_CSS = 400_000;

/**
 * One still page out of such a screen. `take` brings a picture or a font along and gives back its new address, or null when that
 * didn't work; `read` gets a style sheet from elsewhere.
 */
export async function stillOf(s: Screen, take: (url: string) => Promise<string | null>, read: (url: string) => Promise<string>, hole: (i: number) => string | null): Promise<string> {
  const known = new Map<string, Promise<string | null>>();
  const bring = (url: string) => { let p = known.get(url); if (!p) { p = take(url).catch(() => null); known.set(url, p); } return p; };
  const urls = async (css: string, base: string) => {
    const found = [...css.matchAll(/url\(\s*(["']?)([^"')]*)\1\s*\)/g)];
    const fresh = await Promise.all(found.map(async (m) => {
      if (/^(?:data:|#)/.test(m[2]!)) return m[0];
      try { const to = await bring(new URL(m[2]!, base).href); return to ? `url(${to})` : 'none'; } catch { return 'none'; }
    }));
    let i = 0;
    return css.replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/g, () => fresh[i++]!);
  };
  const sheets = await Promise.all(s.css.map(async (c) => ('text' in c ? urls(c.text, c.base) : urls(await read(c.href).catch(() => ''), c.href))));
  const pictures = await Promise.all(s.pictures.map(bring));
  const css = sheets.join('\n').slice(0, MOST_CSS).replace(/<\/(?=style)/gi, '<\\/');
  const html = s.html
    .replace(/cairvio-picture:(\d+)/g, (_m, n: string) => pictures[Number(n)] ?? 'data:,')
    .replace(/cairvio-hole:(\d+)/g, (_m, n: string) => hole(Number(n)) ?? 'data:,');
  return html.replace(/<head\b[^>]*>/i, (h) => `${h}<meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${css}</style>`);
}
