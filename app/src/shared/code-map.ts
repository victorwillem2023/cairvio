/**
 * The map of what is really there: the repos, the parts in them, the files, and which uses which. It comes from the code alone, so nothing
 * here is told by an agent. Every place stands in another one, up to a repo, and a line between two places counts the files behind it.
 */
export interface Place { id: number; name: string; /** The place it stands in. Left out: a repo. */ up?: number; /** Which repo it is in. */ repo: number; /** From the folder of its repo. */ path: string; file?: true }
export interface MapRepo { name: string; /** What it says about itself. */ about?: string; /** The version the app asks for. */ at?: string; root?: true; /** Left out: it isn't on this computer. */ folder?: string; /** It is here, and Cairvio couldn't read it. */ unread?: true }
export interface CodeMap { /** The first places, in this order. */ repos: MapRepo[]; places: Place[]; /** File to file, or file to a repo when nobody can tell which file. */ uses: [from: number, to: number][] }

export interface Link { from: number; to: number; /** How many files of `from` use it. */ files: number }

/** The map with what is asked of it again and again worked out once. */
export class CodeAtlas {
  readonly inside: number[][];
  /** How many files stand in a place. */
  readonly files: number[];
  /** Every place with all it stands in, itself first. */
  private readonly ways: number[][] = [];
  private readonly used: number[];
  constructor(readonly map: CodeMap) {
    this.used = map.places.map(() => 0);
    for (const [, to] of map.uses) this.used[to]!++;
    this.inside = map.places.map(() => []);
    this.files = map.places.map(() => 0);
    for (const p of map.places) if (p.up !== undefined) this.inside[p.up]!.push(p.id);
    for (const p of map.places) {
      const way = [p.id];
      for (let up = p.up; up !== undefined; up = map.places[up]!.up) way.push(up);
      this.ways.push(way);
      if (p.file) for (const id of way) this.files[id]!++;
    }
  }
  /** How many files use this one. */
  users(id: number): number { return this.used[id]!; }
  place(id: number): Place { return this.map.places[id]!; }
  /** From the repo down to the place itself. */
  way(id: number): number[] { return [...this.ways[id]!].reverse(); }
  /** What stands on the map in `at`; null is everything together. */
  shown(at: number | null): number[] { return at === null ? this.map.repos.map((_, i) => i) : this.inside[at]!; }
  /** Which of `among` a place stands in. */
  in(id: number, among: ReadonlySet<number>): number | undefined { return this.ways[id]!.find((p) => among.has(p)); }

  /** The lines between these places, each with the number of files behind it. */
  between(among: number[]): Link[] {
    const set = new Set(among), found = new Map<string, Link & { by: Set<number> }>();
    for (const [f, t] of this.map.uses) {
      const from = this.in(f, set), to = this.in(t, set);
      if (from === undefined || to === undefined || from === to) continue;
      const key = `${from} ${to}`, l = found.get(key) ?? { from, to, files: 0, by: new Set() };
      l.by.add(f);
      found.set(key, l);
    }
    return [...found.values()].map(({ from, to, by }) => ({ from, to, files: by.size }));
  }

  /** What a place uses and what uses it, among all that stands as high as it does, or higher where the ways part. */
  around(id: number): { uses: Link[]; usedBy: Link[] } {
    const uses = new Map<number, Set<number>>(), usedBy = new Map<number, Set<number>>();
    const own = this.ways[id]!;
    const add = (to: Map<number, Set<number>>, other: number, file: number) => {
      const way = this.ways[other]!;
      // the first place on the way down to the other end that this one doesn't stand in
      const apart = [...way].reverse().find((p) => !own.includes(p));
      if (apart !== undefined) to.set(apart, (to.get(apart) ?? new Set()).add(file));
    };
    for (const [f, t] of this.map.uses) {
      const [a, b] = [this.ways[f]!.includes(id), this.ways[t]!.includes(id)];
      if (a && !b) add(uses, t, f); else if (b && !a) add(usedBy, f, f);
    }
    const list = (m: Map<number, Set<number>>, way: (other: number, files: number) => Link) => [...m].map(([o, f]) => way(o, f.size)).sort((x, y) => y.files - x.files);
    return { uses: list(uses, (to, files) => ({ from: id, to, files })), usedBy: list(usedBy, (from, files) => ({ from, to: id, files })) };
  }

  /** The smallest place that holds all of a folder, or a file itself. Nothing when no code stands there. */
  holding(repo: number, path: string): number | undefined {
    const under = path.replace(/\\/g, '/').replace(/^\.?\/+|\/+$/g, '');
    const [first, ...rest] = this.map.places.filter((p) => p.file && p.repo === repo && (!under || p.path === under || p.path.startsWith(`${under}/`)));
    return first && this.ways[first.id]!.find((id) => (id !== first.id || first.path === under) && rest.every((p) => this.ways[p.id]!.includes(id)));
  }

  /** Where a place in the code stands, like src/a.ts:12 in a repo. */
  find(repo: number, where = ''): number | undefined {
    const path = where.replace(/:\d+.*$/, '');
    return path ? this.map.places.find((p) => p.repo === repo && p.path === path)?.id : undefined;
  }
}
