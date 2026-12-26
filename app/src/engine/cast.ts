import { createHash } from 'node:crypto';
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { relative } from 'node:path';
import { CHANGED, changesIn, isOlder, markOf, sheetFile, soundLook, strokesIn, WAYS, type Cast, type Change, type Look, type Member, type Proposal, type Way } from '../shared/cast';
import { COLOURS, PARTS, VIEWS, type Part, type View } from '../shared/figure';
import { godotIn } from './engine';
import { at, calm, lf, loud, pageOf, part, partsOf, put, read, write } from './pages';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { inkFiles } from './tale';
import { Wrote } from './wrote';

// How the characters look, in the same files where the story keeps who they are

const PEOPLE = 'characters', DRAWN = `${PEOPLE}/concept`, IGNORE = `${DRAWN}/.gdignore`;
const KEY = /^[a-z][a-z0-9_]{0,59}$/;
const pathOf = (key: string) => `${PEOPLE}/${key}.md`, viewOf = (key: string, view: View) => `${DRAWN}/${key}/${view}.svg`;
const peopleIn = (project: string) => { const folder = at(project, PEOPLE); try { return readdirSync(folder).filter((f) => f.endsWith('.md') && KEY.test(f.slice(0, -3))).map((f) => f.slice(0, -3)).sort(); } catch { return []; } };

// The fields between the marks. Only what stands here is Cairvio's: a line it doesn't know stays

const FENCE = /^```ya?ml[ \t]*\n([\s\S]*?)^```[ \t]*$/m;
const plain = (v: string) => { const t = v.trim(), quoted = /^"((?:[^"\\]|\\.)*)"|^'([^']*)'/.exec(t); return quoted ? (quoted[1]?.replace(/\\(.)/g, '$1') ?? quoted[2]!) : t.replace(/\s+#.*$/, ''); };
/** Each field with its lines: one that goes on further in belongs to the field above it. */
const fieldsOf = (yaml: string) => {
  const out: { key: string; raw: string[] }[] = [];
  for (const l of yaml.split('\n')) { const key = /^([A-Za-z_][\w-]*)\s*:/.exec(l)?.[1]; if (key) out.push({ key, raw: [l] }); else if (/^\s+\S/.test(l) && out.length) out.at(-1)!.raw.push(l); else if (l.trim()) out.push({ key: '', raw: [l] }); }
  return out;
};
type Fields = ReturnType<typeof fieldsOf>;
const valueOf = (f: Fields, key: string) => { const l = f.find((x) => x.key === key)?.raw[0]; return l === undefined ? undefined : plain(l.slice(l.indexOf(':') + 1)) || undefined; };
const pairsOf = (f: Fields, key: string) => Object.fromEntries((f.find((x) => x.key === key)?.raw.slice(1) ?? []).flatMap((l) => { const [, k, v] = /^\s+([\w-]+)\s*:(.*)$/.exec(l) ?? []; return k ? [[k, plain(v!)]] : []; }));
const setField = (f: Fields, key: string, raw: string[] | null) => { const i = f.findIndex((x) => x.key === key); if (!raw) { if (i >= 0) f.splice(i, 1); } else if (i >= 0) f[i]!.raw = raw; else f.push({ key, raw }); };
const OWN = ['height_cm', 'head_cm', 'shoulders_cm', ...Object.keys(PARTS), 'colours', 'sheet', 'mark', 'made_from', 'card_model', 'card_sprites'];
const RULES = 'Always the same:';

/** The list of rules under its line, and the rest of what stands there. */
function rulesIn(body: string): { rules: string[]; rest: string } {
  const lines = body.split('\n'), i = lines.findIndex((l) => l.trim().toLowerCase() === RULES.toLowerCase());
  if (i < 0) return { rules: [], rest: body.trim() };
  let end = i + 1;
  const rules: string[] = [];
  for (; end < lines.length; end++) { const l = lines[end]!, item = /^[-*]\s+(.+)$/.exec(l)?.[1]; if (item) rules.push(item.trim()); else if (rules.length && /^\s+\S/.test(l)) rules.push(`${rules.pop()!} ${l.trim()}`); else if (l.trim()) break; }
  return { rules, rest: [...lines.slice(0, i), ...lines.slice(end)].join('\n').trim() };
}
const cardIn = (f: Fields, way: Way) => { const [, n, mark] = /^(\d{1,9})\s+([0-9a-f]+)$/.exec(valueOf(f, `card_${way}`) ?? '') ?? []; return n ? { number: Number(n), mark: mark! } : undefined; };
/** What a game uses to show someone: a scene of theirs, the model itself, or a sheet of sprites. */
const FILES = ['.tscn', '.glb', '.png'];
function fileOf(project: string, key: string): string | undefined {
  const root = godotIn(project), inside = root ? relative(project, root).replaceAll('\\', '/') : '', game = inside ? [`${inside}/`, ''] : [''];
  return game.flatMap((d) => FILES.map((e) => `${d}${PEOPLE}/${key}${e}`)).find((f) => existsSync(at(project, f)));
}
const by = (svg: string) => createHash('sha256').update(svg).digest('hex').slice(0, 12), SIGNED = / data-by="cairvio ([0-9a-f]+)"/;
/** A drawing with a sign that Cairvio made it as it is. */
const signed = (svg: string) => svg.replace('<svg ', () => `<svg data-by="cairvio ${by(svg)}" `);
/** Whether nothing of somebody else would be lost with it. */
function isOurs(project: string, m: Member | undefined, v: View): boolean {
  const svg = lf(read(project, viewOf(m?.key ?? '', v)));
  return !svg || by(svg.replace(SIGNED, '')) === SIGNED.exec(svg)?.[1] || Boolean(m?.look && svg.replace(SIGNED, '') === sheetFile(m.look, v));
}
/** Everyone who says something in the story. */
const speakers = (project: string) => new Set([...inkFiles(project).map((f) => f.ink).join('\n').matchAll(/^\s*([a-z][a-z0-9_]*):/gm)].map((m) => m[1]!));
function memberOf(project: string, key: string, page: string, speaks: boolean): Member {
  const parts = partsOf(page), looks = part(parts, 'Looks'), yaml = FENCE.exec(looks)?.[1], f = fieldsOf(yaml ?? ''), file = fileOf(project, key);
  const { rules } = rulesIn(looks.replace(FENCE, '')), colours = pairsOf(f, 'colours');
  const drawn = Object.fromEntries(VIEWS.map((v) => [v, yaml === undefined ? [] : strokesIn(lf(read(project, viewOf(key, v))))])), isDrawn = VIEWS.every((v) => drawn[v]!.length > 2);
  // without its drawing an animal would come back as a person
  const lost = !isDrawn && Boolean(valueOf(f, 'sheet')) && !Object.keys(PARTS).some((p) => valueOf(f, p));
  const look = yaml === undefined || lost || !(valueOf(f, 'height_cm') || Object.keys(colours).length) ? null
    : soundLook({ height: valueOf(f, 'height_cm'), head: valueOf(f, 'head_cm'), shoulders: valueOf(f, 'shoulders_cm'), shapes: Object.fromEntries(Object.keys(PARTS).map((p) => [p, valueOf(f, p)])), colours, always: rules, ...(isDrawn ? { drawn } : {}) });
  const cards = Object.fromEntries((Object.keys(WAYS) as Way[]).flatMap((w) => { const c = cardIn(f, w); return c ? [[w, c]] : []; })), from = valueOf(f, 'made_from');
  // whatever stands there beside the look: words without a heading, a line in the look that Cairvio doesn't know
  const more = speaks || parts.some((p, i) => (i && p.head ? !/^(?:who|looks)$/i.test(p.head) && p.body : p.body.replace(/^#\s+.+$/m, '').trim())) || Boolean(rulesIn(looks.replace(FENCE, '')).rest) || f.some((x) => !OWN.includes(x.key));
  return { key, name: /^#\s+(.+?)\s*$/m.exec(parts[0]!.body)?.[1] ?? key, who: loud(part(parts, 'Who')), look, cards, ...(file ? { file } : {}), ...(from ? { from } : {}), ...(more ? { story: true as const } : {}) };
}

const flat = (t: string) => t.replace(/\s+/g, ' ').trim();
function looksPart(was: string, m: Member): string {
  const found = FENCE.exec(was), f = fieldsOf(found?.[1] ?? ''), { rest } = rulesIn(was.replace(FENCE, '')), l = m.look;
  if (!l) { for (const k of OWN) setField(f, k, null); } else {
    const one = (k: string, v: string | number | undefined) => setField(f, k, v === undefined ? null : [`${k}: ${v}`]), person = !l.drawn;
    one('height_cm', l.height); one('head_cm', person ? l.head : undefined); one('shoulders_cm', person ? l.shoulders : undefined);
    for (const p of Object.keys(PARTS) as Part[]) one(p, person ? (PARTS[p] as Record<string, string>)[l.shapes[p]] : undefined);
    setField(f, 'colours', ['colours:', ...Object.entries(l.colours).map(([k, c]) => `  ${k}: "${c}"`)]);
    one('sheet', `concept/${m.key}`); one('mark', markOf(l));
    if (m.from && !valueOf(f, 'made_from')) one('made_from', /^[0-9a-f]{1,40}$/.test(m.from) ? m.from : undefined);
    for (const w of Object.keys(WAYS) as Way[]) { const c = m.cards[w]; one(`card_${w}`, c ? `${c.number} ${c.mark}` : undefined); }
  }
  const yaml = f.flatMap((x) => x.raw);
  return [yaml.length && `\`\`\`yaml\n${yaml.join('\n')}\n\`\`\``, l?.always.length && `${RULES}\n\n${l.always.map((t) => `- ${flat(t)}`).join('\n')}`, rest].filter(Boolean).join('\n\n');
}
/** `leave`: how they look can't be read, so it stays as it is. */
function pageWith(was: string, m: Member, leave: boolean): string {
  const parts = partsOf(was), title = `# ${flat(m.name) || m.key}`, looks = leave ? part(parts, 'Looks') : looksPart(part(parts, 'Looks'), m);
  parts[0]!.body = /^#\s+.+$/m.test(parts[0]!.body) ? parts[0]!.body.replace(/^#\s+.+$/m, () => title) : [title, parts[0]!.body].filter(Boolean).join('\n\n');
  put(parts, 'Who', calm(m.who));
  if (looks) put(parts, 'Looks', looks); else parts.splice(0, parts.length, ...parts.filter((p) => p.head.toLowerCase() !== 'looks'));
  return pageOf(parts);
}

export function readCast(project: string): Cast {
  const odd: string[] = [], speak = speakers(project);
  const all = peopleIn(project).flatMap((key) => {
    // one page that can't be read is no reason to hide everybody else
    try { const page = lf(read(project, pathOf(key))), drawn = VIEWS.map((v) => lf(read(project, viewOf(key, v)))); return [{ page, drawn, m: memberOf(project, key, page, speak.has(key)) }]; } catch (e) { odd.push(`${pathOf(key)} isn’t shown here: ${(e as Error).message}`); return []; }
  });
  for (const { page, m } of all) if (!m.look && FENCE.test(part(partsOf(page), 'Looks'))) odd.push(`Cairvio can’t read how ${m.name} looks in ${pathOf(m.key)}. ${existsSync(at(project, viewOf(m.key, 'front'))) ? 'There is no height and no colour in it, or a drawing beside it is damaged.' : `The drawings in ${DRAWN}/${m.key} are missing.`} What stands there stays until you choose a new look.`);
  // a model that is made meanwhile is no reason to refuse a change, so it doesn't count
  const mark = createHash('sha256').update(JSON.stringify(all.map(({ m, page, drawn }) => [m.key, page, drawn]))).digest('hex');
  return { people: all.map((x) => x.m), mark, ...(odd.length ? { odd } : {}), ...(godotIn(project) ? { godot: true as const } : {}) };
}

const str = (v: unknown) => String(v ?? '');
function sound(m: Member): Member {
  if (!KEY.test(str(m.key))) throw Error(`A character can’t have the name “${str(m.key)}”.`);
  const cards = Object.fromEntries((Object.keys(WAYS) as Way[]).flatMap((w) => { const c = m.cards?.[w]; return c && Number.isInteger(c.number) && c.number > 0 && /^[0-9a-f]+$/.test(str(c.mark)) ? [[w, { number: c.number, mark: c.mark }]] : []; }));
  return { key: m.key, name: str(m.name), who: str(m.who), look: m.look ? soundLook(m.look) : null, cards, ...(m.from ? { from: str(m.from) } : {}) };
}
const same = (a: Member, b: Member) => JSON.stringify([a.name, a.who, a.look, a.cards]) === JSON.stringify([b.name, b.who, b.look, b.cards]);

/** Writes the characters over those they were read from. Whatever an agent or an editor did meanwhile is never written over. */
export function saveCast(project: string, given: Cast): Cast {
  const was = readCast(project), people = given.people.map(sound);
  if (was.mark !== given.mark) throw Error(CHANGED);
  if (new Set(people.map((m) => m.key)).size !== people.length) throw Error('Two characters have the same name.');
  const gone = was.people.filter((m) => !people.some((x) => x.key === m.key)), kept = gone.find((m) => m.story);
  if (kept) throw Error(`The page of ${kept.name} holds more than the look, such as something of the story, so it stays. You can take only the look away.`);
  const hidden = people.find((m) => !was.people.some((x) => x.key === m.key) && existsSync(at(project, pathOf(m.key))));
  if (hidden) throw Error(`There is a page for ${hidden.name} already, in ${pathOf(hidden.key)}, and Cairvio can’t read it.`);
  const done: string[] = [], aside: string[] = [], save = (path: string, text: string) => { write(project, path, text); done.push(path); };
  const away = (m: Member) => { for (const v of VIEWS) if (isOurs(project, m, v) && existsSync(at(project, viewOf(m.key, v)))) { rmSync(at(project, viewOf(m.key, v))); done.push(viewOf(m.key, v)); } };
  try {
    for (const m of people) {
      const before = was.people.find((x) => x.key === m.key);
      if (before && same(before, m)) continue;
      save(pathOf(m.key), pageWith(lf(read(project, pathOf(m.key))), m, !m.look && !before?.look));
      if (m.look) {
        // so that Godot doesn't take these drawings into the game
        save(IGNORE, '');
        for (const v of VIEWS) {
          const path = viewOf(m.key, v), next = sheetFile(m.look, v);
          if (lf(read(project, path)).replace(SIGNED, '') === next) continue;
          if (!isOurs(project, before ?? m, v)) { const kept = freeBeside(project, path); renameSync(at(project, path), at(project, kept)); aside.push(kept); }
          save(path, signed(next));
        }
      } else if (before?.look) away(before);
    }
    for (const m of gone) { rmSync(at(project, pathOf(m.key)), { force: true }); done.push(pathOf(m.key)); away(m); }
  } finally { wrote.add(project, done); }
  const now = readCast(project);
  return aside.length ? { ...now, odd: [...(now.odd ?? []), `You drew something yourself where Cairvio keeps its drawings. Yours is safe, now as ${aside.join(' and ')}.`] } : now;
}
function freeBeside(project: string, path: string): string {
  for (let i = 1; ; i++) { const to = path.replace(/\.svg$/, `-own${i > 1 ? `-${i}` : ''}.svg`); if (!existsSync(at(project, to))) return to; }
}

/** What this page wrote, until it is committed. */
export const wrote = new Wrote();
export const keepCast = (project: string): Promise<void> => { const n = readCast(project).people.length; return wrote.commit(project, `Characters: ${n} ${n === 1 ? 'character' : 'characters'}`); };

/** What a session gets to make someone for the game. */
export function castCard(m: Member, way: Way): { title: string; body: string } {
  if (!m.look) throw Error(CHANGED);
  const older = isOlder(m), what = way === 'model' ? '3D model' : 'sprites';
  return {
    title: older ? `Bring the ${what} of ${m.name} up to date` : `Make the ${what} of ${m.name}`,
    body: [m.who, `The sheet is in \`${pathOf(m.key)}\` under Looks: ${m.look.height} cm tall, with every colour. The front, side and back are drawn in \`${DRAWN}/${m.key}/\`.${older ? ` The game has an older look now, in \`${m.file!}\`.` : ''}`, `Use the skill \`characters:characters\`, for ${way === 'model' ? 'a 3D model made in Blender' : 'a sheet of sprites'}.`].filter(Boolean).join('\n\n'),
  };
}

// What the agent does for it

export interface Dresser {
  three(project: string, c: Cast, key: string, wish: string): Promise<Proposal[]>;
  change(project: string, c: Cast, key: string, wish: string): Promise<Change>;
}
const text = { type: 'string' } as const, number = { type: 'number' } as const, KINDS = { person: 'person', drawn: 'drawn' };
const many = (properties: Record<string, unknown>) => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } });
const LOOK = { kind: { type: 'string', enum: Object.values(KINDS) }, height: number, head: number, shoulders: number, ...Object.fromEntries(Object.entries(PARTS).map(([p, all]) => [p, { type: 'string', enum: Object.keys(all) }])), colours: many({ part: text, colour: text }), ...Object.fromEntries(VIEWS.map((v) => [v, many({ d: text, part: text, shade: number })])) };
const shaped = (properties: Record<string, unknown>) => list(properties, Object.keys(properties));
const PROPOSALS = shaped({ title: text, why: text, ...LOOK }), CHANGE = shaped({ said: text, ...LOOK });

const HOW = `Heights are in centimetres. "kind" is "person" for someone with a human body, also a dwarf, a witch or a knight. They are put together from these choices:
${Object.entries(PARTS).map(([p, all]) => `- "${p}": ${Object.entries(all).map(([k, l]) => `${k} (${l.toLowerCase()})`).join(', ')}`).join('\n')}
"head" is how wide the head is and "shoulders" how wide the shoulders are. A small child of 110 has a head of about 36 and shoulders of 26, a grown-up of 175 a head of 38 and shoulders of 40. "colours" has one for each of ${Object.keys(COLOURS).join(', ')}, as #rrggbb, and "front", "side" and "back" are empty.
"kind" is "drawn" for everyone else, such as an animal, a robot, a monster, a vehicle or a thing with a face. Draw it three times, in "front", "side" (it looks to the left) and "back": 8 to 40 flat shapes each, the first one at the back, in a box of 100 by 100. It stands on y = 100, in the middle at x = 50, and its highest point is near y = 0 unless it is wider than it is high. "d" is an SVG path with only path letters and numbers. "part" is what the shape belongs to, in small letters, such as body, belly, eye or wheel: the same names in all three. "shade" makes it lighter (up to 0.8) or darker (down to -0.8) than the colour of its part, and is 0 otherwise. "colours" has one for each part, as #rrggbb, 3 to 8 in all. It is the same body in all three drawings: the same height, and each part at the same height. "head", "shoulders" and the choices don't count then.
Someone must be known by their outline alone, also when they are small on the screen, and look like nobody else in the game.`;
const lookOut = (l: Look) => ({ kind: l.drawn ? KINDS.drawn : KINDS.person, height: l.height, ...(l.drawn ? l.drawn : { head: l.head, shoulders: l.shoulders, ...l.shapes }), colours: Object.entries(l.colours).map(([part, colour]) => ({ part, colour })) });
const others = (c: Cast, key: string) => fence('others', JSON.stringify(c.people.filter((m) => m.key !== key && m.look).slice(0, 30).map((m) => { const { height, colours, drawn, shapes } = m.look!; return { name: m.name, who: m.who.slice(0, 300), height, colours, ...(drawn ? {} : shapes) }; }), null, 1));
const about = (m: Member) => fence('who', JSON.stringify({ name: m.name, who: m.who, ...(m.look ? { alwaysTheSame: m.look.always, looksNow: lookOut(m.look) } : {}) }, null, 1));
export const threeLooks = (c: Cast, m: Member, wish: string) => `Give three clearly different directions for how one character of a game looks. ${c.people.some((x) => x.look) ? '' : 'Look in this folder first what the game is and which colours it has. '}They differ in outline, build and colour, and not only in a colour. All three fit who the character is.
${DATA}
${HOW}
Exactly three points. "title" is 1 to 4 words, and "why" says in one plain sentence what this look tells about them. Write in the language of what stands under "who".
${m.look?.always.length ? 'What stands under "alwaysTheSame" holds in all three.\n' : ''}${wish ? `\nWhat the person asks for it:\n${fence('wish', wish)}\n` : ''}
${about(m)}

${others(c, m.key)}`;
export const changeLook = (c: Cast, m: Member, wish: string) => `Change how one character of a game looks, just as the person asks and nothing else. Everything they don't name keeps exactly the value it has now, in every view.
${DATA}
${HOW}
Exactly one point, with the whole look after the change. "said" says in one short plain sentence what you changed, in the language of the person. What stands under "alwaysTheSame" stays, unless the person asks for that very thing. When it can't be done with these choices, come as near as you can and say so in "said".

What the person asks:
${fence('wish', wish)}

${about(m)}

${others(c, m.key)}`;

type Raw = Record<string, unknown>;
/** The look in an answer. What isn't there or can't be stays as it was. */
export function toLook(r: Raw, was?: Look | null): Look | null {
  const colours = Object.fromEntries((Array.isArray(r.colours) ? r.colours as Raw[] : []).map((c) => [words(c?.part, 30).toLowerCase(), words(c?.colour, 7)])), isDrawn = r.kind === KINDS.drawn;
  const l = soundLook({ height: r.height, head: r.head, shoulders: r.shoulders, shapes: r, colours, ...(isDrawn ? { drawn: r } : {}) }, was ?? undefined);
  return isDrawn && !l.drawn ? null : { ...l, always: was?.always ?? [] };
}
export function toProposals(out: unknown, was?: Look | null): Proposal[] {
  return rows(out).flatMap((r): Proposal[] => { const title = words(r.title, 60), look = toLook(r, was); return title && look ? [{ title, why: words(r.why, 300), look }] : []; }).slice(0, 3);
}
export function toChange(out: unknown, was: Look): Change {
  const [r] = rows(out), look = r && toLook(r, was);
  if (!look) throw Error('There was no look in it.');
  if (!changesIn(was, look).length) throw Error(words(r.said, 300) || 'Nothing changed. Say it in another way.');
  return { look, said: words(r.said, 300) };
}
export function dresser(query: OneShot, env?: Record<string, string | undefined>): Dresser {
  const how = (maxTurns: number) => ({ model: 'opus', fallbackModel: 'sonnet', maxTurns, ...(env ? { env } : {}) }), of = (c: Cast, key: string) => c.people.find((m) => m.key === key)!;
  return {
    async three(project, c, key, wish) {
      const m = of(c, key), three = toProposals(await readOnce(query, project, threeLooks(c, m, wish), PROPOSALS, how(c.people.some((x) => x.look) ? 8 : 30), 10), m.look);
      if (three.length < 2) throw Error('There were no directions in it.');
      return three;
    },
    async change(project, c, key, wish) { const m = of(c, key); return toChange(await readOnce(query, project, changeLook(c, m, wish), CHANGE, how(6)), m.look!); },
  };
}
