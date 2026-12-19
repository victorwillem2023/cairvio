// The flow a card lands in (lib/flows.mjs): the named flow holding most of its files, with its page or the command that writes
// the page's skeleton.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { flowLine, flowsFor } from '../../payload/workflow/tools/lib/flows.mjs';

const flows = [{ name: 'to-a-top', files: new Set(['src/top.ts', 'src/foot.ts', 'src/shared.ts']), page: 'docs/anatomy/to-a-top.md' }, { name: 'one-way', files: new Set(['src/end.ts', 'src/shared.ts']), page: null }];

describe('the flow a card lands in', () => {
  it('is the flow holding most of its files, two when they tie, none when no flow holds one', () => {
    assert.deepEqual(flowsFor(['src/foot.ts', 'src/shared.ts'], flows).map((f) => f.name), ['to-a-top']);
    assert.deepEqual(flowsFor(['src/shared.ts'], flows).map((f) => f.name), ['one-way', 'to-a-top'], 'a tie: the smaller flow first');
    assert.deepEqual(flowsFor(['src/other.ts'], flows), []);
  });
  it('says the page, or that the first card there writes it, with the command for its skeleton', () => {
    assert.equal(flowLine([flows[0]]), 'flow: to-a-top (docs/anatomy/to-a-top.md)');
    assert.equal(flowLine([flows[1]]), 'flow: one-way, no page yet: the first card there writes it as the code is now (npm run anatomy -- --flow "one-way" --page)');
    assert.equal(flowLine([]), null);
  });
});
