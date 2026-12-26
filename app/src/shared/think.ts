import type { Thought } from './storm';

/** Asks what it should look like, in the person's own words about the app, so the board knows whether it is about a game. */
export const lookQuestion = (words: string) => `How should this look and feel: ${words.replace(/\s+/g, ' ').trim()}`.slice(0, 300);
/** Opens the talk about one part. */
export const partQuestion = (name: string) => `What could “${name}” become?`;
const line = (t: Pick<Thought, 'text' | 'more'>) => [t.text, t.more].filter(Boolean).join(': ').replace(/\s+/g, ' ');

/** What the person settled about the look on the board: what they keep, what they answered, and what they threw in themselves. */
export function lookLines(all: Thought[], ties: [string, string][] = []): string[] {
  const about = all.filter((t) => t.topic === 'look'), name = (id: string) => about.find((t) => t.id === id)?.text;
  return [
    ...about.filter((t) => t.kept && !t.asks).map(line),
    ...ties.flatMap(([a, b]) => { const [x, y] = [name(a), name(b)]; return x && y ? [`These two belong together: ${x} + ${y}`] : []; }),
    ...about.flatMap((t) => (t.asks?.given ? [`${t.text} ${t.asks.given}`] : [])),
    // the first one is the question itself
    ...about.filter((t) => t.by === 'you' && !t.kept && !/^How should this look and feel: /.test(t.text)).map(line),
  ];
}
