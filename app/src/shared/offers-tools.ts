import { line, type Offer, type Offers } from './offers';

// The tools of a connected program or plugin, as offers. MCP has the list (tools/list) and the doing (tools/call) already, so a
// program needs nothing made for Cairvio. A tool never says here that it removes or sends: Cairvio asks for a tool of a program anyway.

/** A tool as MCP lists it. */
export interface Tool { name: string; title?: string; description?: string; inputSchema?: unknown; annotations?: Record<string, unknown> }
/** What a call gives back, as MCP writes it. */
export interface Answer { content?: unknown; isError?: boolean }
/** What one program offers, as it goes to the window. `why`: it couldn't be asked. */
export interface ProgramSaid { owner: string; title: string; about: string; offers: Offer[]; why?: string }
export type Call = (name: string, fields: Record<string, unknown>) => Promise<Answer>;

const textOf = (a: Answer): string => line((Array.isArray(a.content) ? a.content : []).flatMap((c: unknown) => { const t = (c as { type?: unknown; text?: unknown } | null); return t?.type === 'text' && typeof t.text === 'string' ? [t.text] : []; }).join(' '), 160);
/** What the tool of a program is as an offer. Only what it says of itself in MCP's own fields: nothing about kinds, time or cost is made up. */
export function toolOffer(t: Tool): Offer {
  const a = t.annotations ?? {}, hints = Object.fromEntries(['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'].flatMap((k) => (typeof a[k] === 'boolean' ? [[k, a[k]]] : [])));
  return { name: t.name, description: line(t.description, 240) || line(t.title ?? (typeof a.title === 'string' ? a.title : ''), 240), inputSchema: t.inputSchema as Offer['inputSchema'], ...(Object.keys(hints).length ? { annotations: hints } : {}) };
}
/**
 * A program as somebody who offers. `title`: its name as people say it. What comes back after a call are the program's own words,
 * so they are said as such, between quotes: Cairvio can't look inside the program to see whether it happened.
 */
export function toolOffers(owner: string, title: string, about: string, tools: Tool[], call: Call): Offers {
  return {
    owner, about, list: () => tools.map(toolOffer),
    async run(name, fields) {
      const a = await call(name, fields), text = textOf(a);
      if (a.isError) throw Error(`${title} says that didn’t work${text ? `: “${text}”` : ''}.`);
      return { say: text ? `${title} says: “${text}”` : `${title} did “${name}” and gave no error` };
    },
  };
}
