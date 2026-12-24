import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Trouble } from '../shared/types';

const OFFLINE = /ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|fetch failed|Connection error|Unable to connect|No internet route/i;
/** The internet can be fine then: a certificate or a proxy that isn't right, or a program on this computer that doesn't answer. */
const OTHER = /certificate|self[- ]signed|\bCERT_|\bERR_(?:SSL|TLS|PROXY)|\bEPROTO\b|wrong version number|\bproxy\b.*(?:ECONNREFUSED|\b407\b|auth)|(?:ECONNREFUSED|\b407\b).*\bproxy\b|\blocalhost\b|\b127\.0\.0\.\d|\[?::1\]?:\d/is;
/** An agent's own part said that its model can't be reached, also one on this computer. */
const MODEL = /^Unable to connect: (?!.*(?:certificate|self[- ]signed|CERT_|ERR_(?:SSL|TLS|PROXY)|EPROTO|wrong version number|proxy))/is;
/** What the chat says while the agent's program keeps trying. */
export const AGAIN = 'No connection, trying again';

/** Why it ended, from the words its program left: the connection was gone, or something else. The words stand in the details of both. */
export const endedBy = (why: string): Trouble => ({ kind: MODEL.test(why) || (OFFLINE.test(why) && !OTHER.test(why)) ? 'offline' : 'stopped', ...(why ? { detail: why } : {}) });

/** Its program got no answer at all and tries again. A busy server does answer, a slow one took the question, and a first miss is often over at once. */
export const unreached = (m: SDKMessage) => m.type === 'system' && m.subtype === 'api_retry' && m.error_status === null && !m.no_response && m.attempt > 1;
