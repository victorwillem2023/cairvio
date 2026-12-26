import type { Do, Scene } from './spoken';

// What can be said, from the same list as what can be done. Every order has its sentence here, or says why it has none, so the two can't drift apart.

interface About { /** What is picked, or stands first. */ it: string; other: string; drawn: string; role: string; picked: boolean }
export const TIPS: Record<Do['do'], ((a: About) => string) | null> = {
  ring: (a) => (a.picked ? 'Circle it' : `Circle ${a.it}`), tie: (a) => (a.other ? `Connect ${a.it} with ${a.other}` : ''), sign: (a) => `Draw a star on ${a.it}`, draw: (a) => (a.picked ? 'Draw a boat next to it' : 'Draw a boat'),
  note: (a) => `Put a note on ${a.it} saying …`, idea: () => 'New idea …', part: () => 'Make a part called …', card: () => 'Make a card saying …', type: () => 'Add to my prompt: make the buttons bigger',
  size: (a) => (a.drawn ? `Make the ${a.drawn} bigger` : ''), move: (a) => (a.drawn ? `Put the ${a.drawn} next to ${a.it}` : `Move ${a.it} to the right`), drop: (a) => (a.drawn ? `Remove the ${a.drawn}` : `Delete ${a.it}`), keep: (a) => `Keep ${a.it}`,
  open: (a) => `Open ${a.it}`, enter: (a) => `Go inside ${a.it}`, leave: () => 'Go back up', into: (a) => (a.other ? `Put ${a.it} inside ${a.other}` : ''), uses: (a) => (a.other ? `${a.it} uses ${a.other}` : ''), mine: (a) => `I will do ${a.it} myself`,
  call: (a) => (a.role ? (a.picked ? `${a.role}, what do you think of this?` : `${a.role}, what do you think of ${a.it}?`) : ''), agent: () => 'Add a businessman to my team', staff: (a) => (a.role ? `Pause the ${a.role.toLowerCase()}` : ''), look: () => 'Look over the map', think: (a) => `Think about ${a.it}`,
  zoom: () => 'Show everything', pick: (a) => `Where is ${a.it}?`, go: () => 'Go to the Studio', send: () => 'Send it', clear: () => 'Clear everything', undo: () => 'Undo that', off: () => 'Stop listening',
  set: () => 'Turn on tips', press: () => 'Press …',
  // answers to a question, and the list itself
  help: null, yes: null, no: null,
  // only Claude reads these, so they are no tip that always works
  colour: null, fill: null, nudge: null, again: null, drawing: null, window: null, try: null, remark: null, use: null,
};
/** Works on every page. */
const ALWAYS: Do['do'][] = ['go', 'press', 'card', 'type', 'set', 'undo', 'off'];
const NOW: Record<'drawn' | 'picked' | 'none', Do['do'][]> = {
  drawn: ['size', 'move', 'call', 'undo', 'type'], picked: ['call', 'note', 'ring', 'draw', 'mine', 'type'], none: ['ring', 'call', 'draw', 'part', 'idea', 'type', 'note', 'look', 'tie', 'go'],
};
function aboutNow(s: Scene): About {
  const parts = s.things.filter((t) => !t.sort), picked = parts.find((t) => s.picked.includes(t.id)), last = parts.find((t) => s.last.includes(t.id)), it = picked ?? last ?? parts[0];
  const drawn = s.things.find((t) => t.sort === 'mark' && s.last.includes(t.id) && s.before?.do === 'draw')?.name ?? '';
  return { it: it?.name ?? '', other: parts.find((t) => t !== it)?.name ?? '', drawn, role: s.roles[0]?.name ?? '', picked: Boolean(picked) };
}
const says = (all: Do['do'][], can: (d: Do['do']) => boolean, a: About) => all.flatMap((d) => { const t = ALWAYS.includes(d) || can(d) ? TIPS[d]?.(a) : ''; return t && (a.it || !t.includes('  ')) ? [t.trim()] : []; });
/** What fits this moment, best first. */
export function tipsNow(s: Scene, can: (d: Do['do']) => boolean): string[] {
  const a = aboutNow(s), when = a.drawn ? 'drawn' as const : a.picked ? 'picked' as const : 'none' as const, needs = (d: Do['do']) => can(d) && (a.it !== '' || ['draw', 'part', 'idea', 'look'].includes(d));
  return says(NOW[when], needs, a);
}
/** Everything that can be said here. */
export function allTips(s: Scene, can: (d: Do['do']) => boolean): string[] {
  const a = aboutNow(s);
  return says((Object.keys(TIPS) as Do['do'][]), (d) => can(d) && (a.it !== '' || ['draw', 'part', 'idea', 'look', 'zoom', 'leave'].includes(d)), { ...a, picked: false });
}
