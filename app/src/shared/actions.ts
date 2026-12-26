import { WINDOW_DOES } from './hear';
import { isHue } from './colours';
import { used } from './offers';
import type { Named } from './sounds-like';
import { SIGNS, type Do, type Scene } from './spoken';

// The one list of what can be asked of Cairvio. Whoever reads a sentence picks from it, a script checks what was picked, and nothing else can come out.
// Every order has to stand here, or say why it doesn't: TypeScript refuses a new one that is left out.

type Takes = 'things' | 'thing' | 'text' | 'place' | 'role' | 'member' | 'button' | 'field' | 'setting' | 'value' | 'kind' | 'colour' | readonly string[];
export interface Action { does: string; /** A question mark at the end: it can be left out. */ takes: Record<string, Takes> }
export const ACTIONS: Record<Do['do'], Action | null> = {
  ring: { does: 'draw a circle around things', takes: { on: 'things' } },
  tie: { does: 'draw an arrow from a to b (connect, link)', takes: { a: 'thing', b: 'thing' } },
  sign: { does: 'draw a sign on a thing (cross = cross out, line under = underline)', takes: { sign: SIGNS, on: 'thing' } },
  draw: { does: 'draw a picture of something that is not in the sign list, on a free spot. "text" is all they said about it, with its colours: it becomes a drawing of coloured lines, so a material, paint or shading they ask for goes in "not" too. "name" one or two words for what it is, without the colours. "on" only when it must be on top of a thing, "by" when it must be beside one', takes: { text: 'text', 'name?': 'text', 'on?': 'thing', 'by?': 'thing' } },
  size: { does: 'make a drawing bigger or smaller (not parts)', takes: { on: 'thing', to: ['bigger', 'smaller'] } },
  again: { does: 'draw a drawing again when they don’t like it, or want it different in a way no other action here does: "that doesn’t look great", "make it rounder", "give it a chimney". "text" is what should be different, whole in itself: after "more realistic", "a bit more" is "even more realistic". It is left out when they only say it isn’t good. Never ask what should be different: it is drawn again with more care', takes: { on: 'thing', 'text?': 'text' } },
  drawing: { does: 'use a drawing somewhere else, or go through how it was: "save" keeps it as files in the project, "prompt" lays the picture itself beside the words of their prompt, "page" makes one page of it with every step it had, "open page" shows that page in the browser, "earlier" and "later" go one step back or forward in how it looked', takes: { on: 'thing', to: ['save', 'prompt', 'page', 'open page', 'earlier', 'later'] } },
  colour: { does: 'give a drawing another colour, or only one part of it, such as the roof. "hue" is the colour as #rrggbb, "name" the word for it', takes: { on: 'thing', hue: 'colour', name: 'text', 'part?': 'text' } },
  move: { does: 'move a thing: one way, or beside another thing', takes: { on: 'thing', 'way?': ['left', 'right', 'up', 'down'], 'by?': 'thing' } },
  drop: { does: 'remove one thing. Use it once for each thing', takes: { on: 'thing' } },
  note: { does: 'leave a note with a text on a thing', takes: { on: 'thing', text: 'text' } },
  idea: { does: 'keep a loose idea', takes: { text: 'text' } },
  part: { does: 'make a new part of the project (item, element, screen). It needs a name', takes: { text: 'text', 'kind?': 'kind' } },
  card: { does: 'make a card (task, ticket) on the work board', takes: { text: 'text' } },
  type: { does: 'add words to the prompt that waits to be sent (queue, my prompt, message box)', takes: { text: 'text' } },
  clear: { does: 'empty the prompt', takes: {} },
  send: { does: 'send the prompt', takes: {} },
  call: { does: 'ask an agent for something, by its role. "text" is what is asked, "on" what it is about', takes: { role: 'role', text: 'text', 'on?': 'things' } },
  agent: { does: 'add a new agent (helper, role, team member) to the team. "text" is who it is, with its name and all they said about it', takes: { text: 'text' } },
  staff: { does: 'pause an agent of the team, wake it again, take it out, or give it another name: "no, it’s called Art" right after one was added renames that one. "name" is the new name', takes: { role: 'member', to: ['pause', 'wake', 'out', 'rename'], 'name?': 'text' } },
  look: { does: 'let the maker look over the whole map by itself', takes: {} },
  think: { does: 'let an agent think along about things', takes: { on: 'things' } },
  keep: { does: 'keep an idea', takes: { on: 'thing' } },
  into: { does: 'put one part inside another', takes: { on: 'thing', to: 'thing' } },
  uses: { does: 'say that part a uses part b (only when they say "uses" or "needs")', takes: { a: 'thing', b: 'thing' } },
  mine: { does: 'the person will make this part themselves, so agents leave it alone', takes: { on: 'thing' } },
  pick: { does: 'show or select a thing on this page', takes: { on: 'things' } },
  open: { does: 'open the page of a part', takes: { on: 'thing' } },
  enter: { does: 'go inside a part', takes: { on: 'thing' } },
  leave: { does: 'go one layer up', takes: {} },
  zoom: { does: 'zoom the page', takes: { to: ['in', 'out', 'all'] } },
  go: { does: 'go to a page, a session, a project or a page of the settings', takes: { to: 'place' } },
  set: { does: 'change a setting', takes: { what: 'setting', to: 'value' } },
  press: { does: 'press a button that is on the screen, when no other action does it', takes: { on: 'button' } },
  try: { does: 'let the maker, an agent with tools, work something out in this project when no other action here does it: make a 3D model, change the app or the game, find something out. "text" is the whole wish in one clear sentence, with what "it" is', takes: { text: 'text' } },
  remark: { does: 'keep what they think of Cairvio itself, such as "it is a bit slow". Only for a remark, never for an order', takes: { text: 'text' } },
  nudge: { does: 'move something from the Buttons list that says "moves" behind it, a step at a time: a scene, a clip, a grip of a figure, the line between two windows. "times" is how many steps, for "a lot" about 8', takes: { on: 'button', way: ['left', 'right', 'up', 'down'], 'times?': 'text' } },
  fill: { does: 'write in a field on the page, or set a slider to a number. It takes the place of what stands there', takes: { on: 'field', text: 'text' } },
  undo: { does: 'take back the last thing that was done', takes: {} },
  off: { does: 'stop listening', takes: {} },
  window: { does: 'what the window of Cairvio itself does, like the three buttons in its top corner: as big as the screen, small again, put away, the whole screen, or close Cairvio', takes: { to: WINDOW_DOES } },
  help: { does: 'show what can be said', takes: {} },
  // answers to a question of the script itself, and offers (which use their dotted name), never go past a model as these names
  yes: null, no: null, use: null,
};

type Raw = Record<string, unknown>;
/** What came of an earlier step in the same answer: `$1` is what the first one made. */
export const MADE = /^\$([1-9])$/;
/** An order that really can be done with what is here, or why it can't. Nothing a model makes up gets further than this. */
export function taken(raw: unknown, s: Scene, step: number): Do | { why: string } {
  const r = { ...(raw ?? {}) as Raw }, rawName = String(r.do);
  if (rawName.includes('.')) { const u = used(r, s.offers ?? [], s, step); return 'why' in u ? u : { do: 'use', ...u }; }
  const name = rawName as Do['do'], action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
  if (!action) return { why: 'That isn’t something Cairvio can do' };
  const has = (all: Named[] | undefined, id: unknown) => typeof id === 'string' && Boolean(all?.some((x) => x.id === id));
  const thing = (id: unknown) => has(s.things, id) || (typeof id === 'string' && Number(MADE.exec(id)?.[1] ?? 99) < step);
  const out: Raw = { do: name };
  // most actions say “on” for what they are about, so a model writes that where it is called otherwise too
  const about = 'on' in action.takes || 'on?' in action.takes ? undefined : Object.keys(action.takes)[0];
  for (const [key, takes] of Object.entries(action.takes)) {
    const field = key.replace('?', ''), maybe = key.endsWith('?'), given = r[field] ?? (field === about ? r.on : undefined), one = takes !== 'things' && Array.isArray(given) && given.length === 1 ? given[0] as unknown : given;
    // an agent is as often given by its name
    const all = takes === 'member' ? s.staff : takes === 'role' ? s.roles : undefined, v = all?.find((x) => x.id === one || x.name.toLowerCase() === String(one).toLowerCase())?.id ?? one;
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) { if (maybe) { if (takes === 'things') out[field] = []; continue; } return { why: `It isn’t clear ${takes === 'text' ? 'which words' : 'what'} that is about` }; }
    const ok = takes === 'things' ? (Array.isArray(v) ? v : [v]).every(thing) : takes === 'thing' ? thing(v) : takes === 'text' ? typeof v === 'string' && v.trim().length > 0 : takes === 'place' ? has(s.places, v) : takes === 'role' || takes === 'member' ? has(all, v) : takes === 'button' ? has(s.buttons, v) : takes === 'field' ? has(s.fields, v) : takes === 'setting' ? has(s.settings, v) : takes === 'colour' ? isHue(v) : takes === 'kind' ? has(s.kinds, v) : takes === 'value' ? has(s.settings?.find((x) => x.id === out.what)?.options, v) : takes.includes(v as string);
    if (!ok) { if (maybe) { if (takes === 'things') out[field] = []; continue; } return { why: 'I couldn’t find what that is about' }; }
    out[field] = takes === 'things' ? [...new Set(Array.isArray(v) ? v : [v])] : takes === 'text' ? (v as string).trim().slice(0, 2000) : v;
  }
  if (name === 'move') { const { on, way, by } = out; return way || by ? { do: 'move', on: on as string, to: by ? { by: by as string } : { way: way as 'left' } } : { why: 'It isn’t clear where that should go' }; }
  if (name === 'part') out.kind ??= '';
  if ((name === 'tie' || name === 'uses') && out.a === out.b) return { why: 'A thing can’t be connected with itself' };
  return out as Do;
}
