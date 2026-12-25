import { existsSync, readdirSync } from 'node:fs';
import { isBack, PART_STEPS, type Piece, type PartStep, type Pieces, type Round } from '../shared/rounds';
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
