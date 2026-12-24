import type { Wanted } from './types';

const LETTERS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
/** The name of the folder a suggested plugin gets, so it is found back and reads as what they said yes to. */
export function folderNameOf(w: Pick<Wanted, 'id' | 'name'>): string {
  const plain = w.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^\0-\x7f]/g, (c) => LETTERS[c] ?? c);
  // a name in another script has no letters a folder can have
  return /[^\0-\x7f]/.test(plain) ? `plugin-${w.id}` : plain.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
