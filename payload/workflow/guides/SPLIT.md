# A part into a repo of its own

When a part of an app is better as a package other apps use (an engine, a library), and when it is better left where it is.
How to do it: `workflow/tools/README.md`, *A part into a repo of its own*. Trailsmith's router became route-engine this way,
because Runward would route with it too.

## The signs it pays (two or more)
- **Another app needs it**, now or on its board: a second app would otherwise copy it.
- **It has its own language or build** (a Rust engine built to WebAssembly) and its own tests.
- **It changes at its own pace**: most commits that touch it touch nothing else (`git log --stat -- <folder>`).
- **A small front door**: the app uses it through a few functions, and it imports nothing of the app (no screens, no stores,
  no app types). `git grep -l "<folder name>/" -- src` lists the files that reach into it.
- **Its rules are general** (routing, a file format, a calculation), not this app's words.

## The signs to wait
- **One app only, and no second one planned**: a folder with a front door (`npm run move -- ... --door <folder>`) gives most
  of the gain at none of the cost.
- **It reaches into the app** (its types, its stores): the front door comes first, as a refactor card; the split after.
- **Nearly every feature changes it**: each would then be two changes, a release and a line in each app.
- **A prototype whose shape still moves**: wait until it settles.

## What it costs, every time
- A change to it is a release there (`npm run release`) and one line changed in each app that takes the new version.
- Two boards: a card that needs a card in the other repo says `Depends on: owner/name#n`, and waits until that one is closed.
- Its tests live there; each app keeps a test that it uses the package the right way.

## As cards, in this order
1. **The front door** (a refactor card, no change anyone sees): the app reaches the part only through it.
2. **The split**: the history, Cairvio there with "a package other apps use", the part's cards moved (`npm run board --
   --move-to`).
3. **The app takes the package** (one card): the line in its package.json, the imports, the old folder gone.

Say it to the owner as a choice with its cost ("Runward could use the same router: as its own package each router change
becomes a small release; as it is, Runward would copy it"), never as the default.
