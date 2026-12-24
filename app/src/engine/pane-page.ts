// The page a window on a part stands in. Its script is src/pane/page.ts.
import { createHash } from 'node:crypto';

const CSS = `:root{color-scheme:dark;--bg:#111113;--text:#ededef;--soft-text:#a8a8b0;--edge:#34343a;--card:#1b1b1f;--gone:#ff8a70;--fresh:#45d3bf;--paper:#1b1f24;--land:#2b2e2b;--water:#12303a;--green:#24452f;--stone:#45464b;--way:#666b62;--ink:#d9dade;--soft:#8c8d94}
*{box-sizing:border-box;min-width:0}[hidden]{display:none!important}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 Inter,"Segoe UI",system-ui,sans-serif;overflow-x:clip}main{padding:18px 22px 32px}h2{margin:0;font-size:14px;font-weight:600}p{margin:0}
#wait{min-height:100vh;display:grid;place-items:center;padding:24px;color:var(--soft-text);text-align:center}#note{margin-bottom:12px;color:#e5ae52}
#verdict{min-height:28px;margin-bottom:12px;font-size:20px;line-height:1.35;font-weight:600}
#maps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}[data-sides="1"] #maps{grid-template-columns:minmax(0,900px)}figure{margin:0}figcaption{padding-top:8px}figcaption b{display:block;font-weight:600}figcaption span{color:var(--soft-text);overflow-wrap:anywhere}
svg{display:block;width:100%;max-height:70vh;border-radius:10px;background:var(--paper)}svg[tabindex]{touch-action:none;cursor:crosshair}
.line{fill:none;stroke-linejoin:round;stroke-linecap:round}.line.gone{stroke:var(--gone)}.line.fresh{stroke:var(--fresh)}.dot.gone,.text.gone{fill:var(--gone)}.dot.fresh,.text.fresh{fill:var(--fresh)}.area.gone{fill:#ff8a7055;stroke:var(--gone)}.area.fresh{fill:#45d3bf55;stroke:var(--fresh)}.text{text-anchor:middle;font-weight:600}.pixels{image-rendering:pixelated}
.arrow{fill:var(--bg);stroke:var(--ink)}.pin{fill:#e5261f;stroke:#fff}.case{fill:#e5ae52;opacity:.85}.case.one{fill:#ff5d4d}
.below{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:26px;margin-top:22px}section+section{margin-top:18px}#where{margin:4px 0 10px;color:var(--soft-text)}#examples{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
button,select{min-height:36px;padding:0 14px;border:1px solid var(--edge);border-radius:8px;background:var(--card);color:inherit;font:inherit;cursor:pointer}button:hover:enabled{background:#26262b}button:disabled{opacity:.5;cursor:default}:focus-visible{outline:2px solid #6aa5ff;outline-offset:2px}
#controls{display:grid;gap:10px;margin:8px 0}label.slider{display:grid;grid-template-columns:1fr auto;gap:0 12px}label.slider input{grid-column:1/-1;width:100%;height:28px;accent-color:var(--fresh)}label.switch{display:flex;align-items:center;gap:10px;min-height:36px}label.switch input{width:18px;height:18px;accent-color:var(--fresh)}label.choice{display:flex;align-items:center;justify-content:space-between;gap:12px}output{color:var(--soft-text);font-variant-numeric:tabular-nums}.quiet{color:var(--soft-text);margin-top:6px}
@media(max-width:620px){#maps,.below{grid-template-columns:minmax(0,1fr)}main{padding:14px 14px 28px}}`;

/** The page reads every line end as one letter, and the mark of the script is made from what it reads. */
const asRead = (script: string) => script.replace(/\r\n?/g, '\n');
/** `about`: which code it opens, and what the two sides are called. */
export const panePage = (about: { was?: string; now: string; wasName: string; nowName: string }, script: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Window on a part</title><style>${CSS}</style></head><body><p id="wait" role="status">Opening the code of this part</p><main hidden>
<p id="note" hidden></p><p id="verdict" role="status"></p><div id="maps"></div>
<div class="below"><div><section id="changed"><h2>Where the change shows</h2><p id="where">Trying cases</p><button type="button" id="next" disabled>Show me the next one</button></section><section><h2>Examples</h2><div id="examples"></div></section></div>
<div><section id="try"><h2>Try something</h2><div id="controls"></div><p class="quiet"><span id="drag">Drag the red dot in the picture. </span>This only tries things here: your project stays as it is.</p></section></div></div>
</main><script type="application/json" id="about">${JSON.stringify(about).replaceAll('<', '\\u003c')}</script><script>${asRead(script)}</script></body></html>`;
/**
 * The code of the project runs in a place without an address: it can reach nothing on the web, on this computer or in Cairvio. `scheme`: where its own code comes from.
 * Only this one script may run, known by what is in it. A word on its tag instead would also let through what the script brings in from the web, and a page in this page that says the same word.
 */
export const paneRules = (scheme: string, script: string) => `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'sha256-${createHash('sha256').update(asRead(script)).digest('base64')}' 'wasm-unsafe-eval'; worker-src blob:; connect-src ${scheme}; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;
