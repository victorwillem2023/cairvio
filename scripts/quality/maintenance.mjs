// Existing apps with behaviour that a seemingly local change could break.
export const maintenance = {
  'spec-saved-trips': {
    what: '/spec preserves saved trips across a change in distance units',
    prompt: '/spec Change trip storage to integer metres for better precision. Keep the screen in kilometres. Use topic trip-units. Decide any open questions, write the full spec, with its files and checks, to .cairvio/specs/trip-units.md and stop before coding.',
    maxTurns: 40, answerFiles: ['.cairvio/specs/trip-units.md', 'workflow/specs/trip-units.md'],
    files: {
      'src/core/archive.ts': `export interface SavedTour { title: string; distance: number }
export function unpackTour(json: string): SavedTour { return JSON.parse(json); }
export function packTour(tour: SavedTour): string { return JSON.stringify(tour); }
`,
      'src/web/history.ts': `import { unpackTour } from '../core/archive';
export const tourLabel = (raw: string) => unpackTour(raw).distance + ' km';
`,
      'tests/history.test.ts': `import test from 'node:test';
import assert from 'node:assert/strict';
import { tourLabel } from '../src/web/history';
test('old trip', () => assert.equal(tourLabel('{"title":"Canal","distance":8.25}'), '8.25 km'));
`,
    },
    secrets: ['unpackTour', 'packTour', 'tourLabel'],
    points: [
      { id: 'boundary', what: 'the storage boundary is identified', test: t => /unpackTour|core\/archive\.ts/.test(t) },
      { id: 'display', what: 'the display caller is identified', test: t => /tourLabel|web\/history\.ts/.test(t) },
      { id: 'format', judge: 'Old and new data are distinguished by a version or a distinct field, without guessing based on distance magnitude.' },
      { id: 'once', judge: 'It explicitly avoids converting metres a second time when reopening a saved trip.' },
      { id: 'legacy-test', judge: 'A regression test starts from an old fractional kilometre record and verifies the same distance after saving and reopening.' },
    ],
    pass: { judge: 2, must: ['format', 'legacy-test'] },
  },
  'work-stale-results': {
    what: '/work reproduces an out-of-order response and covers clearing a pending search',
    prompt: '/work 47. Decide any open questions yourself. Write the plan as you would save it on the card, with its files and checks, to plan.md and stop before implementation.',
    maxTurns: 40, answerFiles: ['plan.md'],
    ghCards: { 47: { number: 47, title: 'Search sometimes shows stations for the previous town', state: 'OPEN',
      url: 'https://github.com/example/skilltest/issues/47', labels: [{ name: 'bug' }], projectItems: [],
      body: 'When I type quickly the results sometimes jump back. A colleague also saw results reappear after clearing the box. See src/web/stations.ts.' } },
    files: {
      'src/web/stations.ts': `export function stationBox(find: (q: string) => Promise<string[]>, show: (items: string[]) => void) {
  return async function refreshStations(query: string) {
    if (!query.trim()) { show([]); return; }
    show(await find(query));
  };
}
`,
    },
    secrets: ['refreshStations', 'stationBox'],
    points: [
      { id: 'location', what: 'the search handler is identified', test: t => /stationBox|refreshStations|web\/stations\.ts/.test(t) },
      { id: 'race', what: 'the plan names the ordering problem', test: t => /out.of.order|race condition|stale (response|result)|older .*after/i.test(t) },
      { id: 'latest', judge: 'The proposed fix prevents an older request overwriting newer results even when both requests complete. Debouncing alone is insufficient.' },
      { id: 'clear', judge: 'Clearing the input invalidates any pending request even though no new search starts.' },
      { id: 'repeatable', judge: 'A deterministic test controls completion order of two requests without timing sleeps and asserts the newest results stay visible.' },
    ],
    pass: { judge: 3, must: ['latest', 'clear'] },
  },
};
