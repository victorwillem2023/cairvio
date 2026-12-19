// Pictures in the docs (lib/diagram.mjs): a Mermaid flowchart read with no package, the size rule the gate's docs check
// keeps, and the picture of one change (lib/picture.mjs) that a plan links to.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { diagramProblems, diagramSize, diagramsIn, parseFlowchart } from '../../payload/workflow/tools/lib/diagram.mjs';
import { changePicture, extendsOf, flowSteps, partOf, stepOf } from '../../payload/workflow/tools/lib/picture.mjs';

const fence = (t: string) => ['# Doc', '', '~~~mermaid', t, '~~~', ''].join('\n');

describe('a picture in the docs', () => {
  it('reads boxes, shapes, labelled arrows, classes, arrow colours and links', () => {
    const f = parseFlowchart(['flowchart LR', '  web[Screens] -->|uses| core("Prices<br>and deals"):::changed', '  core --> db[(Saved baskets)]', '  web -.- db',
      '  classDef changed stroke:#d08700,stroke-width:3px', '  linkStyle 1 stroke:#d33', '  click core "src/core/prices.ts"'].join('\n'));
    assert.ok(f);
    assert.equal(f.nodes.size, 3);
    assert.deepEqual(f.nodes.get('core')?.lines, ['Prices', 'and deals']);
    assert.equal(f.nodes.get('db')?.shape, 'store');
    assert.equal(f.nodes.get('core')?.style?.stroke, '#d08700');
    assert.equal(f.nodes.get('core')?.href, 'src/core/prices.ts');
    assert.equal(f.edges[0].label, 'uses');
    assert.equal(f.edges[1].style.stroke, '#d33');
    assert.equal(f.edges[2].dashed, true);
  });
  it('reads nothing from what is no flowchart, or one with groups (GitHub still draws them)', () => {
    assert.equal(parseFlowchart('sequenceDiagram\n  A->>B: hi'), null);
    assert.equal(parseFlowchart('flowchart LR\n  subgraph x\n  a --> b\n  end'), null);
    // a label with an entity or a quote is read as its words
    assert.deepEqual(parseFlowchart('flowchart LR\n  a["Tom #quot;the cat#quot;"] --> b[Tom &amp; Jerry];')?.nodes.get('a')?.lines, ['Tom "the cat"']);
  });
  it('a picture of more than 12 boxes, or a box of more than 8 words, is a problem the docs check names', () => {
    const big = 'flowchart LR\n' + Array.from({ length: 13 }, (_, i) => '  n' + i + ' --> n' + (i + 1)).join('\n');
    assert.equal(diagramSize(big).boxes, 14);
    const wordy = 'flowchart LR\n  a[one two three four five six seven eight nine] --> b';
    const found = diagramProblems([['docs/A.md', fence(big)], ['docs/B.md', fence(wordy)], ['docs/C.md', fence('flowchart LR\n  a --> b')]]);
    assert.equal(found.length, 2);
    assert.match(found[0], /^docs\/A\.md:3: a picture with 14 boxes/);
    assert.match(found[1], /^docs\/B\.md:3: a box of 9 words/);
    // a picture that was there before the change is left alone
    assert.deepEqual(diagramProblems([['docs/A.md', fence(big)]], { known: new Set([big.trim()]) }), []);
    assert.deepEqual(diagramsIn('~~~mermaid\nflowchart LR\n~~~').map((d) => d.line), [1]);
    // another kind is not measured (its methods are no boxes); a flowchart with groups is, without them
    assert.deepEqual(diagramSize('classDiagram\n' + Array.from({ length: 13 }, (_, i) => '  A : +m' + i + '()').join('\n')), { boxes: 0, words: 0 });
    assert.equal(diagramSize('flowchart LR\n  subgraph g\n  a --> b\n  end').boxes, 2);
    // written with no spaces, as many do
    assert.equal(diagramSize('flowchart LR\n  A-->B\n  B---C\n  C-.->D').boxes, 4);
    // longer arrows and names with a dash are drawn; what is not drawn is still counted
    assert.equal(parseFlowchart('flowchart LR\n  user-api[Users] ---> b\n  linkStyle default stroke:#333')?.nodes.size, 2);
    assert.equal(diagramSize('flowchart LR\n  a --> b & c\n  c <--> d').boxes, 4);
  });
});

describe('the picture of one change', () => {
  const files = ['src/core/basket.ts', 'src/core/prices.ts', 'src/web/receipt.ts', 'src/web/page.ts', 'src/server/routes.ts', 'scripts/seed.ts'];
  const imports = new Map([['src/web/receipt.ts', ['src/core/basket.ts']], ['src/server/routes.ts', ['src/core/basket.ts']], ['src/core/basket.ts', ['src/core/prices.ts']]]);
  it('a file belongs to its first two folders, or its first', () => {
    assert.equal(partOf('src/core/a/b.ts'), 'src/core');
    assert.equal(partOf('scripts/seed.ts'), 'scripts');
  });
  it('marks the parts a plan touches and new files, shows their neighbours, and counts the rest', () => {
    const p = changePicture({ files, imports, changed: ['src/core/basket.ts'], fresh: ['src/core/deals.ts'] });
    assert.deepEqual(p.touched, ['src/core']);
    assert.match(String(p.mermaid), /p\d\["The app's rules<br>core: 1 changed, 1 new"\]:::changed/);
    // the parts around it carry only their name, and what uses it stands left of it in the one line the chat shows
    assert.match(String(p.mermaid), /p\d\["Screens"\]\n/);
    assert.equal(p.line, "Screens → Server → [The app's rules: basket, deals]");
    // the part it changes, opened: its pieces, the touched ones counted
    assert.equal(p.inside?.title, "Inside the app's rules");
    assert.match(String(p.inside?.mermaid), /\["Basket<br>1 file changes"\]:::changed/);
    assert.match(String(p.inside?.mermaid), /\["Deals<br>1 new file"\]:::new/);
    assert.match(String(p.inside?.mermaid), /\["Prices"\]/);
    assert.equal(p.facts[0], "It changes 1 of the app's 4 parts: the app's rules.");
  });
  it('as built: a link the rules forbid is red and named, a new link between parts green', () => {
    const p = changePicture({ files, imports, changed: ['src/core/basket.ts', 'src/server/routes.ts'], links: [{ from: 'src/core/basket.ts', to: 'src/web/page.ts' }, { from: 'src/server/routes.ts', to: 'src/web/page.ts' }],
      wrong: [{ file: 'src/core/basket.ts', target: 'src/web/page.ts', rule: 'core is pure', why: 'The rules work on their own' }], names: { 'src/server': 'The shop server' } });
    assert.match(String(p.mermaid), /p\d -->\|breaks a rule\| p\d/);
    assert.match(String(p.mermaid), /p\d ==>\|new\| p\d/);
    assert.match(String(p.mermaid), /linkStyle \d+ stroke:#d33/);
    assert.ok(p.facts.some((f) => f === "**Breaks a rule:** a link from the app's rules to the screens. The rules work on their own. (basket.ts uses page.ts; the rule: core is pure)"), p.facts.join('\n'));
    assert.ok(p.facts.some((f) => f === 'New: a link from The shop server to the screens.'), p.facts.join('\n'));
  });
  it('a new kind of a thing the app has several of gets its own box, and a costly file its line', () => {
    assert.deepEqual(extendsOf('route types, a new kind: ferry'), { seam: 'route types', kind: 'ferry' });
    assert.equal(extendsOf('none: a fix'), null);
    const p = changePicture({ files, imports, changed: ['src/core/basket.ts'], seam: { name: 'route types', kinds: ['walk', 'climb'], kind: 'ferry' }, hot: [{ file: 'src/core/basket.ts', changes: 9, lines: 380, max: 400 }] });
    // each kind its own box under the part that holds them, the new one green
    const kinds = String(p.inside?.mermaid);
    assert.match(kinds, /k0\["Walk"\]\n  k1\["Climb"\]\n  kn\["Ferry \(new\)"\]:::new/);
    assert.match(kinds, / -\.- kn/);
    assert.ok(p.facts.includes('It adds ferry to the route types, beside walk and climb.'));
    const many = changePicture({ files, changed: ['src/core/basket.ts'], seam: { name: 'route types', kinds: ['walk', 'climb', 'ferry', 'bus'], kind: 'tram' } });
    assert.deepEqual(diagramProblems([['p.md', fence(String(many.mermaid))], ['q.md', fence(String(many.inside?.mermaid))]]), []);
    assert.match(String(many.inside?.mermaid), /\["Tram \(new\)"\]/);
    assert.ok(p.facts.includes('A file that is costly to change: basket.ts, changed 9 times in the last 3 months, and 380 lines of the 400 a file may have.'));
  });
  it('its picture keeps within the docs check: few boxes, and it is read', () => {
    const many = Array.from({ length: 30 }, (_, i) => 'src/p' + i + '/x.ts');
    const p = changePicture({ files: many, imports: new Map(many.slice(1).map((f) => [f, ['src/p0/x.ts']])), changed: ['src/p0/x.ts', 'src/p0/a.ts', 'src/p0/b.ts', 'src/p0/c.ts'], fresh: ['src/p0/new-one.ts'] });
    // two folders that differ only in a - and a _ stay two boxes
    const twin = changePicture({ files: ['src/user-api/x.ts', 'src/user_api/y.ts'], changed: ['src/user-api/x.ts', 'src/user_api/y.ts'] });
    assert.equal(parseFlowchart(String(twin.mermaid))?.nodes.size, 2);
    assert.deepEqual(diagramProblems([['p.md', fence(String(p.mermaid))]]), []);
    assert.ok(parseFlowchart(String(p.mermaid)), 'the flowchart it writes is one the kit reads');
    // a change outside the app (a script, a test) has no picture, only the sentence that says so
    const outside = changePicture({ files, imports, others: ['tests/stress/trips.ts'] });
    assert.equal(outside.mermaid, null);
    assert.deepEqual(outside.facts, ['No part of the app changes: only tests/stress/trips.ts.']);
    // a deleted file counts in its part; a part deleted whole is said, never called new
    const cleanup = changePicture({ files, imports, gone: ['src/core/old.ts', 'src/legacy/a.ts'] });
    assert.ok(cleanup.facts.includes('It removes the last code of the legacy folder.'), cleanup.facts.join('\n'));
    assert.ok(!cleanup.facts.some((f) => /new part/i.test(f)), cleanup.facts.join('\n'));
    assert.deepEqual(changePicture({ files, gone: ['src/legacy/a.ts'] }), { mermaid: null, inside: null, line: null, verdict: null, touched: [], shown: [], facts: ['It removes the last code of the legacy folder, and changes no other part of the app.'] });
    assert.deepEqual(changePicture({ files }).facts, ['Nothing changes yet.']);
    // a style added beside the screens' code is no new part; a new folder with its code is
    assert.ok(!changePicture({ files, fresh: ['src/web/style.css'] }).facts.some((f) => /new part/i.test(f)));
    assert.ok(changePicture({ files: [...files, 'src/charts/chart.ts'], fresh: ['src/charts/chart.ts', 'src/charts/chart.css'] }).facts.some((f) => /new part/i.test(f)));
  });
});

describe('the picture of one change, opened', () => {
  const files = ['src/web/map.ts', 'src/server/routes.ts', 'src/data/store.ts', 'src/core/types.ts', 'src/pipeline/resolve/top.ts', 'src/pipeline/ways-up/mapped.ts',
    'src/pipeline/ways-up/access.ts', 'src/pipeline/select.ts', 'src/pipeline/multiday/climb-plan.ts'];
  const imports = new Map([['src/web/map.ts', ['src/server/routes.ts']], ['src/server/routes.ts', ['src/pipeline/select.ts', 'src/data/store.ts']], ['src/pipeline/select.ts', ['src/pipeline/ways-up/mapped.ts']],
    ['src/pipeline/ways-up/mapped.ts', ['src/pipeline/resolve/top.ts', 'src/data/store.ts']]]);
  const page = ['# Hikes to a top', '', '| Job, in order | Its home | Its home in the end state | Marks |', '|---|---|---|---|',
    '| 1. Find the tops | \x60resolve/\x60 | \x60climb/context.ts\x60 | none |', '| 2. Ways up | \x60ways-up/mapped.ts\x60, \x60ways-up/access.ts\x60 \x60waysUp\x60 | \x60climb/ways-up/\x60 | |',
    '| 3. Pick the finish | \x60select.ts\x60 | the same | |', '| 4. Plan the days | \x60multiday/climb-plan.ts\x60 | | |'].join('\n');
  const names = { 'src/pipeline': 'Route building' };
  it("reads a flow's page as its steps and where each lives", () => {
    const flow = flowSteps(page);
    assert.equal(flow.title, 'Hikes to a top');
    assert.deepEqual(flow.jobs.map((j) => j.name), ['Find the tops', 'Ways up', 'Pick the finish', 'Plan the days']);
    assert.deepEqual(flow.jobs[1].homes, ['ways-up/mapped.ts', 'ways-up/access.ts']);
    assert.deepEqual(flow.jobs[0].ends, ['climb/context.ts']);
  });
  it('draws the flow with the step it changes marked, a new file beside a step in that step, and says it in one line', () => {
    const p = changePicture({ files, imports, names, flow: flowSteps(page), changed: ['src/pipeline/ways-up/mapped.ts'], fresh: ['src/pipeline/ways-up/ferrata.ts'] });
    assert.equal(p.inside?.title, 'Inside Route building: Hikes to a top');
    assert.match(String(p.inside?.mermaid), /s0\["Find the tops<br>No change"\]\n  s1\["Ways up<br>1 changed, 1 new"\]:::changed/);
    assert.match(String(p.inside?.mermaid), /s0 --> s1\n  s1 --> s2\n  s2 --> s3/);
    assert.equal(p.line, 'Server → [Route building: ways up] → Saved data');
    assert.ok(p.facts.includes('In hikes to a top, the step it changes: ways up.'), p.facts.join('\n'));
    assert.deepEqual(diagramProblems([['p.md', fence(String(p.mermaid)) + fence(String(p.inside?.mermaid))]]), []);
  });
  it('a new file belongs to one step: the one that names it, else the one with a file in its very folder', () => {
    const jobs = [{ name: 'a', homes: ['src/pipeline/ways-up/mapped.ts'], ends: [] }, { name: 'b', homes: ['src/pipeline/select.ts'], ends: [] }, { name: 'c', homes: ['ways-up/access.ts'], ends: [] }];
    assert.equal(stepOf(jobs, 'src/pipeline/ways-up/ferrata.ts', true), 0);
    assert.equal(stepOf(jobs, 'src/pipeline/other.ts', true), 1);
    assert.equal(stepOf(jobs, 'src/pipeline/ways-up/access.ts'), 2);
    assert.equal(stepOf(jobs, 'src/pipeline/ways-up/ferrata.ts'), -1);
  });
  it("a flow's steps are drawn only for the part it lives in", () => {
    const p = changePicture({ files: [...files, 'src/web/select.ts'], imports, names, flow: { ...flowSteps(page), part: 'src/pipeline' }, changed: ['src/web/select.ts'] });
    assert.doesNotMatch(String(p.inside?.title ?? ''), /Hikes/);
    assert.ok(!p.facts.some((f) => /hikes to a top/i.test(f)));
  });
  it('with no flow page, opens the part into its folders; an arrow only where it touches a change', () => {
    const p = changePicture({ files, imports, names, changed: ['src/pipeline/ways-up/mapped.ts'] });
    assert.equal(p.inside?.title, 'Inside Route building');
    const inside = String(p.inside?.mermaid);
    assert.match(inside, /z0\["Ways up<br>1 file changes"\]:::changed/);
    assert.match(inside, /\["Select"\][\s\S]*\["Resolve"\]/);
    // the strip: web and server are not linked to the change, so no arrow between them is drawn
    assert.doesNotMatch(String(p.mermaid), /Screens/);
    assert.ok(!/p\d --> p\d[\s\S]*p\d --> p\d[\s\S]*p\d --> p\d/.test(String(p.mermaid)), String(p.mermaid));
  });
  it('kinds that live in another touched part hang under that part in the strip, not inside the opened one', () => {
    const p = changePicture({ files, imports, names, flow: flowSteps(page), changed: ['src/pipeline/ways-up/mapped.ts', 'src/pipeline/select.ts', 'src/core/types.ts'],
      seam: { name: 'route types', kinds: ['walk'], kind: 'ferry', part: 'src/core', home: 'src/core/types.ts' } });
    assert.doesNotMatch(String(p.inside?.mermaid), /Ferry/);
    assert.match(String(p.mermaid), /kn\["Ferry \(new\)"\]:::new/);
  });
  it('kinds in an untouched part drawn beside the change hang under that part', () => {
    const p = changePicture({ files, imports: new Map([...imports, ['src/pipeline/select.ts', ['src/core/types.ts']]]), names, changed: ['src/pipeline/select.ts'],
      seam: { name: 'route types', kinds: ['walk'], kind: 'ferry', part: 'src/core', home: 'src/core/types.ts' } });
    const m = String(p.mermaid), core = /(p\d)\["The app's rules"\]/.exec(m)?.[1];
    assert.ok(core && m.includes(core + ' -.- kn'), m);
  });
  it('says its verdict first: Fits, or Watch with the one thing to look at; a busy file on its box', () => {
    const fits = changePicture({ files, imports, names, flow: flowSteps(page), changed: ['src/pipeline/ways-up/mapped.ts'], fresh: ['src/pipeline/ways-up/ferrata.ts'], seam: { name: 'route types', kinds: ['walk', 'climb'], kind: 'via ferrata' } });
    assert.deepEqual(fits.verdict, { word: 'Fits', text: 'Via ferrata in its own file, one more of the route types beside walk and climb' });
    const watch = changePicture({ files, imports, names, changed: ['src/web/map.ts'], links: [{ from: 'src/web/map.ts', to: 'src/data/store.ts' }] });
    assert.equal(watch.verdict?.word, 'Watch');
    assert.match(String(changePicture({ files, imports, changed: ['src/web/map.ts'], fresh: ['src/billing/a.ts'] }).verdict?.text), /^It starts a new part of the app: the billing folder$/);
    assert.match(String(watch.verdict?.text), /^The screens now reaches the saved data$/i);
    const busy = changePicture({ files, imports, names, flow: flowSteps(page), changed: ['src/pipeline/ways-up/mapped.ts'], hot: [{ file: 'src/pipeline/ways-up/mapped.ts', changes: 13 }] });
    assert.match(String(busy.inside?.mermaid), /\["Ways up<br>1 file changes<br>13× lately"\]/);
    assert.equal(busy.verdict?.word, 'Watch');
  });
  it('two parts that needed each other already: the arrow back says so, in a fact, not the verdict', () => {
    const loop = new Map([...imports, ['src/data/store.ts', ['src/pipeline/select.ts']]]);
    const p = changePicture({ files, imports: loop, names, changed: ['src/pipeline/select.ts'] });
    assert.match(String(p.mermaid), /-->\|and back\|/);
    assert.ok(p.facts.some((f) => /need each other/.test(f)), p.facts.join('\n'));
    assert.equal(p.verdict?.word, 'Fits');
  });
  it('as built, beside the plan: filled when built as planned, grey when planned but not built, red when not in the plan', () => {
    const p = changePicture({ files, imports, names, flow: flowSteps(page), changed: ['src/pipeline/ways-up/mapped.ts', 'src/pipeline/select.ts'],
      planned: ['src/pipeline/ways-up/mapped.ts', 'src/pipeline/resolve/top.ts'] });
    const m = String(p.inside?.mermaid);
    assert.match(m, /\["Ways up<br>1 file changes"\]:::changed/);
    assert.match(m, /\["Find the tops<br>planned, not built"\]:::planned/);
    assert.match(m, /\["Pick the finish<br>1 file changes"\]:::unplanned/);
    assert.match(m, /classDef changed [^\n]*fill:/);
    assert.ok(p.facts.includes('**Not in the plan:** select.ts.'), p.facts.join('\n'));
    assert.ok(p.facts.includes('Planned but not built: top.ts.'), p.facts.join('\n'));
    assert.equal(p.verdict?.word, 'Watch');
    assert.equal((parseFlowchart(m)?.nodes.get('s1')?.style as { fill?: string } | undefined)?.fill, '#d0870040');
  });
});
