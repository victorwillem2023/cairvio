// Who made what the app uses, and whether we may (no I/O here). Every outside host the code calls and every data file in the
// project (heights, map tiles, routes, tables, fonts) belongs to an entry in `licences` (workflow/config/security.json): its
// licence, the page that says so, and whether use in a product for others is allowed (commercial: yes, no or unchecked).
// Why: data under a non-commercial licence, built on unnoticed, has to be swapped out before anyone else may use the app
// (workflow/guides/LICENCES.md). In a prototype a gap is advice; once other people use it (pilot, production) it fails. A project
// for its owner alone (`project.audience` "me") is not checked (lib/policy.mjs): its own use is what a non-commercial licence allows.
// The project's scripts are read too: a script that downloads data is how data comes in. A host it only talks to (a deploy API)
// is an entry with "data": false and why.
import { allowed, outboundHosts } from './network.mjs';
import { matchesAny } from './glob.mjs';
import { inMode } from './standalone.mjs';

/** A file that holds data someone made: heights, map data and tiles, routes and tracks, tables, fonts. */
export const DATA_FILE = /\.(hgt|tiff?|dem|asc|bil|dt[012]|rd5|pbf|osm|o5m|mbtiles|pmtiles|geojson|topojson|gpx|kml|kmz|fit|shp|gpkg|csv|tsv|parquet|ttf|otf|woff2?)$/i;
/** Models, pictures, sound and films, and what an engine makes of them. Much of it is the project's own, so one that no entry covers is counted as not checked. */
export const ASSET_FILE = /\.(glb|gltf|fbx|obj|blend|dae|stl|usd[acz]?|png|jpe?g|webp|gif|bmp|tga|psd|exr|hdr|svg|wav|ogg|mp3|flac|m4a|aiff?|mp4|webm|mov|uasset|umap|unitypackage)$/i;
/** Words in a licence that keep it out of a product for others. */
export const NOT_COMMERCIAL = /\bnon[- ]?commercial\b|\bCC[- ]?BY[- ](?:SA[- ])?NC\b|\bBY-NC\b|\bnot for commercial\b|\bresearch (?:use |purposes )?only\b|\bpersonal use only\b|\bprohibited from any commercial\b|\bno commercial use\b(?! restrictions?)|\bcommercial use (?:is )?(?:not (?:permitted|allowed)|prohibited|forbidden)\b/i;
/** The words of NOT_COMMERCIAL in a text, or null; one denied right before it, in the same clause, does not count ("none non-commercial", "no non-commercial source"; never "no charge for non-commercial use"). */
export function notCommercial(text) {
  const s = String(text ?? '');
  for (const m of s.matchAll(new RegExp(NOT_COMMERCIAL.source, 'gi'))) if (!/\b(?:no|none|not|never)[ \t]+$/i.test(s.slice(Math.max(0, m.index - 40), m.index))) return m[0];
  return null;
}
/** Files of data others made that projects keep out of git (too big, downloaded by a script): the code naming one counts. */
// (the name ends a string: "${square}.rd5`", '.pmtiles', "e.hgt?v=2"; never a property such as this.dem)
// only kinds that are always someone's data: never .tif, .csv or .parquet, which an app also takes in or writes itself
const KEPT_OUT = /\.(hgt|dem|bil|dt[012]|rd5|osm\.pbf|o5m|mbtiles|pmtiles)(?=(?:\.(?:zip|gz))?['"`?#])/gi;
/** The answers `commercial` takes. */
export const ANSWERS = ['yes', 'no', 'unchecked'];
/** A note beside an asset that says whose it is, by its name; one named after the asset itself (hero.txt beside hero.fbx) counts too. */
const NOTE = /(?:^|\/)[^/]*(?:licen[cs]e|terms|sources?|credits?|copyright|eula|author|origin)[^/]*\.(?:txt|md|rtf|html?|url|json)$|\.licen[cs]e$/i;
const NOTICE = /(?:^|\/)(?:licen[cs]e|notice|copying|attribution|readme)[^/]*$/i;
const NON_NOTICE = /\.(?:meta|import|uid|tscn|tres|scn|prefab|mat|dds|mtl|asset|unity|anim|controller|shader|uxml|uss|gd|cs|cpp|c|h|hpp|[mc]?[jt]sx?|py|go|rs|java|kt|rb|php|sh|ps1|bat|cmd|zip|tar|gz|7z|rar|exe|dll|so|dylib|wasm|bin|dat|pak)$/i;
// the kit's own folders (its tools call GitHub) and the tests with their fixtures: none of it ships with the app
const KIT = /^(?:workflow|\.github|\.claude)\//;
const TESTS = /(?:^|\/)(?:tests?|__tests__|fixtures|testdata|spec)\/|\.(?:test|spec)\.|_test\./;
/** A file of the project itself: not the kit's, no test and no fixture. */
export const isOwn = (f) => !KIT.test(f) && !TESTS.test(f);
// what the app can show a credit in
const SHOWN = /\.(?:[mc]?[jt]sx?|html?|svelte|vue|astro|json|py|go|rs)$/i;
// the texts a game shows its credits from: scenes, prefabs, scripts, translations, a list of credits
const GAME_TEXT = /\.(?:tscn|tres|gd|cs|unity|prefab|asset|uxml|cpp|h|ini|txt|csv|po)$/i;
const folderOf = (f) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');
const stemOf = (f) => f.replace(/\.[^/]*$/, '').toLowerCase();

/**
 * What the check reads, from the project's files (paths from its top, / separated; read(path) -> text or null):
 * hosts (host -> [file:line]), data and assets (paths), notices (path -> text, a licence or readme beside the data), shown (the text a credit can be in),
 * inside (path -> what a model says about itself: `insideOf(path)`, lib/assets.mjs), gameText() (the texts of a game, read only when a credit is looked for).
 */
export function licenceInputs({ paths, read, isCode, isTest, insideOf = () => '' }) {
  const mine = paths.filter((f) => isOwn(f) && !isTest(f));
  const code = new Map(mine.filter((f) => isCode(f)).map((f) => [f, read(f) ?? '']));
  const data = mine.filter((f) => DATA_FILE.test(f));
  const assets = mine.filter((f) => ASSET_FILE.test(f));
  const folders = new Set([...data, ...assets].map(folderOf).filter(Boolean));
  // a notice in the folder of a data file or an asset, or a folder above it, never the project's own at the top
  const near = (f) => { const d = folderOf(f); return d && [...folders].some((x) => x === d || x.startsWith(`${d}/`)); };
  const notices = new Map(mine.filter((f) => NOTICE.test(f) && !isCode(f) && !ASSET_FILE.test(f) && !DATA_FILE.test(f) && !NON_NOTICE.test(f) && near(f)).map((f) => [f, read(f) ?? '']));
  // what stands beside an asset under another name: read for the assets only
  const within = new Set(assets.map(folderOf)), stems = new Set(assets.map(stemOf));
  const notes = new Map(mine.filter((f) => folderOf(f) && within.has(folderOf(f)) && !notices.has(f) && !isCode(f) && (NOTE.test(f) || (/\.(?:txt|md|rtf)$/i.test(f) && stems.has(stemOf(f))))).map((f) => [f, read(f) ?? '']));
  const inside = new Map(assets.map((f) => [f, insideOf(f)]).filter(([, text]) => text));
  const gameText = () => mine.filter((f) => GAME_TEXT.test(f)).map((f) => read(f) ?? '').join('\n').replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4}))/gi, (_, a, b) => String.fromCharCode(parseInt(a ?? b, 16)));
  // (a comment shows nothing: a credit only in one does not count)
  const shown = [...code.values(), ...mine.filter((f) => !isCode(f) && SHOWN.test(f) && !DATA_FILE.test(f)).map((f) => read(f) ?? '')].join('\n')
    .split('\n').filter((l) => !/^\s*(?:\/\/|\*|\/\*|#|<!--)/.test(l)).map((l) => l.replace(/\s\/\/\s.*$/, '')).join('\n');
  // a kind of data file the code reads that git holds none of (kept in an ignored folder): ext -> [file:line]
  const kinds = new Map();
  for (const [f, text] of code) text.split('\n').forEach((l, i) => {
    if (/^\s*(?:\/\/|\*|\/\*|#)/.test(l)) return; // a comment reads nothing
    for (const m of l.replace(/\s\/\/\s.*$/, '').matchAll(KEPT_OUT)) {
      const ext = m[1].toLowerCase();
      if (!data.some((d) => d.toLowerCase().endsWith(`.${ext}`))) kinds.set(ext, [...(kinds.get(ext) ?? []), `${f}:${i + 1}`]);
    }
  });
  return { hosts: outboundHosts(code), data, assets, notices, notes, inside, shown, gameText, kinds };
}

/** licenceInputs for a project's settings, code counted as the gate counts it (gate.mjs listFiles): under `roots`, not in `skipFiles`. */
export function projectInputs({ config, paths, read, isCode, isTest, insideOf }) {
  const code = (f) => isCode(f) && (config.roots ?? []).some((r) => f.startsWith(`${r}/`)) && !matchesAny(f, config.skipFiles ?? []);
  return licenceInputs({ paths, read, isCode: code, isTest, insideOf });
}

const said = (list, n = 3) => `${list.slice(0, n).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`;

/** The assets no entry covers. An entry that was not checked, or not allowed, covers none. */
export const looseAssets = (sources, assets, matches) => assets.filter((f) => !(Array.isArray(sources) ? sources : []).some((e) => e?.data !== false && e?.commercial === 'yes' && matches(f, e?.files ?? [])));

/** What each text about assets speaks for: [path of the text, its words, the assets]: a notice for its folder and below, a note for its folder, or for the asset it is named after. */
function spokenFor(assets, notices, notes) {
  return [
    ...[...notices].map(([at, text]) => [at, text, assets.filter((f) => folderOf(f) === folderOf(at) || f.startsWith(`${folderOf(at)}/`))]),
    ...[...notes].map(([at, text]) => {
      const beside = assets.filter((f) => folderOf(f) === folderOf(at)), named = beside.filter((f) => stemOf(f) === stemOf(at));
      return [at, text, named.length ? named : beside];
    }),
  ];
}

/** The verdict on the assets: how many nobody checked (`note`), and every text beside or inside one that says non-commercial (`advise`), whether an entry allows that asset or not. */
function assetVerdict(sources, { assets, notices, notes, inside }, matches) {
  const loose = looseAssets(sources, assets, matches), open = new Set(loose), advise = [];
  for (const [at, text, about] of spokenFor(assets, notices, notes)) {
    const words = notCommercial(text), beside = words ? about.filter((f) => open.has(f)) : [], allowedAnyway = words ? about.filter((f) => !open.has(f)) : [];
    if (beside.length) advise.push(`${at} says "${words}", and beside it stand${beside.length === 1 ? 's' : ''} ${said(beside)}: read whether a product for others may use ${beside.length === 1 ? 'it' : 'them'}, and add an entry with these "files" to licences`);
    if (allowedAnyway.length) advise.push(`${at} says "${words}", and the list marks ${said(allowedAnyway)} beside it as allowed: make sure what you ship is not under it`);
  }
  const own = [...inside].filter(([, text]) => notCommercial(text));
  if (own.length) advise.push(`${said(own.map(([f, text]) => `${f} ("${notCommercial(text)}")`))}: the file itself says so${own.some(([f]) => !open.has(f)) ? ', while the list marks it as allowed' : ''}. Read whether a product for others may use ${own.length === 1 ? 'it' : 'them'}`);
  return { advise, note: loose.length ? loose.length === 1 ? '1 model, picture or sound not checked' : `${loose.length} models, pictures or sounds not checked` : '' };
}

/**
 * The verdict: { fail: [line], advise: [line], note }. `licences` is the list from the settings (not an array: none yet, which
 * is advice in every phase, so a project updated to this kit is told, never stopped); in a prototype every gap is advice.
 */
export function licenceVerdict({ licences: sources, hosts, data, assets = [], notices, notes = new Map(), inside = new Map(), shown = '', gameText = () => '', kinds = new Map(), matches, phase }) {
  const own = assetVerdict(sources, { assets, notices, notes, inside }, matches);
  const noted = (note) => [note, own.note].filter(Boolean).join('; ');
  if (!Array.isArray(sources)) {
    if (!hosts.size && !data.length && !kinds.size) return { fail: [], advise: own.advise, note: noted('no outside host or data file') };
    return { fail: [], advise: [inMode`nobody has checked the licences yet: the code calls ${hosts.size} outside host${hosts.size === 1 ? '' : 's'} and the project holds ${data.length} data file${data.length === 1 ? '' : 's'}${kinds.size ? ` and reads ${[...kinds.keys()].map((x) => `.${x}`).join(', ')} files git does not hold` : ''}, and none of them is on a list saying who made it and whether a product for others may use it. npm run licences -- --draft writes the list to fill in`, ...own.advise], note: own.note };
  }
  const gaps = [], advise = [...own.advise];
  const name = (e, i) => (e?.name ? `"${e.name}"` : `entry ${i + 1}`);
  sources.forEach((e, i) => {
    // (a host the app takes nothing from: a page people open, a name in a file format; it says why instead of a licence)
    if (e?.data === false) { if (!e.why) gaps.push(`licences: ${name(e, i)} says the app takes no data from it without saying why ("why")`); return; }
    if (!ANSWERS.includes(e?.commercial)) gaps.push(`licences: ${name(e, i)} has commercial "${e?.commercial ?? ''}"; it is yes, no or unchecked`);
    else if (e.commercial !== 'unchecked' && (!e.licence || !e.terms)) gaps.push(`licences: ${name(e, i)} says ${e.commercial} without the licence and the page that says so ("licence", "terms")`);
  });
  const uses = sources.map((e) => ({ e, hosts: [...hosts.keys()].filter((h) => allowed(h, e?.hosts ?? [])), files: data.filter((f) => matches(f, e?.files ?? [])) }));
  // what no entry covers: each host, and the data files by folder, with a notice there that says non-commercial
  for (const [h, at] of hosts) if (!uses.some((u) => u.hosts.includes(h))) gaps.push(`${at[0]} calls ${h}, which no entry in licences covers: read its terms and add it`);
  const loose = new Map();
  for (const f of data) if (!uses.some((u) => u.files.includes(f))) loose.set(folderOf(f), [...(loose.get(folderOf(f)) ?? []), f]);
  const ncNotice = (folder) => [...notices].find(([n, t]) => (folder === folderOf(n) || folder.startsWith(`${folderOf(n)}/`)) && notCommercial(t));
  for (const [folder, files] of loose) {
    const nc = ncNotice(folder);
    gaps.push(`${folder || 'the top folder'} holds ${files.length} data file${files.length === 1 ? '' : 's'} (${said(files.map((f) => f.slice(folder ? folder.length + 1 : 0)))}) that no entry in licences covers${nc ? `, and ${nc[0]} says "${notCommercial(nc[1])}"` : ''}`);
  }
  for (const [ext, at] of kinds) if (!sources.some((e) => covers(e, ext, matches))) gaps.push(`${said(at, 2)} reads .${ext} files that git does not hold (a folder kept out of it) and no entry in licences covers: read where they come from and add "**/*.${ext}" to the "files" of their entry (a folder alone does not say what it holds)`);
  for (const [i, { e, hosts: hs, files }] of uses.entries()) {
    if (e?.data === false) continue;
    const read = [...kinds].filter(([ext]) => covers(e, ext, matches)).map(([ext, at]) => `${at[0]} (.${ext})`);
    const where = [...hs.map((h) => `${hosts.get(h)[0]} (${h})`), ...(files.length ? [said(files)] : []), ...read];
    if (e?.commercial === 'no') {
      const made = assets.filter((f) => matches(f, e.files ?? [])), them = made.length === 1 ? 'it' : 'them';
      if (where.length) gaps.push(`${name(e, i)} may not be used in a product for others (${e.licence}, ${e.terms}), and ${said(where, 2)} uses it: swap it for a source that allows it, or take it out`);
      else if (made.length) advise.push(`${name(e, i)} may not be used in a product for others, and ${said(made)} came from it: swap ${them}, or take ${them} out`);
      else advise.push(`${name(e, i)} is listed as not allowed and nothing uses it any more: take its entry out`);
    }
    if (e?.commercial === 'unchecked') gaps.push(`${name(e, i)}: nobody has read its licence yet: read its terms and set commercial to yes or no`);
    if (e?.commercial === 'yes') {
      const nc = notCommercial(e.licence);
      if (nc) gaps.push(`${name(e, i)} is marked as allowed, but its licence says "${nc}": read its terms again`);
      const notice = [...new Set(files.map(folderOf))].map(ncNotice).find(Boolean);
      if (notice) advise.push(`${notice[0]} says "${notCommercial(notice[1])}", and ${name(e, i)} is marked as allowed: make sure the part you ship is not under it`);
    }
    if (e?.credit && where.length && !shown.includes(e.credit)) advise.push(`${name(e, i)} asks for the credit "${e.credit}", which the app never shows: put it where its data is shown (the map's corner, an About page)`);
    else if (e?.credit && !where.length && e.commercial === 'yes') {
      const made = assets.filter((f) => matches(f, e.files ?? []));
      if (made.length && !shown.includes(e.credit) && !gameText().includes(e.credit)) advise.push(`${name(e, i)} asks for the credit "${e.credit}" for ${said(made, 1)}, and no text of the project that can be read holds it: put it on the credits screen`);
    }
  }
  if (phase === 'prototype') return { fail: [], advise: [...gaps, ...advise], note: noted(gaps.length ? '' : `${sources.length} listed, each allowed`) };
  return { fail: gaps, advise, note: noted(`${sources.length} listed, each allowed`) };
}

/** An entry covers a kind of file git does not hold when its files name that kind ("**\/*.rd5", "data/maps/*.rd5"). */
const covers = (e, ext, matches) => (e?.files ?? []).some((g) => g.toLowerCase().endsWith(`.${ext}`)) || matches(`any/file.${ext}`, e?.files ?? []);

/** The entries to fill in for what no entry covers: one per host, one per folder of data, one per kind of data git does not hold, and one per folder of assets that a text says something about (commercial "unchecked"). */
export function draftEntries({ licences: sources, hosts, data, assets = [], notices = new Map(), notes = new Map(), inside = new Map(), kinds = new Map(), matches }) {
  const list = Array.isArray(sources) ? sources : [];
  const out = [];
  for (const h of hosts.keys()) if (!list.some((e) => allowed(h, e?.hosts ?? [])) && !out.some((e) => e.hosts.includes(h))) out.push({ name: h, hosts: [h], licence: '', terms: '', commercial: 'unchecked' });
  // (an asset nobody wrote anything about is most likely the project's own: counted as not checked, never drafted)
  const told = new Set([...inside.keys(), ...spokenFor(assets, notices, notes).filter(([at, text]) => !/readme[^/]*$/i.test(at) || notCommercial(text)).flatMap(([, , about]) => about)]);
  for (const f of [...data, ...assets.filter((a) => told.has(a))]) {
    if (list.some((e) => matches(f, e?.files ?? []))) continue;
    const glob = folderOf(f) ? `${folderOf(f)}/**` : f;
    if (!out.some((e) => e.files?.includes(glob))) out.push({ name: folderOf(f) || f, files: [glob], licence: '', terms: '', commercial: 'unchecked' });
  }
  for (const ext of kinds.keys()) if (!list.some((e) => covers(e, ext, matches))) out.push({ name: `.${ext} files`, files: [`**/*.${ext}`], licence: '', terms: '', commercial: 'unchecked' });
  return out;
}
