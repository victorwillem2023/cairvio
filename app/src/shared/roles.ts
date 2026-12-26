import { MIND_DOES, MINDS, mindName, type Mind } from './storm';

// The agents that can be called while something is made together, by the name of what they do. Typing and talking use this one list.

export type Helper = 'maker' | Mind | 'seller';
/** The maker knows how the project is made, so it answers when nobody in particular is called. */
export const HELPERS: readonly Helper[] = ['maker', ...MINDS, 'seller'];
export interface Role { id: Helper; name: string; does: string; /** Other words that people call it by. */ also: string[] }
const ALSO: Record<Helper, string[]> = {
  maker: ['creator', 'builder', 'developer', 'engineer', 'programmer'], dreamer: ['visionary'], user: ['player', 'customer'], doubter: ['critic', 'skeptic', 'sceptic'],
  seller: ['salesman', 'saleswoman', 'sales person', 'seller', 'sales', 'marketer'],
};
export const helperName = (h: Helper, play: boolean) => (h === 'maker' ? 'The maker' : h === 'seller' ? 'The salesperson' : mindName(h, play));
export const helperDoes = (h: Helper) => (h === 'maker' ? 'Reads your project, and says what it takes' : h === 'seller' ? 'Says what makes somebody want it' : MIND_DOES[h]);
/** The name alone, as it is said when somebody is called. */
export const callName = (h: Helper, play: boolean) => helperName(h, play).replace('The ', '').replace(/^./, (c) => c.toUpperCase());
export const rolesNow = (play: boolean): Role[] => HELPERS.map((id) => ({ id, name: callName(id, play), does: helperDoes(id), also: ALSO[id] }));
export const isHelper = (v: unknown): v is Helper => (HELPERS as readonly unknown[]).includes(v);

const NAMES = HELPERS.flatMap((id) => [callName(id, false), callName(id, true), ...ALSO[id]].map((n) => ({ id, n: n.toLowerCase() }))).sort((a, b) => b.n.length - a.n.length);
/** Behind a name without a comma one of these has to come: "User needs an account" calls nobody. */
const ASKS = 'please|can you|could you|would you|will you|help me|give (?:me|us|your)|look at|take a look|tell me|show me|what do you|what would you|how would you';
/** Who is called at the start of what somebody says, and what is asked of them. Null: nobody. */
export function calledIn(text: string): { role: Helper; words: string } | null {
  const said = text.trim();
  for (const { id, n } of NAMES) {
    const m = new RegExp(`^(?:(?:hey|hi|ok|okay)[ ,]+)?(?:(?:ask|call)(?: in)? )?@?(?:the |my )?${n}(?:\\s*[,:]\\s*|\\s+(?=(?:${ASKS})\\b)|(?<=^(?:ask|call)\\b.*)\\s+|\\s*$)`, 'i').exec(said);
    if (m) return { role: id, words: said.slice(m[0].length).trim() };
  }
  return null;
}
