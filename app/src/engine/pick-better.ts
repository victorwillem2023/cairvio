import type { Drawing, Start } from '../shared/types';
import { drawWords } from './draw-words';

interface Draw { get(id: string): Drawing; halt(id: string): Promise<void>; better?(id: string, version: string, words: string): Promise<string | null>; rest?(id: string): Promise<boolean> }

/** What they picked is a rough draft: it is made better by itself, and counts as their pick from its first drawing on. */
export async function pickBetter(draw: Draw, version: string, start: () => Start | undefined, set: (picked: NonNullable<Start['picked']>) => void, /** They are saying something about it just now, and that goes first. */ saying: () => boolean = () => false) {
  const at = start()?.drawing;
  if (!at || !draw.better) return;
  const going = draw.get(at), last = going.rounds.at(-1);
  // the third look may still be on its way; making another pick better stops for this one
  if (going.state === 'drawing') {
    if (last?.better && last.from !== version) await draw.halt(at);
    // they pressed stop, so nothing new begins
    else if (!(await draw.rest?.(at))) return;
  }
  const now = start();
  if (!now || saying() || now.taste || now.doing || now.picked?.version !== version || draw.get(at).state === 'drawing') return;
  // what they asked to change in it themselves goes first
  if (draw.get(at).rounds.some((r) => r.from === version && !r.better && now.picked!.asked?.includes(r.id))) return;
  const round = await draw.better(at, version, drawWords(now)), since = start()?.picked;
  if (round && since?.version === version) set({ ...since, asked: [...(since.asked ?? []), round] });
}
