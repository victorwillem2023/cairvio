import { toHandy, type Keeper } from './reuse';

/** Scripts the practice project has already. They really run. */
export const PLACES = `// Lists the places in the app, with how many loops each one has.
// Usage: npm run list-places -- Bruges
const all = { Bruges: 12, Damme: 4, Ghent: 9, Lissewege: 3 };
const only = process.argv[2];
for (const [place, loops] of Object.entries(all)) {
  if (only && place !== only) continue;
  await new Promise((r) => setTimeout(r, 350));
  console.log(place.padEnd(11) + '#'.repeat(loops) + ' ' + loops);
}
`;
export const CLEAR_TILES = `// Deletes the map pictures that nobody looked at for a month.
import { rm } from 'node:fs/promises';
await rm('data/old-tiles', { recursive: true, force: true });
console.log('Nothing old was left.');
`;
/** What the practice agent writes for this one card, and uses for each city. */
export const CLOSED = `const place = process.argv[2];
const closed = { Bruges: ['the harbour path'], Ghent: [], Damme: ['the dyke, until March'] };
for (const path of closed[place] ?? []) console.log(place + ': ' + path);
if (!closed[place]?.length) console.log(place + ': all paths are open');
`;
export const CLOSED_KEPT = `// Looks which paths are closed in a place, before its loops are shown.\n// Usage: npm run closed-paths -- Bruges\n${CLOSED}`;

/** `used`: which steps the practice agent takes for it. */
export const CLOSED_STEPS = ['Bruges', 'Ghent', 'Damme'].map((place) => ({ command: `node closed.mjs ${place}`, description: `Look for closed paths in ${place}` }));

export const practiceKeeper = (pace = 500): Keeper => async (_folder, found) => {
  await new Promise((r) => setTimeout(r, pace));
  return toHandy({ points: found.map((f, i) => ({ number: i + 1, useful: f.path?.endsWith('closed.mjs') === true, name: 'Find closed paths', does: 'Looks which paths in a place are closed, so no loop goes there.', fills: ['Place'] })) }, found);
};
