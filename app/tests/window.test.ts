import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from 'vitest';

/** The window reads some of the engine too. An agent's own package in there breaks it at the start, and nothing else notices that before the program opens. */
test('the window carries nothing that only runs outside it', () => {
  const start = join(__dirname, '../src/renderer'), seen = new Map<string, string>();
  const next = readdirSync(start).filter((f) => /\.tsx?$/.test(f)).map((f) => join(start, f));
  const wrong: string[] = [];
  for (const f of next) {
    if (seen.has(f)) continue;
    seen.set(f, f);
    for (const [, what, from] of readFileSync(f, 'utf8').matchAll(/^(?:import|export)\s+([^;]*?)\bfrom\s+'([^']+)'/gm)) {
      if (/^type\s/.test(what!)) continue;
      if (/^@anthropic-ai\/|^electron$|^zod$/.test(from!)) wrong.push(`${f.slice(start.length - 12)} takes in ${from}`);
      const at = from!.startsWith('.') ? resolve(dirname(f), from!) : '';
      const file = at && [`${at}.ts`, `${at}.tsx`].find((x) => existsSync(x));
      if (file) next.push(file);
    }
  }
  expect(seen.size).toBeGreaterThan(50);
  expect(wrong).toEqual([]);
});
