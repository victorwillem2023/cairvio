import { DATA, fence, list, readOnce, rows, type OneShot } from './reader';

/** Something is drawn that no script knows. It is one line without lifting the pencil, so it is kept like a line by hand. In a box of 100 by 100. */
export type Draws = (project: string, what: string) => Promise<number[]>;

const POINT = list({ x: { type: 'number' }, y: { type: 'number' } }, ['x', 'y']);
export const drawPrompt = (what: string) => `Draw this as a one-line drawing: a single line that never leaves the paper, as an artist draws a figure in one go. ${DATA}

${fence('drawing', what)}

Give the points of that line in order, in a box of 100 wide and 100 high, with (0, 0) at the top left. Between two points the pencil goes straight, so give a curve many points close together. Use 60 to 220 points. The pencil may go back over a line it drew already to reach another part. Get the outline right first, so somebody sees at once what it is, then add the one or two details that make it this thing. Fill the box. Open no files.`;

/** Only what really is a line comes through. */
export function lineIn(all: Record<string, unknown>[]): number[] {
  const line = all.slice(0, 300).flatMap(({ x, y }) => (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? [Math.max(0, Math.min(100, x)), Math.max(0, Math.min(100, y))] : []));
  if (line.length < 16) throw Error('No drawing came this time. Try it again.');
  return line;
}
export const lineDrawer = (query: OneShot, env?: Record<string, string | undefined>): Draws => async (project, what) => lineIn(rows(await readOnce(query, project, drawPrompt(what), POINT, { model: 'sonnet', maxTurns: 4, ...(env ? { env } : {}) }, 3)));
const BOAT = [4, 66, 96, 66, 82, 90, 20, 90, 4, 66, 48, 66, 48, 8, 84, 56, 48, 56, 48, 14, 18, 56, 48, 56];
/** The made-up agent knows one drawing, and says so, or it would call a boat a lighthouse. */
export const practiceDraws = (): Draws => async (_project, what) => {
  if (!/\b(?:boat|ship)\b/i.test(what)) throw Error('This is practice, where the made-up agent can only draw a boat.');
  return BOAT;
};
