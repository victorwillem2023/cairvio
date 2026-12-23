// Multi-agent harness (--print, --check, --sync, --matrix).
import { checkComputer } from './computer.mjs';
import { ADAPTERS, SUPPORT_MATRIX } from './integrations/index.mjs';
import { applyPlan, buildPlan, formatPlan } from './engine.mjs';

function resolveAgents(agentArg, project) {
  if (agentArg !== null) {
    const list = agentArg.split(',').map(s => s.trim()).filter(Boolean);
    if (!list.length) throw Error('--agent needs at least one agent name');
    for (const a of list) if (!ADAPTERS.has(a)) throw Error(`Unknown agent "${a}". Supported: ${[...ADAPTERS.keys()].join(', ')}`);
    return list;
  }
  return project?.agents ? project.agents : ['claude'];
}

export function harness(modeOrArgs, context, project = null) {
  const args = Array.isArray(modeOrArgs) ? modeOrArgs : [modeOrArgs];
  let mode = null;
  let agentArg = null;
  let dryRun = false;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['--print', '--check', '--sync', '--matrix'].includes(a)) {
      if (mode) throw Error(`Cannot combine ${mode} and ${a}.`);
      mode = a;
    } else if (a === '--agent') {
      agentArg = args[++i];
      if (!agentArg || agentArg.startsWith('-')) throw Error('--agent needs an agent name');
    } else if (a === '--dry-run') dryRun = true;
    else if (a === '--json') json = true;
    else throw Error('Unsupported harness option: ' + a);
  }
  if (!mode) throw Error('Usage: cairvio harness --print | --check | --sync | --matrix [--agent NAME] [--dry-run]');

  if (mode === '--matrix') {
    if (json) return console.log(JSON.stringify(SUPPORT_MATRIX, null, 2));
    for (const m of SUPPORT_MATRIX) {
      console.log(`${m.agent}: ${m.hookSupport} | discovery: ${m.discoveryPaths.join(', ')} | user-level: ${m.userLevelViable ? 'yes' : 'no'}`);
      console.log(`  command: ${m.commandFormat}`);
      console.log(`  limits:  ${m.limitations}`);
    }
    return;
  }

  const agents = resolveAgents(agentArg, project);

  if (mode === '--print') {
    if (agents.length === 1 && agents[0] === 'claude') {
      const hooks = ADAPTERS.get('claude').expectedHooks(context.runtimeRoot);
      return console.log(JSON.stringify({ hooks }, null, 2));
    }
    const out = {};
    for (const name of agents) {
      const ops = ADAPTERS.get(name).planFiles(context);
      out[name] = Object.fromEntries(ops.map(op => [op.path, op.content]));
    }
    return console.log(JSON.stringify(out, null, 2));
  }

  const onComputer = project?.agentFiles === 'computer';
  if (mode === '--check') {
    if (onComputer) return console.log(checkComputer(agents, context.runtimeRoot));
    for (const name of agents) console.log(ADAPTERS.get(name).check(context));
    return;
  }

  if (mode === '--sync') {
    if (onComputer) throw Error(`This project keeps its stop points on the computer. Run: cairvio computer --agents ${agents.join(',')}`);
    const operations = agents.flatMap(name => ADAPTERS.get(name).planFiles(context));
    const plan = buildPlan({
      command: `harness --sync (${agents.join(',')})`,
      projectRoot: context.worktreeRoot,
      worktreeRoot: context.worktreeRoot,
      home: context.home,
      operations,
    });
    if (dryRun) {
      console.log(formatPlan(plan));
      return;
    }
    const res = applyPlan(plan);
    console.log(`Synced ${agents.join(', ')} harness (${res.changed} file${res.changed === 1 ? '' : 's'} updated).`);
  }
}
