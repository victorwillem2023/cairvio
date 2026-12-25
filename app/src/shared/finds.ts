/** What can be taken out of a picture. Never a thing that stands on it, only what one can make something new with. */
export const FIND_KINDS = ['colours', 'light', 'mood', 'movement', 'made', 'idea'] as const;
export type FindKind = (typeof FIND_KINDS)[number];
/** A picture someone brings along. `colours`: measured in it, the largest first. */
export interface Shown { jpg: Uint8Array; colours: string[] }
/** One loose thing that was found in a picture. */
export interface Find {
  id: string;
  kind: FindKind;
  /** A few words, like "Warm windows in the rain". */
  what: string;
  /** What it could do in something of your own. */
  use: string;
  /** Only with the kind "colours": measured in the picture, not guessed. */
  colours?: string[];
  /** Where the picture came from, as the person gave it: a page or the name of a file. */
  from: string;
}
