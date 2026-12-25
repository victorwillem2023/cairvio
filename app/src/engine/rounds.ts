import { existsSync, readdirSync } from 'node:fs';
import { isBack, NEEDS, PART_STEPS, type NextVersion, type Piece, type PieceMore, type PartStep, type Pieces, type Round, type Tick } from '../shared/rounds';
import { at, lf, pageOf, part, partsOf, put, read, write } from './pages';

// Each part of a project is one page, so agents that work beside each other don't write in the same file. A character has a page already.

const WORLD = 'world', PEOPLE = 'characters', KEY = /^[a-z][a-z0-9_]{0,59}$/, FENCE = /^```ya?ml[ \t]*\n([\s\S]*?)^```[ \t]*$/m;
const OWN = ['kind', 'step', 'uses', 'tested'] as const;
const flat = (t: string) => t.replace(/\s+/g, ' ').trim();
const isStep = (v: string): v is PartStep => (PART_STEPS as readonly string[]).includes(v);
const ROUND = /^[-*]\s+(\d{4}-\d\d-\d\d(?: \d\d:\d\d)?),\s*([a-z]+):\s*(.*)$/;

const pathsIn = (project: string) => [WORLD, PEOPLE].flatMap((folder) => {
  let files: string[] = [];
  try { files = readdirSync(at(project, folder)); } catch { /* not there, or a link that leads out of the project */ }
  return files.filter((f) => f.endsWith('.md') && KEY.test(f.slice(0, -3))).sort().map((f) => `${folder}/${f}`);
});
const keyOf = (path: string) => path.slice(path.lastIndexOf('/') + 1, -3);
const valueOf = (yaml: string, key: string) => (new RegExp(`^${key}[ \\t]*:[ \\t]*(.*)$`, 'm').exec(yaml)?.[1] ?? '').replace(/\s+#.*$/, '').trim().replace(/^(["'])(.*)\1$/, '$2');

function pieceOf(path: string, page: string): Piece {
  const parts = partsOf(page), top = parts[0]!.body, yaml = FENCE.exec(top)?.[1] ?? '', step = valueOf(yaml, 'step'), tested = valueOf(yaml, 'tested');
  if (step && !isStep(step)) throw Error(`“${step}” is no step. It can be ${PART_STEPS.join(', ')}.`);
  const rounds = part(parts, 'Rounds').split('\n').flatMap((l): Round[] => { const [, when, to, why] = ROUND.exec(l) ?? []; return when && isStep(to!) ? [{ at: when, step: to, why: why!.trim() }] : []; });
  return {
    key: keyOf(path), name: /^#\s+(.+?)\s*$/m.exec(top)?.[1] ?? keyOf(path), kind: valueOf(yaml, 'kind') || (path.startsWith(PEOPLE) ? 'character' : 'other'),
    ...(isStep(step) ? { step } : {}), uses: valueOf(yaml, 'uses').replace(/^\[|\]$/g, '').split(',').map((u) => u.trim()).filter(Boolean), ...(tested ? { tested } : {}), rounds,
  };
}

export function readPieces(project: string): Pieces {
  const pieces: Piece[] = [], odd: string[] = [];
  for (const path of pathsIn(project)) {
    // one page that can't be read is no reason to hide the others
    try {
      if (pieces.some((p) => p.key === keyOf(path))) throw Error('Another part has the same name.');
      pieces.push(pieceOf(path, lf(read(project, path))));
    } catch (e) { odd.push(`${path} isn’t shown here: ${(e as Error).message}`); }
  }
  return { pieces, odd };
}

/** The page with other fields on top. Every other line stays, also a field that Cairvio doesn't know. */
function pageWith(page: string, p: Piece): string {
  const parts = partsOf(page), top = parts[0]!, found = FENCE.exec(top.body);
  const now = { kind: p.kind, step: p.step ?? '', uses: p.uses.join(', '), tested: p.tested ?? '' };
  const out = (found?.[1] ?? '').split('\n').filter((l) => l.trim()).flatMap((l) => { const key = OWN.find((k) => new RegExp(`^${k}[ \\t]*:`).test(l)); return !key ? [l] : now[key] ? [`${key}: ${now[key]}`] : []; });
  for (const k of OWN) if (now[k] && !out.some((l) => l.startsWith(`${k}:`))) out.push(`${k}: ${now[k]}`);
  const yaml = `\`\`\`yaml\n${out.join('\n')}\n\`\`\``;
  if (found) top.body = top.body.replace(FENCE, () => yaml);
  else { const title = /^#\s+.+$/m.exec(top.body)?.[0]; top.body = title ? top.body.replace(title, () => `${title}\n\n${yaml}`) : [`# ${p.name}`, yaml, top.body].filter(Boolean).join('\n\n'); }
  return pageOf(parts);
}
const stamp = (d: Date) => { const two = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };

function pageOfPiece(project: string, key: string) {
  const path = pathsIn(project).find((f) => keyOf(f) === key);
  if (!path) throw Error('This part isn’t there anymore.');
  const page = lf(read(project, path));
  return { path, page, piece: pieceOf(path, page) };
}

/** Brings a part to a step. `from`: the step the person saw, so what an agent did meanwhile isn't undone. Going back needs a reason. */
export function movePiece(project: string, key: string, { from, to, why = '', now = new Date() }: { from: PartStep | undefined; to: PartStep; why?: string; now?: Date }): Piece {
  const { path, page, piece } = pageOfPiece(project, key), said = flat(why), when = stamp(now);
  if (piece.step !== from) throw Error(`“${piece.name}” was changed just now. It stands here as it is now.`);
  if (!said && (isBack(from, to) || from === to)) throw Error('Say in a few words why it goes back.');
  const parts = partsOf(pageWith(page, { ...piece, step: to, ...(to === 'good' ? { tested: when } : {}) }));
  put(parts, 'Rounds', [part(parts, 'Rounds'), `- ${when}, ${to}: ${said}`.trimEnd()].filter(Boolean).join('\n'));
  write(project, path, pageOf(parts));
  return pageOfPiece(project, key).piece;
}

/** What it leans on. A key without a page stays: that part can still be coming. */
export function linkPiece(project: string, key: string, uses: string[]): Piece {
  const { path, page, piece } = pageOfPiece(project, key), bad = uses.find((u) => !KEY.test(u) || u === key);
  if (bad !== undefined) throw Error(`A part can’t lean on “${bad}”.`);
  write(project, path, pageWith(page, { ...piece, uses: [...new Set(uses)] }));
  return pageOfPiece(project, key).piece;
}

export function makePiece(project: string, { kind, name, uses = [] }: { kind: string; name: string; uses?: string[] }): Piece {
  const title = flat(name), base = title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[_\d]+|_+$/g, '').slice(0, 50) || 'part';
  if (!title) throw Error('Give it a name.');
  if (!KEY.test(kind)) throw Error(`“${kind}” is no kind of part.`);
  const folder = kind === 'character' ? PEOPLE : WORLD, taken = (k: string) => [WORLD, PEOPLE].some((f) => existsSync(at(project, `${f}/${k}.md`)));
  let key = base;
  for (let n = 2; taken(key); n++) key = `${base}_${n}`;
  write(project, `${folder}/${key}.md`, pageWith(`# ${title}\n`, { key, name: title, kind, step: 'dream', uses, rounds: [] }));
  return pageOfPiece(project, key).piece;
}

const itemsIn = (body: string) => body.split('\n').flatMap((l) => /^[-*]\s+(.+)$/.exec(l)?.[1]?.trim() ?? []);
const ticksIn = (body: string) => itemsIn(body).flatMap((t): Tick[] => { const [, x, text] = /^\[([ xX])\]\s+(.+)$/.exec(t) ?? []; return text ? [{ text, done: x !== ' ' }] : []; });
/** "name: the rest". What has no such part is all name. */
const cut = (t: string): [string, string] => { const i = t.indexOf(': '); return i < 0 ? [t, ''] : [t.slice(0, i).trim(), t.slice(i + 2).trim()]; };

/** What the page of a part says beside its step. */
export function readMore(project: string, key: string): PieceMore {
  const parts = partsOf(pageOfPiece(project, key).page), of = (head: string) => part(parts, head), needs = of('Needs').split(/^###\s+/m).slice(1);
  return {
    is: flat(of('What it is')), not: flat(of('Must not become')),
    // the question ends at its question mark, so a colon in it cuts nothing
    questions: ticksIn(of('Open questions')).map(({ text, done }) => { const [, q, a] = /^(.*?\?):\s+(.+)$/.exec(text) ?? [, ...(done ? cut(text) : [text, ''])]; return { text: q!, done, answer: a! }; }),
    made: ticksIn(of('Made of')),
    versions: itemsIn(of('Versions')).map((t) => { const chosen = /\s*\(chosen\)\s*$/i.test(t), [name, why] = cut(t.replace(/\s*\(chosen\)\s*$/i, '')); return { name, why, chosen }; }),
    needs: NEEDS.flatMap((kind) => { const all = ticksIn(needs.find((n) => n.split('\n', 1)[0]!.trim().toLowerCase() === kind.toLowerCase()) ?? ''); return all.length ? [{ kind, all }] : []; }),
    tests: itemsIn(of('Tests')).flatMap((t) => { const [, at, n, what] = /^(\d{4}-\d\d-\d\d(?: \d\d:\d\d)?),\s*(\d{1,4})\s+(?:person|people):\s*(.*)$/.exec(t) ?? []; return at ? [{ at, people: Number(n), what: what! }] : []; }).sort((a, b) => b.at.localeCompare(a.at)),
  };
}

const NEXT = 'docs/NEXT_VERSION.md';
/** The one version that is worked towards now. Null: nobody chose what goes in it. */
export function readNext(project: string): NextVersion | null {
  const page = lf(read(project, NEXT));
  if (!page.trim()) return null;
  const parts = partsOf(page), top = parts[0]!.body;
  return {
    name: /^#\s+(.+?)\s*$/m.exec(top)?.[1] ?? 'The next version', why: flat(top.replace(/^#\s+.+$/m, '')),
    parts: itemsIn(part(parts, 'Parts')).flatMap((t) => { const [key, step] = cut(t); return KEY.test(key) && isStep(step) ? [{ key, step }] : []; }),
  };
}
export function saveNext(project: string, { name, why, parts: all }: NextVersion): NextVersion {
  const bad = all.find((p) => !KEY.test(p.key) || !isStep(p.step));
  if (bad) throw Error(`“${bad.key}” can’t be in a version like this.`);
  const parts = partsOf(lf(read(project, NEXT)));
  parts[0]!.body = [`# ${flat(name) || 'The next version'}`, flat(why)].filter(Boolean).join('\n\n');
  // its own words may be empty, and then the heading stays for the next time
  const list = parts.find((p) => p.head.toLowerCase() === 'parts'), body = [...new Map(all.map((p) => [p.key, `- ${p.key}: ${p.step}`])).values()].join('\n');
  if (list) list.body = body; else parts.push({ head: 'Parts', body });
  write(project, NEXT, pageOf(parts));
  return readNext(project)!;
}
