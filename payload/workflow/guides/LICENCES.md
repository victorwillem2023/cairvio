# Licences: may the app use what someone else made?

Read this when a plan brings in data or a service someone else made (map tiles, heights, a dataset, routes, an API, fonts),
and when the gate's *licences* check speaks. Why: a licence can allow your own use and still forbid a product for others
("non-commercial", "NC", "research only", "personal use"). Found late, it means swapping data the app is built on, so it is
checked when the data comes in. Any app for other people counts as commercial use, a free one too: it may take money later,
and swapping then costs most.

## The list
`licences` in `workflow/config/security.json`: one entry per source. The gate fails from the pilot phase on (a prototype is
told) when the code calls a host no entry covers, the project holds a data file none covers (heights, map data and tiles, tracks,
tables, fonts: `lib/licences.mjs` names the kinds; a height, routing or map file kept out of git counts when the code reads it, `"files": ["**/*.rd5"]`), an entry is still `unchecked`, or one that is not allowed is used.
`npm run licences` lists it; `-- --draft` adds an `unchecked` entry per gap, to fill in.

```json
{ "name": "Terrain tiles from Example Maps", "hosts": ["tiles.example-maps.org"], "files": ["data/terrain/**"],
  "licence": "CC BY 4.0", "terms": "https://example-maps.org/terms", "commercial": "yes",
  "credit": "© Example Maps", "checked": "2026-12-11" }
```
`commercial`: `yes` (a product for others may use it), `no`, or `unchecked`. `credit`: the words the licence asks to show,
written as the app shows them (the gate looks for them in the code and says when they are missing). A host the app takes no
data from (a page people open, a name in a file format) is one entry `{ "name": ..., "hosts": [...], "data": false, "why": ... }`.

## Models, pictures and sound
Most are the project's own, so one that no entry covers stops nothing: the check says how many are "not checked", and `npm run licences`
lists them by folder. For one that came from somewhere else, add an entry with its `files`. The check reads the notes beside an
asset (`LICENSE.txt`, `SOURCES.md`, `hero.txt` beside `hero.fbx`) and what a glTF model says about itself, and names those that say
non-commercial, also when an entry allows them. A `credit` is looked for in the scenes, scripts and texts of the game. What an
engine keeps in its own binary files (`.uasset`) can't be read, so look at the credits screen yourself.

## How to check one
1. Read the maker's own terms page, never memory or a blog (CLAUDE.md, *Docs before memory*), and put its link in `terms`.
2. One service can serve several sources, each under its own licence (a tile service that mixes sources by area). Read each one
   for the areas the app uses; the strictest decides.
3. A file made from other data carries their licences too (a routing file with heights in it): ask what it was made from.
4. What the words mean:
   - Public domain, CC0, CC BY, ODC-BY, MIT, Apache, OFL (fonts): allowed. With BY, show the credit.
   - ODbL (OpenStreetMap) and anything "-SA" (share alike): allowed, with the credit; a database or work made from it and shared
     with others carries the same licence.
   - NC, non-commercial, research or evaluation only, personal use: not allowed (`"commercial": "no"`).
   - ND (no derivatives): only as it is; resampling, cutting or mixing it may count as a change, so read what it says.
   - A free plan of an API: its terms often forbid commercial use, keeping copies, or more than a quota. Read the plan you use.
   - No licence found: not allowed. Nothing published means all rights stay with the maker.
5. Not sure after reading: say `unchecked` and tell the owner what is unclear. Never mark one allowed on a guess.

## When it is not allowed
Tell the owner in plain words what it breaks ("the heights on the elevation graph come from data we may not use in an app for
others"), then bring two or three alternatives that give the same thing, each with its licence (with the link), coverage and
quality, cost and credit, and your pick. The other ways out: a paid licence from the maker, or asking the maker. Swapping is its
own card, done before other people use the app.
