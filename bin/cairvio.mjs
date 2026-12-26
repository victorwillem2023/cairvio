#!/usr/bin/env node
// Opt-in source prototype. Each invocation runs one local command.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeSync } from 'node:fs';
import { version, runtimeRoot, createContext, readProject } from '../src/project.mjs';
import { formatHelp, resolveCommand } from '../src/commands.mjs';
import { judgedIn, newerMainPin, newerPin, resolveRuntime } from '../src/versions.mjs';

function parseGateFlags(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['--all', '--fresh', '--ship', '--update-baseline', '--ok-loosened', '--unrecorded', '--stops'].includes(a)) { out.push(a); continue; }
    if (a === '--base') {
      const ref = args[++i];
      if (!ref || ref.startsWith('-')) throw Error('--base needs a Git ref');
      out.push('--base', ref);
      continue;
    }
    if (a === '--said') {
      out.push('--said');
      if (args[i + 1] && !args[i + 1].startsWith('-')) out.push(args[++i]);
      continue;
    }
    if (a === '--allow-growth') {
      const reason = args[++i];
      if (!reason || reason.startsWith('-')) throw Error('--allow-growth needs a reason');
      out.push('--allow-growth', reason);
      continue;
    }
    if (a === '--take') {
      const parts = args[++i];
      if (!parts || parts.startsWith('-')) throw Error('--take needs baseline part names');
      out.push('--take', parts);
      continue;
    }
    throw Error('Unsupported gate option: ' + a);
  }
  return out;
}

let hook = false;
async function main(rawArgs) {
  let event; // a hook event already read from stdin
  let seen; // the project it was found in, when that is worked out already
  let start = process.cwd();
  let args = rawArgs;
  if (args[0] === '--project') {
    start = args[1];
    if (!start || start.startsWith('-')) throw Error('--project needs a directory');
    args = args.slice(2);
  }
  let { verb, args: rest, spec } = resolveCommand(args);
  if (!spec) throw Error('Unsupported command "' + verb + '". Run cairvio help.');
  hook = Boolean(spec.hook);
  if (verb === 'version') {
    if (rest.length) throw Error('Usage: cairvio --version');
    return console.log(version);
  }
  if (verb === 'help' || (verb === 'init' && /^(?:--help|-h)$/.test(rest[0] ?? ''))) {
    if (verb === 'help' && rest.length) throw Error('Usage: cairvio help');
    return console.log(formatHelp(version));
  }
  if (verb === 'setup') {
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/setup.mjs')).runSetup(rest, context);
  }
  if (verb === 'computer') {
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/computer.mjs')).runComputerCli(rest, context);
  }
  if (verb === 'stop-points' && rest[0] === '--everywhere') {
    // the computer's own hooks: they run in every folder, so first see whether a project is involved; its pinned version judges
    const { everywhereEvent, agyAnswer } = await import('../src/everywhere.mjs');
    let found;
    try { found = everywhereEvent(start); } catch (e) {
      if (!agyAnswer(rest[1], e)) throw e;
      return;
    }
    if (!found) { agyAnswer(rest[1]); return; }
    ({ start, text: event, context: seen } = found);
    rest = rest.slice(1);
    rawArgs = ['--project', start, 'stop-points', ...rest];
  }
  if (verb === 'parts') {
    // the shelf belongs to the computer, so a project's pinned version has no say in it
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    if (rest[0] === 'studio' || rest[0] === 'share') return (await import('../src/parts-share.mjs')).runShare(rest, { ...context, agent: (await import('../src/config.mjs')).isAgentEnvironment() });
    return (await import('../src/parts.mjs')).runPartsCli(rest, context);
  }
  if (verb === 'studio') {
    // like the shelf: the rules belong to the studio, so a project's pinned version has no say in them
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/studio-cli.mjs')).runStudioCli(rest, context);
  }
  if (verb === 'turn') {
    // the queue belongs to the computer too, and also works in a folder without git
    return (await import('../src/runtime.mjs')).runTurn(rest);
  }
  if (verb === 'code' && rest[0] === '--services') return (await import('../src/places.mjs')).sayServices();
  if (verb === 'code') {
    const context = createContext(start, { allowOutsideGit: false, allowUninitialized: false });
    return (await import('../src/places.mjs')).runCodeCli(rest, context);
  }
  if (verb === 'new') {
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/lifecycle.mjs')).runNewCli(rest, context);
  }
  if (verb === 'init') {
    const context = createContext(start, { allowOutsideGit: false, allowUninitialized: true });
    return (await import('../src/lifecycle.mjs')).runInitCli(rest, context);
  }
  if (verb === 'config') {
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/config-cli.mjs')).runConfigCli(rest, context);
  }
  if (verb === 'restore') {
    const context = createContext(start, { allowOutsideGit: false, allowUninitialized: true });
    return (await import('../src/restore-cli.mjs')).runRestoreCli(rest, context);
  }
  if (verb === 'harness' && rest.includes('--matrix')) {
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/hooks.mjs')).harness(rest, context);
  }
  if (verb === 'skill' && rest[0] === 'install') {
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/skills.mjs')).runSkillCli(rest, context);
  }
  if (verb === 'plugin') {
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    // the window follows the rules of a studio by itself, and never waits for a drive here
    if (!rest.includes('--json') && ['list', 'free', 'add', 'on', undefined].includes(rest[0])) await (await import('../src/studio-rules.mjs')).followRules(context.home);
    return (await import('../src/plugins.mjs')).runPluginCli(rest, context);
  }
  if (verb === 'skill' && rest[0] === 'show' && /^[a-z0-9.-]+:/.test(rest[1] ?? '')) {
    // a skill of a plugin is the person's own, also in a folder that has no Cairvio
    const context = createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    return (await import('../src/skills.mjs')).runSkillCli(rest, context);
  }
  if (spec.outsideGit) {
    createContext(start, { allowOutsideGit: true, allowUninitialized: true });
    throw Error(`Command "${verb}" is not yet available in the ${version} source prototype (planned for step ${spec.step}).`);
  }
  if (!seen) try { seen = createContext(start); } catch (e) {
    // the agent stands outside the project it was opened in: it is judged from there, or refused as it was
    if (verb !== 'stop-points' || rest.length !== 1 || !process.env.CLAUDE_PROJECT_DIR) throw e;
    const { outsideEvent } = await import('../src/everywhere.mjs');
    const found = outsideEvent(rest[0], start, process.env.CLAUDE_PROJECT_DIR, readFileSync(0, 'utf8'));
    if (!found) throw e;
    ({ start, text: event } = found);
    seen = createContext(start);
    rawArgs = ['--project', start, 'stop-points', ...rest];
  }
  let context = seen;
  if (spec.status === 'planned') {
    throw Error(`Command "${verb}" is not yet available in the ${version} source prototype (planned for step ${spec.step}).`);
  }

  // Resolve exact project pin before loading runtime code. Never silently substitute latest.
  // Keep doctor and update usable even when the pinned runtime is not installed locally yet.
  let project;
  try { project = readProject(context.projectRoot, { checkVersion: false }); } catch (e) {
    // a newer Cairvio can know settings that this one doesn't: then its own version reads them, or it says which one is needed
    const pinned = newerPin(context.projectRoot, version);
    if (!pinned) throw e;
    project = { version: pinned };
  }
  if (verb === 'update' && project.levels) {
    return (await import('../src/update.mjs')).runUpdateCli(rest, context, project);
  }
  // a session that moved to a newer Cairvio is judged by that one, also when its finish is asked for from the main folder; this
  // process stays where it was, so the session's folder can go
  const asked = verb === 'session' ? judgedIn(context, rest, project.version) : null, stay = verb !== 'session' ? null : asked ? context.projectRoot : process.env.CAIRVIO_STAYS;
  delete process.env.CAIRVIO_STAYS;
  if (asked) {
    context = createContext(asked);
    const newer = newerPin(asked, version);
    project = newer ? { version: newer } : readProject(asked, { checkVersion: false });
    rawArgs = ['--project', asked, 'session', ...rest];
  }
  let resolved;
  try {
    resolved = resolveRuntime({
      pinnedVersion: project.version,
      bundledVersion: version,
      bundledRoot: runtimeRoot,
      home: context.home,
    });
  } catch (err) {
    if (verb === 'doctor' && !rest.length && project.levels) {
      process.chdir(context.projectRoot);
      return (await import('../src/runtime.mjs')).doctor(context, project);
    }
    // What the person says is noted by this version then, and goes on to the agent with the reason. Held back, all they see is
    // silence. The agent's steps are still refused, by the same error.
    if (verb === 'stop-points' && ['--prompt', '--codex'].includes(rest[0])) {
      event ??= readFileSync(0, 'utf8');
      if (rest[0] === '--prompt' || JSON.parse(event)?.hook_event_name === 'UserPromptSubmit') {
        process.chdir(context.projectRoot);
        const { hookEvent } = await import('../src/hook-event.mjs');
        writeSync(1, `Cairvio refuses your steps in this project for now. ${err.message}\nTell the person this in your answer.\n`);
        return hookEvent(rest[0], context, event);
      }
    }
    throw err;
  }
  if (resolved.root !== runtimeRoot) {
    if (process.env.CAIRVIO_DISPATCHED === resolved.version) {
      throw Error('Recursive runtime dispatch detected for Cairvio ' + resolved.version);
    }
    const r = spawnSync(process.execPath, [resolved.bin, ...rawArgs], {
      cwd: process.cwd(),
      ...(event === undefined ? { stdio: 'inherit' } : { input: event, stdio: ['pipe', 'inherit', 'inherit'] }),
      windowsHide: true,
      env: { ...process.env, CAIRVIO_DISPATCHED: resolved.version, ...(stay ? { CAIRVIO_STAYS: stay } : {}) },
    });
    process.exitCode = r.status ?? (hook ? 2 : 1);
    return;
  }

  // In a linked session worktree, notify if main pins a newer version without switching.
  const mainPin = newerMainPin(context, project.version);
  if (mainPin && !hook) {
    console.error(`Note: main pins Cairvio ${mainPin}, this session pins ${project.version}. Staying on ${project.version}.`);
  }

  process.chdir(stay || context.projectRoot);

  if (verb === 'status' && !rest.length) {
    const preview = await import('../src/preview.mjs');
    preview.run('status', context, project);
    return preview.whereIs(context, project);
  }
  if (verb === 'status') return (await import('../src/runtime.mjs')).runTool('status', context, project, rest);
  if (verb === 'line') return (await import('../src/line.mjs')).runLine({ args: rest, cwd: context.projectRoot, runtimeRoot });
  if (verb === 'doctor' && !rest.length) return (await import('../src/runtime.mjs')).doctor(context, project);
  if (verb === 'levels') return (await import('../src/runtime.mjs')).levels(context, project, rest);
  if (verb === 'phase') return (await import('../src/runtime.mjs')).phase(context, project, rest);
  if (verb === 'models') return (await import('../src/runtime.mjs')).models(context, project, rest);
  if (verb === 'skill') return (await import('../src/skills.mjs')).runSkillCli(rest, context, project);
  if (verb === 'module') return (await import('../src/modules.mjs')).runModuleCli(rest, context, project);
  if (verb === 'gate' && rest.length === 1 && rest[0] === '--list') {
    return (await import('../src/runtime.mjs')).gateList(context, project);
  }

  if (spec.requireWorktreeRoot || verb === 'gate') {
    if (context.projectRoot !== context.worktreeRoot) throw Error('This command requires a project at the Git worktree root.');
  }
  if (verb === 'stop-points' && rest.length === 1) return (await import('../src/hook-event.mjs')).hookEvent(rest[0], context, event);
  if (verb === 'harness') {
    return (await import('../src/hooks.mjs')).harness(rest, context, project);
  }
  if (verb === 'sync') {
    return (await import('../src/glue.mjs')).runSyncCli(rest, context, project);
  }
  if (verb === 'eject') {
    return (await import('../src/lifecycle.mjs')).runEjectCli(rest, context);
  }
  if (verb === 'gate') return (await import('../src/runtime.mjs')).gate(context, project, parseGateFlags(rest));
  if (verb === 'ship' && rest.length === 1 && rest[0] === '--check') {
    return (await import('../src/runtime.mjs')).checkShip(context, project);
  }
  if (verb === 'work' && rest.length === 1 && /^[a-z0-9][a-z0-9-]*$/.test(rest[0])) {
    return (await import('../src/runtime.mjs')).session(context, project, rest[0]);
  }
  if (verb === 'session' && rest.length === 1 && rest[0] === '--list') {
    return (await import('../src/runtime.mjs')).session(context, project, null);
  }
  if (verb === 'session') {
    return (await import('../src/runtime.mjs')).runScript('session', context, project, rest);
  }
  if (spec.tool) {
    return (await import('../src/runtime.mjs')).runTool(spec.tool, context, project, rest);
  }
  if (spec.script) {
    return (await import('../src/runtime.mjs')).runScript(spec.script, context, project, rest);
  }
  throw Error('Unsupported prototype arguments for "' + verb + '". Run cairvio help.');
}

main(process.argv.slice(2)).catch(error => {
  console.error('Cairvio: ' + error.message);
  process.exitCode = hook ? 2 : 1;
});
