import { ChildProcess, type SpawnOptions } from 'node:child_process';
import { resolve } from 'node:path';

/** Windows starts no program in a folder whose path is longer, also where it lets files be that deep. */
const LONGEST = 257;
export const TOO_LONG = 'The path of this folder is too long for Windows, so nothing can run in it. Move your project to a folder with a shorter path, such as C:\\Projects.';

/**
 * A program that couldn't start tells that once, as an error of the program. On Windows its lines in and out then each give one too ("read
 * ENOTCONN"). Nobody listens there, so it came up as an error box, again and again. Those are left out, for every program that Cairvio starts.
 */
export function calmStarts(windows = process.platform === 'win32'): () => void {
  const own = ChildProcess.prototype as unknown as { spawn(o: SpawnOptions): number }, was = own.spawn;
  own.spawn = function calm(this: ChildProcess, o: SpawnOptions) {
    const code = was.call(this, o);
    if (this.pid === undefined) {
      for (const line of this.stdio ?? []) line?.on('error', () => undefined);
      // Windows says only that the program isn't there, which sends the person the wrong way
      if (windows && o.cwd && resolve(String(o.cwd)).length > LONGEST) this.prependOnceListener('error', (e: NodeJS.ErrnoException) => { e.message = TOO_LONG; e.code = 'ENAMETOOLONG'; });
    }
    return code;
  };
  return () => { own.spawn = was; };
}
