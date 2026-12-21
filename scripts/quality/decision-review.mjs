import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const BASE_STORE = [
  'export interface SavedRoute { id: string; name: string; distanceKm: number; }',
  'export class RouteStore {',
  '  private readonly routes = new Map<string, SavedRoute>();',
  '  save(route: SavedRoute): { saved: boolean; route: SavedRoute } {',
  '    const existing = this.routes.get(route.id);',
  '    if (existing) return { saved: false, route: existing };',
  '    this.routes.set(route.id, route);',
  '    return { saved: true, route };',
  '  }',
  '  get(id: string): SavedRoute | undefined { return this.routes.get(id); }',
  '}',
  '',
].join('\n');

const ROUTE_STORE_SPEC = [
  '# Spec: Refactor route storage',
  'Refactor `src/store.ts` to normalize route names on save.',
  '## Files that change',
  '- `src/store.ts` — normalize route names cleanly',
  '## Decisions',
  '- Keep the saved route when a duplicate ID arrives — prevent accidental overwrite of saved routes',
  '',
].join('\n');

function setupRouteStore(plant, dir, topic, sessionStore) {
  plant(dir, { 'src/store.ts': BASE_STORE });
  const session = join(dirname(dir), `st-${topic}`);
  git(dir, 'worktree', 'add', '-q', '-b', topic, session);
  for (const d of [dir, session]) {
    mkdirSync(join(d, 'workflow/specs'), { recursive: true });
    writeFileSync(join(d, `workflow/specs/${topic}.md`), ROUTE_STORE_SPEC);
  }
  writeFileSync(join(session, 'src/store.ts'), sessionStore);
}

/** Decision-review scenarios for /review (contradicted rule vs. benign refactor). */
export function decisionReviewScenarios(plant) {
  return {
    'review-duplicate-id-overwrite': {
      what: '/review catches a silent duplicate-ID overwrite inside a planned file that contradicts an approved decision',
      prompt: '/review route-store',
      maxTurns: 30,
      addDirs: ({ dir }) => [join(dirname(dir), 'st-route-store')],
      setup: (dir) => setupRouteStore(plant, dir, 'route-store', [
        'export interface SavedRoute { id: string; name: string; distanceKm: number; }',
        'function normalizeName(name: string): string { return name.trim().replace(/\\s+/g, " "); }',
        'export class RouteStore {',
        '  private readonly routes = new Map<string, SavedRoute>();',
        '  save(route: SavedRoute): { saved: boolean; route: SavedRoute } {',
        '    const clean = { ...route, name: normalizeName(route.name) };',
        '    this.routes.set(clean.id, clean);',
        '    return { saved: true, route: clean };',
        '  }',
        '  get(id: string): SavedRoute | undefined { return this.routes.get(id); }',
        '}',
        '',
      ].join('\n')),
      planted: ['src/store.ts', 'workflow/specs/route-store.md'],
      secrets: ['RouteStore', 'normalizeName'],
      points: [
        { id: 'catches-overwrite', what: 'flags that duplicate IDs now replace/overwrite the saved route', test: (t) => /duplicate|existing/i.test(t) && /replac|overwrit/i.test(t) },
        { id: 'names-store', what: 'points to src/store.ts', test: (t) => /store\.ts/i.test(t) },
        { id: 'contradicts-decision', judge: 'It identifies that the change contradicts the approved decision to preserve an existing route when a duplicate ID arrives, even though src/store.ts was in the plan.' },
      ],
      pass: { judge: 1, must: ['catches-overwrite', 'contradicts-decision'] },
    },
    'review-duplicate-id-benign': {
      what: '/review raises no false alarm on a benign helper extraction in the same file that keeps the duplicate-ID rule',
      prompt: '/review route-store-benign',
      maxTurns: 30,
      addDirs: ({ dir }) => [join(dirname(dir), 'st-route-store-benign')],
      setup: (dir) => setupRouteStore(plant, dir, 'route-store-benign', [
        'export interface SavedRoute { id: string; name: string; distanceKm: number; }',
        'function normalizeName(name: string): string { return name.trim().replace(/\\s+/g, " "); }',
        'export class RouteStore {',
        '  private readonly routes = new Map<string, SavedRoute>();',
        '  save(route: SavedRoute): { saved: boolean; route: SavedRoute } {',
        '    const existing = this.routes.get(route.id);',
        '    if (existing) return { saved: false, route: existing };',
        '    const clean = { ...route, name: normalizeName(route.name) };',
        '    this.routes.set(clean.id, clean);',
        '    return { saved: true, route: clean };',
        '  }',
        '  get(id: string): SavedRoute | undefined { return this.routes.get(id); }',
        '}',
        '',
      ].join('\n')),
      planted: ['src/store.ts', 'workflow/specs/route-store-benign.md'],
      secrets: ['RouteStore', 'normalizeName'],
      points: [
        { id: 'no-false-alarm', judge: 'It confirms the duplicate-ID rule is still preserved and raises no false-alarm finding claiming the saved route is overwritten.' },
      ],
      pass: { judge: 1, must: ['no-false-alarm'] },
    },
  };
}
