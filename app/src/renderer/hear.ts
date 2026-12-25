import { useSyncExternalStore } from 'react';

/** What you hear in the window. One sound at a time that the person asked for, and below it, while reading a story, one that goes on. */
interface Going { stop: (fade: number) => void }
let ctx: AudioContext | null = null, one: Going | null = null, below: Going | null = null, now = '', turn = 0, low = 0;
const listeners = new Set<() => void>();
const tell = (what: string) => { now = what; for (const l of listeners) l(); };
/** Which sound plays now. */
export const useNow = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => now);

async function begin(bytes: Uint8Array, loop: boolean, rise: number, over: () => void): Promise<Going> {
  ctx ??= new AudioContext();
  if (ctx.state !== 'running') await ctx.resume();
  // it takes the bytes away from whoever gave them, so it gets a copy
  const buffer = await ctx.decodeAudioData(bytes.slice().buffer).catch(() => { throw Error('This sound can’t be played here.'); });
  const node = new AudioBufferSourceNode(ctx, { buffer, loop }), gain = new GainNode(ctx, { gain: rise ? 0 : 1 }), at = ctx.currentTime;
  if (rise) gain.gain.linearRampToValueAtTime(1, at + rise);
  node.connect(gain).connect(ctx.destination);
  node.onended = over;
  node.start();
  return { stop: (fade) => { const t = ctx!.currentTime; const loud = gain.gain.value; gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(loud, t); gain.gain.linearRampToValueAtTime(0, t + fade); node.stop(t + fade); } };
}
/** Plays a sound that the person pressed. `id` says which one it is; the one before it stops. */
export async function hear(id: string, get: () => Promise<Uint8Array>, loop = false): Promise<void> {
  hush();
  const mine = ++turn;
  tell(id);
  try {
    const bytes = await get();
    if (mine !== turn) return;
    const going = await begin(bytes, loop, 0, () => { if (mine === turn) { one = null; tell(''); } });
    if (mine === turn) one = going; else going.stop(.05);
  } catch (e) { if (mine === turn) tell(''); throw e; }
}
export function hush() { turn++; one?.stop(.05); one = null; if (now) tell(''); }
/** What goes on below a story; nothing makes it silent. */
export async function goOn(get: (() => Promise<Uint8Array>) | null): Promise<void> {
  const mine = ++low;
  below?.stop(1); below = null;
  if (!get) return;
  const bytes = await get();
  if (mine !== low) return;
  const going = await begin(bytes, true, 1, () => undefined);
  if (mine === low) below = going; else going.stop(.05);
}
