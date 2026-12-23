// Lightweight Node 26 resolve hook for `cairvio module run`:
// When a runtime script under `modules/<name>/payload/` imports a shared core helper
// that lives in `<runtimeRoot>/payload/` (e.g. `../tools/lib/nowindow.mjs`), fall back
// to `<runtimeRoot>/payload/...` without copying any runtime files into the user's repo.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sayWith } from '../payload/workflow/tools/lib/standalone.mjs';
import { renderSkillText } from './skills.mjs';

const MOD_PAYLOAD_RE = /([/\\])modules[/\\][^/\\]+[/\\]payload([/\\])/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (context.parentURL?.startsWith('file://') && (specifier.startsWith('./') || specifier.startsWith('../'))) {
        const candidateUrl = new URL(specifier, context.parentURL);
        if (candidateUrl.protocol === 'file:') {
          const candidatePath = fileURLToPath(candidateUrl);
          if (!existsSync(candidatePath) && MOD_PAYLOAD_RE.test(candidatePath)) {
            const fallbackPath = candidatePath.replace(MOD_PAYLOAD_RE, '$1payload$2');
            if (existsSync(fallbackPath)) {
              return { url: pathToFileURL(fallbackPath).href, shortCircuit: true };
            }
          }
        }
      }
      throw err;
    }
  },
});

// a module's script names Cairvio's own commands in what it says
sayWith(renderSkillText);
