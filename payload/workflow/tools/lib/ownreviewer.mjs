// Who reviews when the person never picked who does what, such as on a new computer: a fresh copy of the agent that works now. It
// didn't write the code, so it reads it with new eyes, and nobody who only wants to save their first app has to choose a model.
import { existsSync } from 'node:fs';
import { AGENTS, detectAgent } from './agents.mjs';

/** The reviewer nobody had to pick, or null when it isn't known which agent works here. `own`: it takes the model that agent takes by itself. */
export function ownReviewer(env = process.env) {
  const agent = detectAgent(env);
  if (!Object.hasOwn(AGENTS, agent ?? '')) return null;
  // Claude comes with Cairvio's window, and then it isn't on the PATH: it says itself where it is
  const at = agent === 'claude' && env.CLAUDE_CODE_EXECPATH;
  return { role: 'own', model: AGENTS[agent].name, agent, own: true, sameAsBuilder: true, reason: 'nobody was picked', ...(at && existsSync(at) ? { bin: at } : {}) };
}
