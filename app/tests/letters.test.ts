import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const at = join(__dirname, '../src/renderer');
/** Small notes, everything you press or read, a talk, a heading and a title. A new size makes a window restless, so pick the nearest of these. */
const SIZES = ['12px', '13px', '15px', '18px', '22px'];
/** What the person sees of their own brand, on the page about it. */
const THEIRS = /\.(?:herobig|slogans?|letters|word)\b/;

it('writes the whole window in five sizes', () => {
  const odd: string[] = [];
  for (const f of readdirSync(at).filter((n) => n.endsWith('.css'))) {
    const css = readFileSync(join(at, f), 'utf8').replace(/\/\*[^]*?\*\//g, '');
    for (const [, rule, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      if (f === 'brandpage.css' && THEIRS.test(rule!)) continue;
      for (const [, sized, font] of body!.matchAll(/font-size:\s*([^;]+)|(?<![-\w])font:\s*([^;]+)/g)) {
        const all = sized ?? font!;
        // what grows with the window, or with a map, has no fixed size
        if (/clamp\(|calc\(|var\(/.test(all.replace(/var\(--mono\)|var\(--font\)/g, ''))) continue;
        for (const [px] of all.split('/')[0]!.matchAll(/[\d.]+px/g)) if (!SIZES.includes(px)) odd.push(`${f}: ${rule!.trim()} ${px}`);
      }
    }
  }
  expect(odd).toEqual([]);
});
