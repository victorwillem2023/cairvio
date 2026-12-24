import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Trouble } from '../shared/types';

const OFFLINE = /ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|fetch failed|Connection error|Unable to connect|No internet route/i;
/** What the chat says while the agent's program keeps trying. */
export const AGAIN = 'No connection, trying again';

/** Why it ended, from the words its program left: the connection was gone, or something else that stands in the details. */
export const endedBy = (why: string): Trouble => (OFFLINE.test(why) ? { kind: 'offline' } : { kind: 'stopped', ...(why ? { detail: why } : {}) });

/** Its program got no answer at all and tries again. A busy server does answer, a slow one took the question, and a first miss is often over at once. */
export const unreached = (m: SDKMessage) => m.type === 'system' && m.subtype === 'api_retry' && m.error_status === null && !m.no_response && m.attempt > 1;
