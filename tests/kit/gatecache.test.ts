import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGraph } from '../../payload/workflow/tools/lib/graph.mjs';
import { findViolations } from '../../payload/workflow/tools/lib/boundaries.mjs';
import { copiedFunctions, deepFunctions, longFunctions } from '../../payload/workflow/tools/lib/funclen.mjs';
import { oversize, workLineCount } from '../../payload/workflow/tools/lib/size.mjs';
import { buildGraphFromCache, copiedFunctionsFromCache, deepFunctionsFromCache, longFunctionsFromCache, openAnalysisCache, oversizeFromCache } from '../../payload/workflow/tools/lib/gatecache.mjs';

const sampleFiles = new Map([
  ['src/a.ts', `import { b } from './b';\nimport type { T } from './types';\nimport fs from 'node:fs';\nexport function big(x: number) {\n  if (x > 0) {\n    if (x > 1) {\n      if (x > 2) {\n        return b(x);\n      }\n    }\n  }\n  return 0;\n}\nexport function dup(a: number) {\n  const x = a + 1;\n  const y = x * 2;\n  const z = y - 3;\n  return z;\n}\n`],
  ['src/b.ts', `export function b(n: number) {\n  const x = n + 1;\n  const y = x * 2;\n  const z = y - 3;\n  return z;\n}\nexport function dup(a: number) {\n  const x = a + 1;\n  const y = x * 2;\n  const z = y - 3;\n  return z;\n}\n`],
  ['src/late.ts', `import fs from 'fs';\nexport const read = (f: string) => fs.readFileSync(f);\nexport const later = () => import('node:fs');\n`],
  ['src/types.ts', `export interface T { id: string; }\n`],
]);

it('cached graph, function length/depth/copies, and size counts match uncached analysis exactly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gatecache-'));
  try {
    const cacheFile = join(dir, 'cache.json');
    const shas = new Map([['src/a.ts', 'sha-a'], ['src/b.ts', 'sha-b'], ['src/late.ts', 'sha-l'], ['src/types.ts', 'sha-t']]);
    let reads = 0;
    const read = (f: string) => { reads++; return sampleFiles.get(f)!; };

    // Cold run populates cache
    const cold = openAnalysisCache(cacheFile, { keepBraces: false });
    const getCold = (f: string) => cold.get(f, shas.get(f), () => read(f));
    const gCached = buildGraphFromCache([...sampleFiles.keys()], [], { keepBraces: false, getAnalysis: getCold, readText: read });
    const gDirect = buildGraph(sampleFiles, [], { keepBraces: false });
    assert.deepEqual([...gCached.imports.entries()], [...gDirect.imports.entries()]);
    assert.deepEqual([...gCached.nodeImports.entries()], [...gDirect.nodeImports.entries()]);
    assert.deepEqual([...gCached.uses.entries()], [...gDirect.uses.entries()]);
    assert.deepEqual([...gCached.types.entries()].map(([k, v]) => [k, [...v]]), [...gDirect.types.entries()].map(([k, v]) => [k, [...v]]));
    assert.deepEqual([...gCached.lazyUses.entries()], [...gDirect.lazyUses.entries()]);
    const rules = [{ name: 'no-b', from: 'src/a.ts', forbid: ['src/b.ts'] }];
    assert.deepEqual(findViolations(gCached, rules), findViolations(gDirect, rules));
    assert.equal(findViolations(gCached, rules).length, 1);
    assert.deepEqual(longFunctionsFromCache([...sampleFiles.keys()], 5, getCold), longFunctions(sampleFiles, 5));
    assert.deepEqual(deepFunctionsFromCache([...sampleFiles.keys()], 2, getCold), deepFunctions(sampleFiles, 2));
    assert.deepEqual(copiedFunctionsFromCache([...sampleFiles.keys()], 3, getCold), copiedFunctions(sampleFiles, 3));
    assert.deepEqual(copiedFunctionsFromCache([...sampleFiles.keys()], 4, getCold), copiedFunctions(sampleFiles, 4));
    assert.deepEqual(oversizeFromCache([...sampleFiles.keys()], 3, { sizeMeasure: 'work' }, getCold, read), oversize(sampleFiles, 3, workLineCount));
    cold.save();
    assert.equal(reads, 4);
    assert.equal(gCached.files.get('src/a.ts'), sampleFiles.get('src/a.ts'));

    // Warm run performs zero file reads for unchanged blob SHAs
    reads = 0;
    const warm = openAnalysisCache(cacheFile, { keepBraces: false });
    const getWarm = (f: string) => warm.get(f, shas.get(f), () => read(f));
    assert.deepEqual(longFunctionsFromCache([...sampleFiles.keys()], 5, getWarm), longFunctions(sampleFiles, 5));
    assert.deepEqual(deepFunctionsFromCache([...sampleFiles.keys()], 2, getWarm), deepFunctions(sampleFiles, 2));
    assert.deepEqual(copiedFunctionsFromCache([...sampleFiles.keys()], 4, getWarm), copiedFunctions(sampleFiles, 4));
    assert.deepEqual(oversizeFromCache([...sampleFiles.keys()], 3, { sizeMeasure: 'work' }, getWarm, read), oversize(sampleFiles, 3, workLineCount));
    assert.equal(reads, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
