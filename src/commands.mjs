// Single command table for the Cairvio CLI: verbs, aliases, outside-Git permissions and help text.
export const COMMANDS = new Map([
  // Available outside Git
  ['help', { summary: 'Show available commands and usage', outsideGit: true, status: 'ready' }],
  ['version', { summary: 'Print the bundled version', outsideGit: true, status: 'ready' }],
  ['setup', { summary: 'Prepare the local runtime and version cache', usage: 'setup [--version X.Y.Z] [--from PATH]', outsideGit: true, status: 'ready' }],
  ['new', { summary: 'Scaffold a new project from a starter template and init Cairvio', usage: 'new DIR [--lang typescript|python] [--agents ...] [--ci]', outsideGit: true, status: 'ready' }],

  // Active standalone commands
  ['status', { summary: 'Show project and worktree status', usage: 'status', status: 'ready' }],
  ['doctor', { summary: 'Verify project config, pin, levels and hooks', usage: 'doctor', status: 'ready' }],
  ['board', { summary: 'Read board labels or search GitHub issues', usage: 'board --labels | --search TEXT', status: 'ready' }],
  ['gate', { summary: 'Preview affected tests or run the project gate', usage: 'gate --list | [--all] [--fresh] [--ship] [--base REF]', status: 'ready' }],
  ['work', { summary: 'Create a local session worktree from main', usage: 'work TOPIC', status: 'ready', requireWorktreeRoot: true }],
  ['ship', { summary: 'Check a committed session for local fast-forward', usage: 'ship --check', status: 'ready', requireWorktreeRoot: true }],
  ['session', { summary: 'List local worktrees and branches', usage: 'session --list', status: 'ready', requireWorktreeRoot: true }],
  ['stop-points', { summary: 'Read an agent hook event on stdin', usage: 'stop-points MODE', status: 'ready', requireWorktreeRoot: true, hook: true }],
  ['harness', { summary: 'Preview, sync, or verify agent hooks and support matrix', usage: 'harness --print | --check | --sync | --matrix', status: 'ready', requireWorktreeRoot: true }],

  // Project lifecycle and settings
  ['init', { summary: 'Enable Cairvio in an existing Git repository', usage: 'init [--profile P] [--lang L] [--agents ...] [--ci] [--dry-run]', status: 'ready' }],
  ['sync', { summary: 'Regenerate or verify managed integration files (.cairvio/glue.json)', usage: 'sync [--check] [--dry-run] [--ci | --no-ci]', status: 'ready', requireWorktreeRoot: true }],
  ['eject', { summary: 'Remove unchanged managed Cairvio files and report retained edits', usage: 'eject [--dry-run] [--json]', status: 'ready', requireWorktreeRoot: true }],
  ['restore', { summary: 'Restore files from a Cairvio recovery backup', usage: 'restore [--dry-run | --status] [--json]', status: 'ready' }],
  ['update', { summary: 'Switch the project version pin and integrations', usage: 'update --to X.Y.Z [--from PATH] [--dry-run]', status: 'ready' }],
  ['module', { summary: 'List, add, remove or run Cairvio modules', usage: 'module list | add NAME | remove NAME [--scaffold]', status: 'ready' }],
  ['skill', { summary: 'List, show or install thin pointers for skills and guides', usage: 'skill list | show NAME | guides | guide NAME | install', status: 'ready' }],
  ['config', { summary: 'Inspect or edit layered configuration', usage: 'config show | explain | get | set | edit', outsideGit: true, status: 'ready' }],
  ['models', { summary: 'Show configured model routing and profiles', usage: 'models [<skill>|profiles] [stage] [builder=<id>] [--profile <name>] [--json]', status: 'ready' }],
  ['levels', { summary: 'Show active owner check levels and process thresholds', usage: 'levels [--replies | --needs WHAT EFFORT]', status: 'ready' }],
  ['phase', { summary: 'Show the active project phase', usage: 'phase [--json]', status: 'ready' }],
  ['build:loop', { summary: 'Run the opt-in build loop on an approved card (step 5)', status: 'planned', step: 5 }],
  ['verify', { summary: 'Plan verification checks for a change (step 5)', status: 'planned', step: 5 }],
  ['map', { summary: 'Generate or check the project file map', status: 'planned', step: 5 }],
  ['health', { summary: 'Print project health and ratchet summary', status: 'planned', step: 5 }],
  ['anatomy', { summary: 'Show project flows and seams', status: 'planned', step: 5 }],
  ['arch', { summary: 'Check architecture rules', status: 'planned', step: 5 }],
  ['measure', { summary: 'Measure project metrics', status: 'planned', step: 5 }],
  ['move', { summary: 'Move files and update references', status: 'planned', step: 5 }],
  ['protect', { summary: 'Check protected files and boundaries', status: 'planned', step: 5 }],
  ['updates', { summary: 'Check held dependency updates', status: 'planned', step: 5 }],
  ['secops', { summary: 'Run security operations checks', status: 'planned', step: 5 }],
  ['setup-check', { summary: 'Verify project setup', status: 'planned', step: 5 }],
  ['signoff', { summary: 'Record an owner sign-off', status: 'planned', step: 5 }],
  ['access', { summary: 'Check access control rules', status: 'planned', step: 5 }],
  ['changelog', { summary: 'Generate changelog entries', status: 'planned', step: 5 }],
  ['retro', { summary: 'Generate retrospective summary', status: 'planned', step: 5 }],
  ['load', { summary: 'Run load checks', status: 'planned', step: 5 }],
  ['speed', { summary: 'Run speed checks', status: 'planned', step: 5 }],
  ['starts', { summary: 'Check application startup', status: 'planned', step: 5 }],
  ['infra-check', { summary: 'Check infrastructure configuration', status: 'planned', step: 5 }],
  ['infra-plan', { summary: 'Plan or apply infrastructure changes', status: 'planned', step: 5 }],
  ['drill', { summary: 'Run recovery drill checks', status: 'planned', step: 5 }],
  ['launch-check', { summary: 'Run launch readiness checks', status: 'planned', step: 5 }],
  ['costs', { summary: 'Show project cost summary', status: 'planned', step: 5 }],
  ['usage', { summary: 'Show kit usage statistics', status: 'planned', step: 5 }],
  ['cost', { summary: 'Show session cost summary', status: 'planned', step: 5 }],
  ['shipped', { summary: 'Show shipped feature history', status: 'planned', step: 5 }],
  ['coverage', { summary: 'Run test coverage report', status: 'planned', step: 5 }],
  ['library', { summary: 'Inspect shared library usage', status: 'planned', step: 5 }],
  ['licences', { summary: 'Check dependency and data licences', status: 'planned', step: 5 }],
  ['picture', { summary: 'Draw project picture', status: 'planned', step: 5 }],
  ['names', { summary: 'Check naming conventions', status: 'planned', step: 5 }],
  ['schedule', { summary: 'Manage scheduled runs', status: 'planned', step: 5 }],
  ['surfaces', { summary: 'Inspect exposed surfaces', status: 'planned', step: 5 }],
  ['release', { summary: 'Run release checks', status: 'planned', step: 5 }],
]);

export const ALIASES = new Map([
  ['--help', ['help']],
  ['-h', ['help']],
  ['--version', ['version']],
  ['-v', ['version']],
  ['gate:all', ['gate', '--all']],
  ['gate:ship', ['gate', '--ship']],
  ['infra-apply', ['infra-plan', '--apply']],
  ['kit:usage', ['usage']],
  ['sessioncost', ['cost']],
  ['setupcheck', ['setup-check']],
  ['launchcheck', ['launch-check']],
  ['infracheck', ['infra-check']],
  ['infraplan', ['infra-plan']],
]);

/** Expands a command alias into its canonical [verb, ...args] array. */
export function resolveCommand(rawArgs) {
  if (!rawArgs.length) return { verb: 'help', args: [], spec: COMMANDS.get('help') };
  const [first, ...rest] = rawArgs;
  const expanded = ALIASES.get(first);
  const full = expanded ? [...expanded, ...rest] : rawArgs;
  const [verb, ...args] = full;
  return { verb, args, spec: COMMANDS.get(verb) ?? null };
}

export function formatHelp(version) {
  const lines = [
    'Cairvio ' + version,
    'Usage: cairvio [--project DIR] COMMAND',
    '',
    'Already set up? Run cairvio doctor and cairvio config show --scope project.',
    'For a guided tour, ask your agent to run cairvio skill show setup and follow it.',
    '',
    'Available commands:',
  ];
  for (const [name, spec] of COMMANDS) {
    if (spec.status !== 'ready') continue;
    if (name === 'help' || name === 'version') continue;
    const usage = spec.usage ?? name;
    lines.push('  ' + (usage.length > 30 ? usage + '\n    ' : usage.padEnd(32)) + spec.summary);
  }
  lines.push('  --version                       Print the bundled version');
  lines.push('  help                            Show this help');
  lines.push('', 'Aliases: gate:all, gate:ship, -h, --help, -v, --version');
  lines.push('Outside Git: help, --version, setup, new');
  return lines.join('\n');
}
