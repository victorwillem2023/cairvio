// The external launcher (src/runtime.mjs) binds one project before importing a command; a 5.x install never binds.
// In its own file, so an update that keeps a project's own edited config.mjs still gives the updated tools every name they import.
export let standalone;
export function bindProject(context) {
  if (standalone) throw Error('A project is already bound to this command.');
  standalone = context;
}

/** Names a workflow command for the active mode: `cairvio <command>` in standalone, `npm run <verb> [-- <args>]` in 5.x. */
export function cmd(command) {
  if (standalone) return `cairvio ${command}`;
  const m = /^(\S+)\s+(.+)$/.exec(command);
  return m ? `npm run ${m[1]} -- ${m[2]}` : `npm run ${command}`;
}

// how a Cairvio project names the kit's commands and files; the launcher sets it (also for a module's script, which runs unbound)
let say = (text) => text;
export function sayWith(render) { say = render; }

/**
 * A message that names the kit's commands and files, for the active mode: write it as in 5.x (`npm run gate -- --all`,
 * `workflow/levels.json`) and a Cairvio project reads its own names (`cairvio gate --all`, `.cairvio/levels.json`). Only the
 * message's own words change, never the values put into it.
 */
export function inMode(strings, ...values) {
  return strings.reduce((out, text, i) => out + (i ? String(values[i - 1]) : '') + say(text), '');
}
