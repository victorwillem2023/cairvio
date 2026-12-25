// The app opened both ways at once by "the app starts" check (starts.mjs): the dev server and the built app beside each other, two
// critical walks at a time on each. That is only for speed. What goes wrong that way is done once more the careful way, one thing
// after the other, and only what goes wrong then counts: two copies of an app can be in each other's way (one database, one folder
// they both build in) without anything being broken. Such a project is remembered on this computer and goes one by one from then on.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, totalmem } from 'node:os';

/** Where a project that only passes one by one is remembered, in git's common folder. */
export const FILE = 'workflow-starts.json';
/** How many walks at a time on each server. */
const WALKS = 2;
/** Four browsers and two servers need this much. */
const CORES = 4, MEMORY = 7 * 2 ** 30;
export const roomy = (cores = availableParallelism(), memory = totalmem()) => cores >= CORES && memory >= MEMORY;

/** Runs `work` on each of `list`, at most `most` at a time, and answers in the order of the list. */
export async function atMost(most, list, work) {
  const out = Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(most, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await work(list[i]); } }));
  return out;
}

const alone = (file, key) => { try { return existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).alone === key; } catch { return false; } };

/**
 * Checks every server: `one(server, walks at a time, what it answered before)` answers { bad: [why], ... }. Beside each other when there is room for it, and
 * those that went wrong then once more by themselves. `file` remembers a project that only passes one by one, for as long as its
 * commands (`key`) stay the same. Answers { results, note, before }: `before` is
 * what those that passed the second time said the first time, because something that goes wrong now and then is worth knowing too.
 */
export async function abreast(servers, one, { room = roomy(), file, key }) {
  const inRow = async (list, was = () => undefined) => { const out = []; for (const s of list) out.push(await one(s, 1, was(s))); return out; };
  if (!room || alone(file, key)) return { results: await inRow(servers), note: '', before: [] };
  const first = await atMost(servers.length, servers, (s) => one(s, WALKS));
  const wrong = servers.filter((_, i) => first[i].bad.length);
  if (!wrong.length) return { results: first, note: '', before: [] };
  const again = await inRow(wrong, (s) => first[servers.indexOf(s)]);
  const healed = wrong.filter((_, i) => !again[i].bad.length);
  if (healed.length) try { writeFileSync(file, JSON.stringify({ alone: key })); } catch { /* found out again the next time */ }
  const why = healed.length ? first[servers.indexOf(healed[0])].bad[0].split('\n')[0] : '';
  return {
    results: servers.map((s, i) => (wrong.includes(s) ? again[wrong.indexOf(s)] : first[i])),
    note: healed.length ? `advice: ${healed.map((s) => s.name).join(' and ')} went wrong beside the rest and passed alone, so this check goes one by one from now on (${why})` : '',
    before: healed.map((s) => first[servers.indexOf(s)]),
  };
}

/**
 * Does `run` in browsers where the graphics card draws: without it a map or a 3D game keeps half the processor busy in each. What
 * goes wrong with the card counts only when it goes wrong without it too. Beside other work the second try does that (`before`),
 * by itself it is done here at once.
 */
export async function withCard(openBrowser, most, before, what, run) {
  if (before) return run(openBrowser);
  let used = true; // until a browser says otherwise: one that didn't start may have failed on the card
  const first = await run(async (o) => { const b = await openBrowser({ ...o, card: true }); used = Boolean(b.byCard); return b; }).catch((e) => e.message);
  if (most > 1 || !used || !first.length) return first;
  const again = await run(openBrowser);
  if (!again.length) console.log(`advice: ${what} went wrong with the graphics card and passed without it (${[first].flat()[0].split('\n')[0]})`);
  return again;
}
