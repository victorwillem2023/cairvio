#!/usr/bin/env node
// Opt-in source prototype. Each invocation runs one local command.
import { version, discover, readProject } from '../src/project.mjs';

const commands = new Map([
  ['status', 'Show project and worktree status'],
  ['board --labels', 'List board labels without contacting GitHub'],
  ['board --search TEXT', 'Search GitHub issues in the configured repo'],
  ['gate --list', 'Preview affected tests without running the gate'],
  ['gate [--all]', 'Run all checks and the complete project test suite'],
  ['work TOPIC', 'Create a local session worktree from main'],
  ['ship --check', 'Check a committed session for local fast-forward without merging or pushing'],
  ['session --list', 'List local worktrees and branches'],
  ['stop-points MODE', 'Read an agent hook event on stdin'],
  ['harness --print', 'Preview Claude hooks for this checkout'],
  ['harness --check', 'Verify the Claude hooks in .claude/settings.json'],
]);

let hook = false;
async function main(args) {
  let start = process.cwd();
  if (args[0] === '--project') {
    start = args[1];
    if (!start || start.startsWith('-')) throw Error('--project needs a directory');
    args = args.slice(2);
  }
  if (args.length === 1 && args[0] === '--version') return console.log(version);
  if (!args.length || (args.length === 1 && ['help', '--help', '-h'].includes(args[0]))) {
    console.log('Cairvio ' + version + ' (source prototype)\nUsage: cairvio [--project DIR] COMMAND\n');
    for (const [command, description] of commands) console.log('  ' + command.padEnd(18) + description);
    console.log('  --version         Print the bundled version');
    return;
  }
  const [verb, option] = args;
  hook = verb === 'stop-points';
  const context = discover(start);
  const project = readProject(context.projectRoot);
  process.chdir(context.projectRoot);
  if (verb === 'board' && option === '--search' && args.length === 3) {
    return (await import('../src/preview.mjs')).search(project, args[2]);
  }
  const key = args.join(' ');
  if (!['status', 'board --labels', 'gate --list'].includes(key) || args.some(a => /\s/.test(a))) {
    if (context.projectRoot !== context.worktreeRoot) throw Error('This command requires a project at the Git worktree root.');
    if (hook && args.length === 2) return (await import('../src/hooks.mjs')).hookEvent(option, context);
    if (verb === 'harness' && args.length === 2 && ['--check', '--print'].includes(option)) {
      return (await import('../src/hooks.mjs')).harness(option, context);
    }
    if (verb === 'gate' && args.slice(1).every(a => ['--all', '--fresh'].includes(a))) {
      return (await import('../src/runtime.mjs')).gate(context, project, args.slice(1));
    }
    if (verb === 'ship' && option === '--check' && args.length === 2) {
      return (await import('../src/runtime.mjs')).checkShip(context, project);
    }
    if (args.length === 2 && ((verb === 'work' && /^[a-z0-9][a-z0-9-]*$/.test(option)) || (verb === 'session' && option === '--list'))) {
      return (await import('../src/runtime.mjs')).session(context, project, verb === 'work' ? option : null);
    }
    throw Error('Unsupported prototype command. Run cairvio help.');
  }
  const { run } = await import('../src/preview.mjs');
  run(key, context, project);
}

main(process.argv.slice(2)).catch(error => {
  console.error('Cairvio: ' + error.message);
  process.exitCode = hook ? 2 : 1;
});
