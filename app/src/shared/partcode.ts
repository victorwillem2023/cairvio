// What the code itself says about a part. A script reads it each time, so nothing here can be out of date, and nobody writes it down.

/** One file of a part. `folder`: the repo it is in, as it stands on this computer. */
export interface CodeFile { folder: string; path: string }
export interface PartCode {
  files: CodeFile[];
  /** `page`: somebody said which files these are. `name`: a file or folder has the name of the part. */
  how: 'page' | 'name';
  /** Said on the page, and not in the project. */
  gone: string[];
  /** The parts whose code this code uses. */
  uses: string[];
  /** What the files hold now, behind which files were asked for. It says nothing by itself, only next to an earlier one. */
  print: string;
}

/** The same files were asked for, and they hold something else. When other files were asked for, nobody can tell, so that is no yes. */
export const isMoved = (seen: string | undefined, now: PartCode | undefined): boolean => {
  if (!seen || !now?.files.length || seen === now.print) return false;
  return seen.split('-')[0] === now.print.split('-')[0];
};
