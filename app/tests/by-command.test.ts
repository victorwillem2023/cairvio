import { expect, it } from 'vitest';
import { editsByCommand, filesByCommand } from '../src/engine/by-command';
import { readCommand } from '../src/engine/steps';
import { applyLine, empty, type Running, type Timeline } from '../src/engine/timeline';

/** What an agent on a real computer did in one go: it changed the code, wrote why with an apostrophe in it, checked, and had it reviewed. */
const ALL = `cd /c/x/kitchen-start-again && sed -i -e 's/^\\.again{font-size:16px;/.again{font-size:17px;/' src/look.css && cat >> .cairvio/specs/start-again.md <<'E'

## Bigger words on the button (the owner's words)
So they are 17 pixels.
E
git diff src/look.css | grep '^+.*again'
out=$(cairvio gate --all 2>&1); code=$?; echo "$out" | grep -vE '^(ok|levels|advice)'; echo "gate $code, ok: $(echo "$out" | grep -c '^ok')"
[ $code = 0 ] && { cairvio review --run | grep -E '^(Review|This holds)'; cairvio session --handover start-again; }`;

const run = (t: Timeline, command: string, out: string, failed = false) => {
  const running: Running = new Map();
  t = applyLine(t, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Bash', input: { command } }] } } as never, running);
  const during = t.at;
  return { during, t: applyLine(t, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: out, is_error: failed }] } } as never, running) };
};

it('sees the checks and the review behind a text with an apostrophe in it', () => {
  expect(readCommand(ALL)).toMatchObject({ stage: 'check', gate: true, review: true, topic: 'start-again' });
  const { t } = run({ ...empty(), stages: ['build'] }, ALL, 'gate passed in 15.0s, 5 changed files\ngate 0, ok: 35\nReview ready. Repairs used: 0/2.\nreview 0');
  expect(t).toMatchObject({ stages: ['build', 'check'], fresh: true, reviewed: true, edits: 1 });
  expect(t.items.map((it) => it.kind)).toEqual(expect.arrayContaining(['checks', 'review']));
});

it('takes no command in a text for a file for one that ran', () => {
  expect(readCommand("cat > notes.md <<'E'\nRun git push, or cairvio gate\nE")).toMatchObject({ stage: null, gate: false });
  // a shell that is fed does run it
  expect(readCommand("bash <<'E'\ncairvio gate\nE").gate).toBe(true);
});

it('counts a change by a command as building, and not one beside the project', () => {
  for (const c of ["sed -i '7s/17px/20px/' src/look.css && git diff", "cd app; perl -pi -e 's/a/b/' a.ts", "sed -E -i.bak 's/a/b/' a.ts"]) expect([c, editsByCommand(c)]).toEqual([c, true]);
  for (const c of ["sed -n 1,12p a.md", "sed -i 's/a/b/' /tmp/look.ts", 'sed "s/a -i b/c/" a', "echo sed", "cat <<'E' > a.md\nsed -i 's/a/b/' x\nE"]) expect([c, editsByCommand(c)]).toEqual([c, false]);
  const did = run({ ...empty(), stages: ['plan'] }, "sed -i 's/a/b/' a.css", '');
  expect([did.during, did.t.edits]).toEqual(['build', 1]);
  expect(run(empty(), "sed -i 's/a/b/' a.css", 'no such file', true).t.edits).toBe(0);
});

it('says that something isn’t saved yet when a command changed it after the commit', () => {
  const kept = { ...empty(), stages: ['build', 'check', 'commit'] as Timeline['stages'], loose: false, reviewed: true };
  expect(run(kept, "sed -i 's/a/b/' a.css", '').t).toMatchObject({ loose: true, since: true, reviewed: false });
  expect(run(kept, "sed -n 1,5p a.css", '').t.loose).toBe(false);
  expect(run(kept, "sed -i 's/a/b/' a.css", 'no such file', true).t.loose).toBe(false);
});

it('knows which files a command changes, and leaves out what is no part of the work', () => {
  expect(filesByCommand("cd app && sed -i -e 's/a b/c/' 'src/my look.css' b.ts | cat")).toEqual(['src/my look.css', 'b.ts']);
  expect(filesByCommand("sed -E -i.bak 's/a/b/' a.ts; perl -pi -e 's/a/b/' c.ts")).toEqual(['a.ts', 'c.ts']);
  const kept = { ...empty(), stages: ['build', 'check', 'commit'] as Timeline['stages'], loose: false, reviewed: true, home: '/p/shop' };
  for (const f of ['~/.claude/plans/x.md', 'node_modules/x/a.js']) expect(run(kept, `sed -i 's/a/b/' ${f}`, '').t).toMatchObject({ loose: false, reviewed: true });
  expect(run(kept, "grep -rl a src | xargs sed -i 's/a/b/'", '').t.loose).toBe(true);
  // a page of text isn't saved either, and changes nothing in how the app works
  const text = run(kept, "sed -i 's/a/b/' README.md", '').t;
  expect([text.loose, text.since]).toEqual([true, undefined]);
});
