import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?inline';
import low from '../renderer/brand/lines-bottom.svg?raw';
import top from '../renderer/brand/lines-top.svg?raw';
import logo from '../renderer/brand/logo-small.svg?raw';

/** Every page of Cairvio on a phone looks like Cairvio itself. All of it stands in the page: a phone may have no internet here, and only gets this one address. */
const picture = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
export const escaped = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** What such a page needs in its rules, besides its own script. */
export const LOOK_RULES = "font-src data:; img-src data: blob:";

const STYLE = `
@font-face{font-family:Inter;src:url(${inter}) format('woff2');font-weight:100 900}
:root{--bg:#0e0e10;--card:#18181b;--hover:#222226;--line:#29292e;--edge:#3b3b42;--text:#ececee;--soft:#b0b0b8;--dim:#8e8e98;--amber:#e5ae52;--green:#4fc28c;--red:#f27f76;--blue:#7ab0ff;--teal:#45d3bf;--sage:#7fa596;--sand:#d9964a;--rim:linear-gradient(90deg,var(--teal) 20%,var(--sage) 52%,var(--sand));color-scheme:dark}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}html{height:100%;background:var(--bg)}
body{position:relative;display:flex;flex-direction:column;min-height:100%;min-height:100svh;margin:0;padding:calc(14px + env(safe-area-inset-top)) 20px calc(22px + env(safe-area-inset-bottom));background:url("${picture(top)}") right top/320px no-repeat,url("${picture(low)}") left bottom/320px no-repeat,var(--bg);color:var(--text);font:400 16px/1.5 Inter,system-ui,sans-serif}
.brand{display:flex;align-items:center;gap:10px;min-height:44px;margin-bottom:22px}.brand img{width:24px;height:26px}.brand b{font-size:13px;font-weight:700;letter-spacing:.14em;color:var(--text)}.brand span{margin-left:auto;display:flex;align-items:center;gap:7px;min-width:0;color:var(--soft);font-size:13px}.brand span::before{content:'';flex:none;width:8px;height:8px;border-radius:50%;background:var(--green)}.brand .off::before{background:var(--amber)}
h1{margin:0 0 6px;font-size:26px;font-weight:650;line-height:1.2;letter-spacing:-.015em}p{margin:0 0 18px;color:var(--soft)}main,section{display:flex;flex-direction:column;flex:1;min-height:0}
.big{position:relative;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:56px;margin:0 0 12px;padding:12px 16px;border:1px solid var(--edge);border-radius:13px;background:var(--card);color:var(--text);font:600 16px Inter,system-ui,sans-serif;text-align:center;text-decoration:none}.big:active{background:var(--hover)}.main{border-color:#ececee;background:#ececee;color:#111113}.main:active{background:#d4d4d8}
.note{padding:20px;border:1px solid var(--line);border-radius:15px;background:var(--card)}.note h1{font-size:21px}.note p:last-child{margin:0}.middle{justify-content:center;padding-bottom:12vh}
svg.i{flex:none;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
:focus-visible{outline:2px solid var(--blue);outline-offset:3px}[hidden]{display:none!important}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const PATHS = { mic: 'M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3M6 11a6 6 0 0 0 12 0M12 17v3', scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9h8M8 12h8M8 15h5', files: 'M7 3h7l4 4v14H7zM14 3v4h4', down: 'M12 4v11M7 11l5 5 5-5M5 20h14' };
export const icon = (name: keyof typeof PATHS) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;

interface Look { title: string; body: string; /** Beside the logo, such as the name of the computer. */ beside?: string; style?: string; nonce?: string; script?: string }
export const phonePage = ({ title, body, beside, style = '', nonce, script }: Look) => {
  const by = nonce ? ` nonce="${nonce}"` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0e0e10"><title>${escaped(title)}</title><style${by}>${STYLE}${style}</style></head>
<body><header class="brand"><img src="${picture(logo)}" alt=""><b>CAIRVIO</b>${beside ? `<span id="link">${escaped(beside)}</span>` : ''}</header>${body}${script ? `<script${by}>${script}</script>` : ''}</body></html>`;
};
/** A page that only says something. */
export const phoneNote = (title: string, words: string, more = '') => phonePage({ title: 'Cairvio', body: `<main class="middle"><div class="note"><h1>${title}</h1><p>${words}</p>${more}</div></main>` });
