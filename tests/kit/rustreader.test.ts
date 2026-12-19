// Rust files on the change page (workflow/tools/lib/rustreader.mjs, lib/steps.mjs): their functions told, not read aloud.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rustFunctions } from '../../payload/workflow/tools/lib/rustreader.mjs';
import { changeSteps } from '../../payload/workflow/tools/lib/steps.mjs';
import { loadParser } from '../../payload/workflow/tools/lib/codereader.mjs';

const parse = await loadParser(process.cwd());

const GRAPH = `impl<T: Ord> Graph<T> {
    /// Grows the search by one \`ring\`. More words.
    #[inline]
    pub fn grow(&mut self) -> Option<u8> { let s = "}"; let c = '{'; if self.x { Some(1) } else { None } }
}
trait Store { fn get(&self) -> u8; fn put(&self) {} }
fn top<'a>(x: &'a str) -> u8 where 'a: 'a { fn inner() {} 1 } // a } in a comment
/* a fn hidden() {} in a comment */
`;

describe('the Rust reader', () => {
  it('finds each function with its key, its /// comment as title, past strings, characters, lifetimes and comments', () => {
    assert.deepEqual(rustFunctions(GRAPH).map((f) => [f.key, f.title]), [['Graph.grow', 'grows the search by one ring'], ['Store.put', 'put'], ['top', 'top']]);
  });
  it('an edit inside a string is a change; the same method in two impls is two functions', () => {
    const was = 'fn unit() -> &str { "km" }\nimpl From<u8> for X { fn from(v: u8) -> X { X } }\nimpl From<u16> for X { fn from(v: u16) -> X { X } }\n';
    const fns = rustFunctions(was);
    assert.deepEqual(fns.map((f) => f.key), ['unit', 'X (From<u8>).from', 'X (From<u16>).from']);
    const out = changeSteps(null, [{ path: 'a.rs', was, now: was.replace('"km"', '"miles"') }], {})['a.rs'];
    assert.deepEqual(out.fns.map((f) => [f.key, f.st]), [['unit', 'changed']]);
    const sig = changeSteps(null, [{ path: 'a.rs', was: 'fn f(x: u8) -> u8 { x }', now: 'fn f(x: u16) -> u16 { x }' }], {})['a.rs'];
    assert.deepEqual(sig.fns.map((f) => f.st), ['changed'], 'its parameters and what it gives back count');
    assert.deepEqual(rustFunctions('/// The route graph.\nimpl Graph { fn grow(&self) {} }').map((f) => f.title), ['grow'], "the impl's comment is not its own");
    assert.deepEqual(rustFunctions('impl<T: AsRef<Vec<Option<u8>>>> Graph<T> { fn grow(&self) {} }').map((f) => f.key), ['Graph.grow']);
  });
  it('a Rust fn and a TypeScript function of one name are not one moved', { skip: !parse && 'no @babel/parser in this project' }, () => {
    const out = changeSteps(parse, [{ path: 'a.rs', was: 'fn parse() { 1 }', now: '' }, { path: 'b.ts', was: '', now: 'export function parse() { return 1; }' }], {});
    assert.deepEqual(out['a.rs'].fns.map((f) => f.st), ['removed']);
    assert.deepEqual(out['b.ts'].fns.map((f) => f.st), ['new']);
  });
  it('tells a changed, new and removed function apart, and shows no steps it cannot read', () => {
    const now = GRAPH.replace('Some(1)', 'Some(2)').replace('fn put(&self) {}', 'fn take(&self) {}');
    const out = changeSteps(null, [{ path: 'engine/src/graph.rs', was: GRAPH, now }], {})['engine/src/graph.rs'];
    assert.deepEqual(out.fns.map((f) => [f.key, f.st]).sort(), [['Graph.grow', 'changed'], ['Store.put', 'removed'], ['Store.take', 'new']]);
    assert.equal(out.order, null);
    assert.equal(changeSteps(null, [{ path: 'engine/src/graph.rs', was: GRAPH, now: GRAPH.replace('one', 'one more') }], {})['engine/src/graph.rs'].fns.length, 0, 'a comment is no change');
  });
});
