// The rule rows of docs/ARCHITECTURE.md stay short (workflow/tools/lib/rulerows.mjs): a long cell is a ratchet: a row from before may shrink, a new or grown one fails.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { longRuleCells, longRuleRows, newLongRuleRows } from '../../payload/workflow/tools/lib/rulerows.mjs';

const many = Array.from({ length: 14 }, (_, i) => `\`src/web/ui/Screen${i}.tsx\``).join(', ');
const doc = `# Architecture

## Rules and where each lives
| Rule | Its home | Its check | Who keeps to it | Copies today |
|---|---|---|---|---|
| A screen reads a store only through \`useStore\` | \`src/web/react/use-store.ts\` | \`tests/store.test.ts\` | ${many} | none |
| A date is stored as a day | \`src/core/day.ts\` | the gate's \`dates\` check | \`src/**\` | none |

## Where state lives
| Thing | Where | Who writes |
|---|---|---|
| plans | ${many} | the server |
`;

describe('the rule rows stay short', () => {
  it('advises on a cell that lists files, with its line and how many', () => {
    const out = longRuleCells('docs/ARCHITECTURE.md', doc);
    assert.equal(out.length, 1);
    assert.match(out[0], /^advice: docs\/ARCHITECTURE\.md:6: the rule "A screen reads a store only through useStore" has a cell of \d+ characters naming 14 files, past 200: the rule in a sentence, its home file, its test/);
  });
  it('leaves short rows, other sections and a doc without the section alone', () => {
    const made = doc.replace('## Rules and where each lives\n', `## Rules and where each lives\n<!-- generated: contracts -->\n| x | ${many} |\n<!-- /generated -->\n`);
    assert.equal(longRuleCells('docs/ARCHITECTURE.md', made).length, 1, 'a generated row is npm run map\'s, not the owner\'s to shorten');
    assert.deepEqual(longRuleCells('docs/ARCHITECTURE.md', doc.replace(many, '`src/web/**/*.tsx`')), []);
    assert.deepEqual(longRuleCells('docs/ARCHITECTURE.md', '# Architecture\n\nNo table.\n'), []);
  });
  it('fails a long row that is new or grew, and passes one from before that stayed or shrank', () => {
    const rows = longRuleRows(doc);
    assert.equal(rows.length, 1);
    const key = rows[0].key;
    assert.equal(key, 'A screen reads a store only through useStore');
    assert.deepEqual(newLongRuleRows(rows, {}).map((r) => r.line), [6]);
    assert.deepEqual(newLongRuleRows(rows, { [key]: rows[0].length }), []);
    assert.deepEqual(newLongRuleRows(rows, { [key]: rows[0].length + 40 }), []);
    assert.deepEqual(newLongRuleRows(rows, { [key]: rows[0].length - 1 }).map((r) => r.line), [6]);
  });
});
