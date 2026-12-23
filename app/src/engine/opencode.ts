import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AcpAgent, Mode, Permits } from './acp';
import type { Program } from './codex';

/** OpenCode as it is on this computer, or null. On Windows npm puts a script in the path, and the program itself stands behind it. */
export function findOpenCode(env: NodeJS.ProcessEnv = process.env, windows = process.platform === 'win32'): Program | null {
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  for (const dir of path.split(windows ? ';' : ':').filter(Boolean)) {
    const own = join(dir, windows ? 'opencode.exe' : 'opencode');
    if (existsSync(own)) return { command: own, args: [] };
    if (!windows || !existsSync(join(dir, 'opencode.cmd'))) continue;
    // version 2 is @opencode/cli, version 1 was opencode-ai
    for (const name of ['@opencode/cli', 'opencode-ai']) {
      const behind = join(dir, 'node_modules', ...name.split('/'), 'bin', 'opencode.exe');
      if (existsSync(behind)) return { command: behind, args: [] };
    }
  }
  return null;
}

/** The version it says it has, such as 2.6.7, or null when it doesn't answer. */
export const openCodeVersion = (program: Program, env: NodeJS.ProcessEnv = process.env) => new Promise<string | null>((done) => {
  execFile(program.command, [...program.args, '--version'], { env, windowsHide: true, timeout: 20_000 }, (e, out) => done(e ? null : /\d+\.\d+\.\d+/.exec(out)?.[0] ?? null));
});
/** Cairvio needs version 2: the older one has no way to add a question to its rules. */
export const openCodeFits = (version: string | null) => Number(version?.split('.')[0] ?? 0) >= 2;

/**
 * Loaded into OpenCode for this session only. It sees each step after OpenCode's own rules, and never one those refuse: what the
 * person forbade stays forbidden. The mode stands in a file, so it can change while the work runs.
 */
const ASKS = `import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const FREE = ['read', 'glob', 'grep', 'list', 'skill', 'question', 'todowrite', 'todoread'];
const mode = () => { try { return readFileSync(join(import.meta.dirname, 'mode'), 'utf8').trim(); } catch { return 'ask'; } };
export default {
  id: 'cairvio-asks',
  setup: async (ctx) => {
    await ctx.permission.hook('evaluate', async (event) => {
      const now = mode();
      if (now === 'auto') return;
      if (now === 'read') { if (!FREE.includes(event.action) || event.effect !== 'allow') event.effect = 'deny'; return; }
      if (!FREE.includes(event.action) && event.action !== 'subagent') event.effect = 'ask';
    });
    writeFileSync(join(import.meta.dirname, 'up'), '');
  },
};
`;

function permits(mode: Mode, own: NodeJS.ProcessEnv, hint?: string): Permits {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-opencode-'));
  const plugin = join(dir, 'asks');
  mkdirSync(plugin);
  writeFileSync(join(plugin, 'server.js'), ASKS);
  const set = (to: Mode) => writeFileSync(join(plugin, 'mode'), to);
  set(mode);
  const note = join(dir, 'cairvio.md');
  if (hint) writeFileSync(note, hint);
  const all = (list: unknown, more: string) => [...(Array.isArray(list) ? list as unknown[] : []), more];
  let before: Record<string, unknown> = {};
  try { before = JSON.parse(own.OPENCODE_CONFIG_CONTENT ?? '{}') as typeof before; } catch { /* it would not have read it either */ }
  return {
    env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ ...before, plugins: all(before.plugins, plugin), ...(hint ? { instructions: all(before.instructions, note) } : {}) }) },
    set,
    ready: async () => {
      for (let n = 0; n < 100; n++) {
        if (existsSync(join(plugin, 'up'))) return true;
        await new Promise((r) => { setTimeout(r, 100); });
      }
      return false;
    },
    close: () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* still in use: the computer clears its own temp folder */ } },
  };
}

/**
 * Whether Cairvio's stop points hold OpenCode in this folder: in the project, or for the whole computer. The plugin of an older Cairvio
 * is loaded by version 2 and never started, so that one doesn't count.
 */
export const stopsOpenCode = (folder: string, env: NodeJS.ProcessEnv = process.env, home = homedir()) => [
  join(folder, '.opencode', 'plugins', 'stop-points.js'), join(env.XDG_CONFIG_HOME || join(home, '.config'), 'opencode', 'plugins', 'cairvio-stop-points.js'),
].some((file) => { try { const text = readFileSync(file, 'utf8'); return text.includes('stop-points') && /^export default /m.test(text); } catch { return false; } });

/** `blocked`: whether a project counts on stop points that aren't there. */
export const openCodeAgent = (find: () => Program, blocked?: AcpAgent['blocked']): AcpAgent => ({ find, args: ['acp'], name: 'OpenCode', permits, ...(blocked ? { blocked } : {}) });
