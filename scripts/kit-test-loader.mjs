// Node 26 test-runner hook for running tests/kit/ and tests/modules/ directly in the kit repository:
// 1) Falls back from modules/<name>/payload/workflow/... to payload/workflow/... for shared core libs (until step 9).
// 2) Resolves extensionless relative .ts helper imports (like ./session-repo) under tests/ without tsx.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// the gates that tests run don't take turns with the person's own work
process.env.CAIRVIO_TURN ??= 'none';
const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const selfFlag = `--import=${pathToFileURL(fileURLToPath(import.meta.url)).href}`;
if (!(process.env.NODE_OPTIONS ?? '').includes(selfFlag)) {
  process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, selfFlag].filter(Boolean).join(' ');
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (!context.parentURL?.startsWith('file:')) throw err;
      const parent = fileURLToPath(context.parentURL);
      if (specifier.startsWith('.')) {
        const candidate = resolve(dirname(parent), specifier);
        if (!/\.[cm]?[jt]sx?$/.test(candidate) && existsSync(candidate + '.ts')) {
          return { url: pathToFileURL(candidate + '.ts').href, shortCircuit: true };
        }
        const norm = candidate.replaceAll('\\', '/');
        const m = /\/modules\/[^/]+\/payload\/(workflow\/.+)$/.exec(norm);
        if (m) {
          const core = resolve(kit, 'payload', m[1]);
          if (existsSync(core)) return { url: pathToFileURL(core).href, shortCircuit: true };
        }
      }
      throw err;
    }
  },
});
