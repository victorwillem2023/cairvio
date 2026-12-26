import { tipOf } from './tips';
import type { Check } from './types';

/** What the gate says of a check that had nothing to do, or couldn't run here. */
const SKIPPED = /^(?:skipped: |only with --all|not installed for |not reached by )/;

/** `unread`: it ran, and can't read the code of this game. `part`: it found nothing wrong, and says itself that it didn't look at everything. */
export type SeenAs = Check['state'] | 'old' | 'unread' | 'part' | 'skipped';
/** What came of a check, as the person should hear it: never "fine" or "off" for something that wasn't looked at. */
export function seenAs(c: Check): SeenAs {
  if (c.state === 'advice') return tipOf(c).old ? 'old' : 'advice';
  if (c.state === 'off') return c.note?.startsWith("Cairvio can't read") ? 'unread' : 'off';
  if (c.state === 'ok' && SKIPPED.test(c.note ?? '')) return 'skipped';
  return c.state === 'ok' && /\bnot checked\b(?! again)/.test(c.note ?? '') ? 'part' : c.state;
}
