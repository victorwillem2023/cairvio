/**
 * What the person clicked in their app reaches the agent as files it reads, never inside the message: a page could hold words like
 * "done", and only the person's own words may count as theirs. The message itself says only where the files are.
 */
/** The folder those files are in, with a folder in it for each session: an agent may read only what was pointed at in its own. */
export const POINTED_FOLDER = 'cairvio-pointed';
export const isPointed = (path: string) => path.split(/[\\/]/).slice(-3, -1).includes(POINTED_FOLDER);

const LINE = '\n\nWhat I pointed at in the running app (read these files first):\n';
const CHOICES = '\n\nMy choices are in this file (read it first):\n';
/** The file with what the person chose where the code and their request differ. */
export const CHOICES_FILE = /^choices-\d+\.json$/;

const MEASURED = '\n\nWhat Cairvio measured is in this file (read it first):\n';
/** The numbers behind a review the person started. */
export const MEASURED_FILE = /^measured-\d+\.json$/;

const DRAWN = '\n\nThe drawing I picked is in these files (read them first):\n';
/** The drawing the person picked in the studio, and pictures of it. */
export const DRAWN_FILE = /^drawing-\d+/;

export const withPointed = (text: string, files: string[]) => (files.length ? `${text}${LINE}${files.map((f) => `- ${f}`).join('\n')}` : text);
export const withChoices = (text: string, file: string) => `${text}${CHOICES}- ${file}`;

export const withDrawing = (text: string, files: string[]) => `${text}${DRAWN}${files.map((f) => `- ${f}`).join('\n')}`;
export const withMeasured = (text: string, file: string) => `${text}${MEASURED}- ${file}`;

/** The person's own words, out of a saved message. */
export const withoutPointed = (text: string) => text.split(LINE)[0]!.split(CHOICES)[0]!.split(MEASURED)[0]!.split(DRAWN)[0]!;
