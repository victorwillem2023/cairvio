// Single command table for the Cairvio CLI: verbs, aliases, outside-Git permissions and help text.
export const COMMANDS = new Map([
  // Available outside Git
  ['help', { summary: 'Show available commands and usage', outsideGit: true, status: 'ready' }],
  ['version', { summary: 'Print the bundled version', outsideGit: true, status: 'ready' }],
  ['setup', { summary: 'Prepare the local runtime and version cache', usage: 'setup [--version X.Y.Z] [--from PATH]', outsideGit: true, status: 'ready' }],
  ['computer', { summary: 'Keep the stop points and skill shortcuts on this computer, for every project', usage: 'computer [--agents claude,codex,opencode,antigravity,pi] [--check | --remove] [--dry-run]', outsideGit: true, status: 'ready' }],
  ['new', { summary: 'Scaffold a new project from a starter template and init Cairvio', usage: 'new DIR [--lang typescript|python|godot | --with PLUGIN] [--agents ...] [--ci] | new --starts [--json]', outsideGit: true, status: 'ready' }],
  ['code', { summary: 'Where the code goes and where the cards live: this computer, GitHub, GitLab or another address', usage: 'code [--json] | code --to ADDRESS [--cards cairvio|github] [--commit] | code --here [--commit] | code --work main|pull-request [--approval yes|no] [--commit] | code --services', outsideGit: true, status: 'ready' }],
  ['parts', { summary: 'Parts kept on this computer, to use again in any app', usage: 'parts [--json] | parts take NAME [--to FOLDER] | parts news | parts studio [FOLDER | --off] | parts share NAME', outsideGit: true, status: 'ready' }],

  ['studio', { summary: 'The rules of your studio for everyone in it: nothing on claude.ai, only chosen plugins', usage: 'studio [--json] | studio offline on|off | studio plugins chosen|all | studio allow NAME | studio refuse NAME', outsideGit: true, status: 'ready' }],
  ['turn', { summary: 'Take a turn on this computer, so heavy work and test windows of all projects wait for each other', usage: 'turn [--json] | turn --for "WHAT" [--screen | --all] [--quiet] [--wait MINUTES] -- COMMAND', outsideGit: true, status: 'ready' }],

  // Active standalone commands
  ['status', { summary: 'Where the project and this work stand now: plan, files, checks, decisions', usage: 'status [--commands]', status: 'ready' }],
  ['doctor', { summary: 'Verify project config, pin, levels and hooks', usage: 'doctor', status: 'ready' }],
  ['board', { summary: 'Manage the cards: the own board or GitHub (--next, --search, --triage, ...)', usage: 'board --next [N] | --labels | --search TEXT | ...', status: 'ready', tool: 'board' }],
  ['gate', { summary: 'Preview affected tests or run the project gate', usage: 'gate --list | [--all] [--fresh] [--ship] [--base REF] [--update-baseline] [--allow-growth REASON] [--take PARTS] [--unrecorded] [--stops] [--said [CHECK]] [--ok-loosened]', status: 'ready' }],
  ['work', { summary: 'Create a local session worktree from main', usage: 'work TOPIC', status: 'ready', requireWorktreeRoot: true }],
  ['ship', { summary: 'Check a committed session for local fast-forward', usage: 'ship --check', status: 'ready', requireWorktreeRoot: true }],
  ['session', { summary: 'Manage session worktrees (--list, --resume, --serve, --finish, ...)', usage: 'session --list | --resume | --serve | --finish | ...', status: 'ready', requireWorktreeRoot: true }],
  ['stop-points', { summary: 'Read an agent hook event on stdin', usage: 'stop-points MODE', status: 'ready', requireWorktreeRoot: true, hook: true }],
  ['harness', { summary: 'Preview, sync, or verify agent hooks and support matrix', usage: 'harness --print | --check | --sync | --matrix', status: 'ready', requireWorktreeRoot: true }],

  // Project lifecycle and settings
  ['init', { summary: 'Enable Cairvio in an existing Git repository', usage: 'init [--found | --yes] [--cards cairvio|github] [--agents ...] [--checks here|github] [--profile P] [--lang L | --made-with NAME --code .abc] [--dry-run]', status: 'ready' }],
  ['sync', { summary: 'Regenerate or verify managed integration files (.cairvio/glue.json)', usage: 'sync [--check] [--dry-run] [--ci | --no-ci]', status: 'ready', requireWorktreeRoot: true }],
  ['eject', { summary: 'Remove unchanged managed Cairvio files and report retained edits', usage: 'eject [--dry-run] [--json]', status: 'ready', requireWorktreeRoot: true }],
  ['restore', { summary: 'Restore files from a Cairvio recovery backup', usage: 'restore [--dry-run | --status] [--json]', status: 'ready' }],
  ['update', { summary: 'Switch the project version pin and integrations', usage: 'update --to X.Y.Z [--from PATH] [--dry-run]', status: 'ready' }],
  ['module', { summary: 'List, add, remove or run Cairvio modules', usage: 'module list | add NAME | remove NAME [--scaffold]', status: 'ready' }],
  ['skill', { summary: 'List, show or install thin pointers for skills and guides', usage: 'skill list | show NAME | guides | guide NAME | template NAME | install', status: 'ready' }],
  ['plugin', { summary: 'Your own skills and tools: make, add, look inside, switch on or off', usage: 'plugin list | look NAME | new NAME | check FOLDER | add FOLDER | on NAME [--everywhere] | off NAME | remove NAME', outsideGit: true, status: 'ready' }],
  ['config', { summary: 'Inspect or edit layered configuration', usage: 'config show | explain | get | set | edit', outsideGit: true, status: 'ready' }],
  ['models', { summary: 'Show configured model routing and profiles', usage: 'models [<skill>|profiles] [stage] [builder=<id>] [--profile <name>] [--json]', status: 'ready' }],
  ['levels', { summary: 'Show active owner check levels and process thresholds', usage: 'levels [--replies | --needs WHAT EFFORT]', status: 'ready' }],
  ['phase', { summary: 'Show the active project phase or check phase transitions', usage: 'phase [--next | --json]', status: 'ready' }],

  // Workflow, review, quality, ops and reporting tools
  ['build:loop', { summary: 'Run the opt-in build loop on an approved card', status: 'ready', tool: 'build-loop' }],
  ['verify', { summary: 'Plan verification checks for a change', status: 'ready', tool: 'verify' }],
  ['review', { summary: 'Run independent pre-handover review', status: 'ready', tool: 'review' }],
  ['stage', { summary: 'Show or enter project lifecycle stages', status: 'ready', tool: 'stage' }],
  ['pilot', { summary: 'Show quality trends and pilot review summary', status: 'ready', tool: 'pilot' }],
  ['map', { summary: 'Generate or check the project file map', status: 'ready', tool: 'map' }],
  ['health', { summary: 'Print project health and ratchet summary', status: 'ready', tool: 'health' }],
  ['anatomy', { summary: 'Show project flows and seams', status: 'ready', tool: 'anatomy' }],
  ['arch', { summary: 'Check architecture rules and proposals', status: 'ready', tool: 'arch' }],
  ['measure', { summary: 'Measure project metrics', status: 'ready', tool: 'measure' }],
  ['move', { summary: 'Move files and update references', status: 'ready', tool: 'move' }],
  ['held', { summary: 'Who has which scene, model, picture or sound, and take one so nobody else starts on it', usage: 'held [--take FILE... | --give-back FILE... | --share] [--json]', status: 'ready', tool: 'held' }],
  ['decided', { summary: 'What was decided about this project, and share it with the team', usage: 'decided [--write [--all] | --share] [--json]', status: 'ready', tool: 'decided' }],
  ['line', { summary: 'A release line beside the main line, and the repairs that one of them still misses', usage: 'line [--json] | line --new VERSION [--from COMMIT] | line --open VERSION | line --bring COMMIT...', status: 'ready' }],
  ['protect', { summary: 'Check protected files and boundaries', status: 'ready', tool: 'protect' }],
  ['updates', { summary: 'Check held dependency updates', status: 'ready', tool: 'updates' }],
  ['secops', { summary: 'Run security operations checks', status: 'ready', tool: 'secops' }],
  ['setup-check', { summary: 'Verify project setup', status: 'ready', tool: 'setupcheck' }],
  ['signoff', { summary: 'Record an owner sign-off', status: 'ready', tool: 'signoff' }],
  ['access', { summary: 'Check access control rules', status: 'ready', tool: 'access' }],
  ['changelog', { summary: 'Generate changelog entries', status: 'ready', tool: 'changelog' }],
  ['retro', { summary: 'Generate retrospective summary', status: 'ready', tool: 'retro' }],
  ['load', { summary: 'Run load checks', status: 'ready', tool: 'load' }],
  ['speed', { summary: 'Run speed checks', status: 'ready', tool: 'speed' }],
  ['starts', { summary: 'Check application startup', status: 'ready', tool: 'starts' }],
  ['infra-check', { summary: 'Check infrastructure configuration', status: 'ready', tool: 'infracheck' }],
  ['infra-plan', { summary: 'Plan or apply infrastructure changes', status: 'ready', tool: 'infraplan' }],
  ['drill', { summary: 'Run recovery drill checks', status: 'ready', tool: 'drill' }],
  ['launch-check', { summary: 'Run launch readiness checks', status: 'ready', tool: 'launchcheck' }],
  ['costs', { summary: 'Show project cost summary', status: 'ready', tool: 'costs' }],
  ['usage', { summary: 'Show Cairvio usage statistics', status: 'ready', tool: 'usage' }],
  ['cost', { summary: 'Show session cost summary', status: 'ready', tool: 'sessioncost' }],
  ['shipped', { summary: 'Show shipped feature history', status: 'ready', tool: 'shipped' }],
  ['history', { summary: 'Show local plan history, decision graph, or backup/restore', usage: 'history --card N | --session ID | --graph | --export FILE | --restore FILE', status: 'ready', tool: 'history' }],
  ['coverage', { summary: 'Run test coverage report', status: 'ready', tool: 'coverage' }],
  ['library', { summary: 'Inspect shared library usage', status: 'ready', tool: 'library' }],
  ['licences', { summary: 'Check dependency and data licences', status: 'ready', tool: 'licences' }],
  ['assets', { summary: 'Name the models, pictures and sounds that are far too big', status: 'ready', tool: 'assets' }],
  ['picture', { summary: 'Draw project picture', status: 'ready', tool: 'picture' }],
  ['names', { summary: 'Check naming conventions', status: 'ready', tool: 'names' }],
  ['drift', { summary: 'Check style drift against docs/STYLE.md', status: 'ready', tool: 'drift' }],
  ['leaks', { summary: 'Check for leaked secrets in tracked files', status: 'ready', tool: 'leaks' }],
  ['perfbudget', { summary: 'Check page weight and performance budgets', status: 'ready', tool: 'perfbudget' }],
  ['unused', { summary: 'Check unused code and exports', status: 'ready', tool: 'unused' }],
  ['surfaces', { summary: 'Inspect exposed surfaces', status: 'ready', tool: 'surfaces' }],
  ['ahead', { summary: 'Run the final check in the background while the person tries the work', usage: 'ahead [--with PID]', status: 'ready', tool: 'ahead' }],
  ['release', { summary: 'Run release checks', status: 'ready', tool: 'release' }],
  ['schedule', { summary: 'Manage scheduled runs', status: 'ready', script: 'schedule' }],
  ['logs', { summary: 'Inspect local server logs', status: 'ready', script: 'logs' }],
  ['notes', { summary: 'Read or manage session notes', status: 'ready', script: 'notes' }],
  ['packages', { summary: 'Check package sync across worktrees', status: 'ready', script: 'packages' }],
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
  // Tolerate npm-style `cairvio <cmd> -- ...` so commands copied from `npm run <cmd> -- ...` still work.
  // behind it stands a command of its own for `turn`
  const cleanRest = first !== 'turn' && rest[0] === '--' && rest.length > 1 ? rest.slice(1) : rest;
  const expanded = ALIASES.get(first);
  const full = expanded ? [...expanded, ...cleanRest] : [first, ...cleanRest];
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
  lines.push('Outside Git: help, --version, setup, new, parts, studio');
  return lines.join('\n');
}
