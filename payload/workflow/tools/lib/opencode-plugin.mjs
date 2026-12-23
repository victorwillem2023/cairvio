// The OpenCode plugin that holds the stop points, for OpenCode 1 and 2. src/integrations/opencode.mjs has the same text, and
// tests/cairvio-opencode-plugin.test.mjs keeps them the same: they differ only in how they start the stop points.

/** The plugin's text. `head` holds its imports and runStopPoint(directory, flag, payload), which throws when a step is refused. */
export const opencodePlugin = (head) => `${head}/** The chat the person types in. A helper's chat hangs under it, and what an agent tells its helper is never the person's word. */
async function chatOf(id, look) {
  let at = id;
  for (let n = 0; n < 20; n++) {
    const parent = (await look(at))?.parentID;
    if (!parent) return at;
    at = parent;
  }
  throw new Error('Cairvio could not find which chat this helper works for.');
}
/** What the Cairvio window puts under the person's words: where the files are that go along. */
const ADDED = /\\n\\n(?=(?:What|My choices|The) [^\\n]*\\(read [^\\n]*:\\n)/;
/** OpenCode gives a /command as the whole text behind it, and nothing says so. A yes is short, so words in a longer text never count as one; a "wait" does. */
const owned = (text, said = text.split(ADDED)[0]) => (said.length <= 160 && !/cairvio skill|\\.claude\\/skills/.test(text) ? said : /^\\s*(?:wait|stop|hold on|not yet|not done|no|don['’]?t|do not)\\b/i.test(text) ? 'wait' : '/text');
/** A chat can move to another folder (OpenCode 2). Its steps are judged where it stands now. */
const placeOf = async (session, look, directory) => (session && (await look(session))?.location?.directory) || directory;
async function heard(directory, session, look, text) {
  const prompt = owned(text);
  if (session && await chatOf(session, look) !== session) return;
  directory = await placeOf(session, look, directory);
  runStopPoint(directory, '--prompt', { session_id: session ?? 'opencode', cwd: directory, prompt });
}
async function step(directory, session, look, tool, args) {
  // it types into the person's own terminal; its name can have the server's in front
  const types = /(?:^|[^a-z])write_terminal$/.test(tool);
  if (!types && !['bash', 'shell', 'edit', 'write', 'patch', 'apply_patch'].includes(tool)) return;
  const session_id = session ? await chatOf(session, look) : 'opencode';
  directory = await placeOf(session, look, directory);
  if (types) runStopPoint(directory, '--tool', { session_id, cwd: directory, tool_input: { command: String(args?.text ?? Object.values(args ?? {}).join(' ')) } });
  else if (tool === 'bash' || tool === 'shell') {
    const command = args?.command ?? '';
    // where it runs counts too, as if the agent had typed the cd itself
    runStopPoint(directory, '--tool', { session_id, cwd: directory, tool_input: { command: args?.workdir ? \`cd "\${args.workdir}" && \${command}\` : command } });
  } else if (tool === 'apply_patch' || (tool === 'patch' && args?.patchText)) {
    const paths = [...String(args?.patchText).matchAll(/^[ \\t]*\\*\\*\\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map((m) => m[1].trim());
    if (!paths.length) throw new Error('Cairvio could not read which files this patch changes.');
    for (const file_path of paths) runStopPoint(directory, '--edit', { session_id, cwd: directory, tool_input: { file_path } });
  } else {
    runStopPoint(directory, '--edit', { session_id, cwd: directory, tool_input: { file_path: args?.filePath ?? args?.file_path ?? args?.path ?? '' } });
  }
}
// OpenCode 1 calls this and reads the hooks it returns
export const StopPoints = ({ directory, client }) => {
  const look = async (id) => (client ? (await client.session.get({ path: { id }, throwOnError: true })).data : null);
  return {
  'chat.message': async (input, output) => {
    if (output?.message?.role && output.message.role !== 'user') return;
    await heard(directory, input?.sessionID, look, (output?.parts ?? []).filter(p => p?.type === 'text' && !p.synthetic).map(p => p.text).join('\\n'));
  },
  'tool.execute.before': async (input, output) => step(directory, input?.sessionID, look, input?.tool, output?.args),
  };
};
// OpenCode 2 starts only a default export with a setup
export default {
  id: 'cairvio-stop-points',
  server: StopPoints,
  setup: async (ctx) => {
    const { directory } = ctx.location;
    const look = (sessionID) => ctx.session.get({ sessionID });
    await ctx.session.hook('prompt', async (event) => heard(directory, event.sessionID, look, event.prompt?.text ?? ''));
    await ctx.tool.hook('execute.before', async (event) => step(directory, event.sessionID, look, event.tool, event.input));
  },
};
`;
