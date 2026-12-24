import type { OnElicitation, PermissionResult } from '@anthropic-ai/claude-agent-sdk';

// A tool of a plugin can ask the person something itself, like whether it may start a game. This window shows that as a yes or a no.

/** What a yes looks like for the tool: nothing at all, or its one tick box ticked. Null for a form that a yes doesn't answer. */
export function yesTo(mode: unknown, schema: unknown): Record<string, boolean> | null {
  if (mode === 'url') return null;
  const fields = Object.entries((schema as { properties?: Record<string, { type?: unknown }> } | undefined)?.properties ?? {});
  if (!fields.length) return {};
  const [[name, field]] = fields as [[string, { type?: unknown }]];
  return fields.length === 1 && field?.type === 'boolean' ? { [name]: true } : null;
}

/** What the person reads: all the tool says, and what the tick box means. */
export function asksFor(message: string, schema: unknown): { why: string; asks: string } {
  const [field] = Object.values((schema as { properties?: Record<string, { title?: string; description?: string }> } | undefined)?.properties ?? {});
  return { why: field?.description || field?.title || message.split('\n')[0]!, asks: message };
}

/** Whether a plugin asks something itself. A call of one of its tools has the tool's name behind it too, and then the person has to see everything that goes along. */
export const isAsking = (tool: string) => /^mcp__(?!.*__)/.test(tool);

/** For Claude, which says no by itself when nobody listens. `may` asks the person. */
export const confirming = (may: (tool: string, input: { why: string; asks: string }, signal: AbortSignal) => Promise<PermissionResult>): OnElicitation => async (r, { signal }) => {
  const content = yesTo(r.mode, r.requestedSchema);
  return content && (await may(`mcp__${r.serverName}`, asksFor(r.message, r.requestedSchema), signal)).behavior === 'allow' ? { action: 'accept', content } : { action: 'decline' };
};
