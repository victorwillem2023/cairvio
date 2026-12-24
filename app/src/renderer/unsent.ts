import { useState } from 'react';

// Answers that were picked or typed and not sent yet. They stay when the person looks at another session, when the agent goes on by
// itself and the same question comes back, and when the program closes.
const PLACE = 'unsent answers', MOST = 40;
const all = new Map<string, unknown>((() => { try { return Object.entries(JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Record<string, unknown>); } catch { return []; } })());
function put(name: string, value: unknown) {
  all.delete(name);
  if (value !== undefined) all.set(name, value);
  for (const old of [...all.keys()].slice(0, -MOST)) all.delete(old);
  try { localStorage.setItem(PLACE, JSON.stringify(Object.fromEntries(all))); } catch { /* full: then they stay until the program closes */ }
}

/** `name` belongs to one question for as long as the part of the screen stands there. `clear` once it was sent. */
export function useUnsent<T>(name: string, first: () => T): [T, (value: T) => void, () => void] {
  const [now, setNow] = useState<T>(() => (all.has(name) ? all.get(name) as T : first()));
  return [now, (value) => { put(name, value); setNow(value); }, () => put(name, undefined)];
}
