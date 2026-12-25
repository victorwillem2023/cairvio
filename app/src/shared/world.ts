// Where things stand in a game: its levels, how they lie, and what stands in them. A script reads it from the level files each time.

export type Point = [x: number, y: number];
/** One level, where it lies beside the others. */
export interface Place { id: number; name: string; file: string; /** Which one, in a file that holds several. */ part?: string; x: number; y: number; w: number; h: number; /** Its own tiles can be drawn. */ ground?: true }
/** A thing where a level file names it. */
export interface Stand {
  thing: number; place: number; x: number; y: number;
  /** The file names it for the whole level, and not for a spot. */
  loose?: true;
  /** It doesn't stand there itself: this one brings it, such as a shop with its wares. */
  by?: number;
  /** How strong it is there, when the file says so. */
  level?: number;
  /** So many of it there are in this place, when not all of them are drawn. */
  many?: number;
}
/** Two places that lead to each other. */
export interface Way { from: number; to: number; a: Point; b: Point }
/** Places that hang together: one story, or one part of the world. */
export interface Area { name: string; places: number[] }
export interface World {
  places: Place[]; /** The one where most stands comes first. */ areas: Area[]; stands: Stand[]; ways: Way[];
  /** The road the game itself draws for somebody to walk, when it has one. */
  lanes: Point[][];
  /** Whether the game's own files say how the levels lie. Otherwise they lie by their doors. */
  laid: 'files' | 'doors';
  /** Things that nearly every level names in a text. They have no place of their own. */
  common: number[];
}
export const NOWHERE: World = { places: [], areas: [], stands: [], ways: [], lanes: [], laid: 'files', common: [] };

/** The ground of one level, as pieces of the game's own pictures. Six numbers for each piece: which sheet, where on it, where on the ground, and how it is turned (1 over its corner, 2 upside down, 4 mirrored). */
export interface Ground { w: number; h: number; sheets: { file: string; tw: number; th: number }[]; cells: number[] }
export const CELL = 6;
