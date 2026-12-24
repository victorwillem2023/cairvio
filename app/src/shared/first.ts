/** What a project without any commit hears where a copy of it is needed. The page knows these words, and puts the button under them. */
export const NO_COMMIT = 'This project has no first commit yet. Cairvio works in a copy of your project, and git can only copy what was committed once.';

/**
 * What a first commit would hold. `left`: files that look private, and stay out of it. `apart`: folders with a git history of their own,
 * which stay out too. `keys`: code that goes in and seems to hold a key.
 */
export interface FirstCommit { files: number; left: string[]; apart: string[]; keys: string[] }
