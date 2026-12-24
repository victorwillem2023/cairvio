
// Tries a window outside Cairvio: node check.mjs FOLDER [PROJECT]. This is what the agent runs that makes one.
const { readdirSync } = await import('node:fs');
const folder = resolve(process.argv[2] ?? '.'), project = resolve(process.argv[3] ?? '.');
const say = (/** @type {string} */ t) => console.log(t), quit = (/** @type {string} */ t) => { console.error(t); process.exit(1); };
if (!existsSync(join(folder, 'window.json')) || !readdirSync(folder).some((f) => /^look\.[jt]sx?$/.test(f))) quit('A window needs window.json and look.ts in its folder.');
const { code, files } = await makePane({ look: folder, root: project }).catch((e) => quit(`It can't be put together. ${whyNot(e)}`));
if (!files.length) quit('It runs no code of this project. Import the part with part/ in front.');
say(`Runs ${files.length} files of the project: ${files.slice(0, 8).join(', ')}${files.length > 8 ? ' and more' : ''}`);
(0, eval)(code);
const look = /** @type {any} */ (globalThis).cairvioLook;
for (const k of ['x', 'y', 'width', 'height']) if (!Number.isFinite(look.view?.[k])) quit(`view.${k} is not a number.`);
if (!look.examples?.length) quit('It has no examples.');
const ids = (look.controls ?? []).map((/** @type {any} */ c) => c.id);
const part = look.open ? await look.open() : undefined;
let wrong = 0;
for (const e of look.examples) {
  const miss = ids.filter((/** @type {string} */ i) => !(i in e.state)), from = performance.now();
  if (miss.length) { wrong++; say(`x ${e.name}: its state misses ${miss.join(', ')}`); continue; }
  try {
    const a = await look.run(part, e.state), b = await look.run(part, e.state), ms = Math.round((performance.now() - from) / 2);
    if (typeof a?.why === 'string') say(`- ${e.name}: gives nothing: ${a.why}`);
    else if (!Array.isArray(a?.shapes)) { wrong++; say(`x ${e.name}: gives no shapes`); }
    else if (JSON.stringify(a) !== JSON.stringify(b)) { wrong++; say(`x ${e.name}: gives something else each time, so no change can be shown. Give it a fixed seed or a fixed time.`); }
    else say(`- ${e.name}: ${a.shapes.length} shapes, ${JSON.stringify(a.facts ?? {})}, ${ms} ms`);
  } catch (x) { wrong++; say(`x ${e.name}: stopped with ${x instanceof Error ? x.message : x}`); }
}
const tries = typeof look.tries === 'function' ? look.tries(part) : look.tries ?? [];
if (tries.length) {
  const from = performance.now();
  let nothing = 0;
  for (const t of tries) { const a = await look.run(part, { ...look.examples[0].state, ...t }); if (!a?.shapes) nothing++; }
  say(`${tries.length} cases in ${Math.round(performance.now() - from)} ms, ${nothing} of them give nothing`);
}
if (wrong) quit(`${wrong} of the examples don't work yet.`);
say('It works.');
process.exit(0);
