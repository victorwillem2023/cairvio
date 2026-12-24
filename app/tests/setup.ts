import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Every test run gets one folder of its own for what the tests make, and it goes away afterwards. */
export default function setup() {
  // Windows can give the temp folder by its short name, while git answers with the long one
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-tests-')));
  for (const name of ['TMPDIR', 'TEMP', 'TMP']) process.env[name] = dir;
  // the kit keeps backups and lists in the person's own folder: never in the real one
  process.env.CAIRVIO_HOME = join(dir, 'kit-home');
  // started from a git hook, git would point the made-up projects at the real one
  for (const name of Object.keys(process.env)) if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|COMMON_DIR|PREFIX)$/i.test(name)) delete process.env[name];
  return () => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows can hold on to a file a little longer */ } };
}
