# /arch design: the architecture, chosen for the owner and shown to them

Propose a module map for owner approval without editing app code. Run during setup after shaping the product,
or to introduce or revise a map when `npm run arch -- --fit` shows strain.

## 1. Read

`docs/PRODUCT.md` (what `/shape` found: the smallest version, how far it reaches, the later goals); `docs/ARCHITECTURE.md` by
section; the seams in `workflow/config/code.json`. On code that exists: `npm run arch -- --draft` (each folder as a module and
the loops between them; it also names code the gate does not read, such as a Rust engine: the map must cover it, so its folders
go in `size.include` on the owner's yes), `npm run anatomy` (the three worst flows), and with a map, `npm run arch -- --fit`.

**In setup**, use agreed drafts and reuse answers. For a new personal project, propose one small map.
Trace one user action through its rules to storage or services. Name ownership and allowed imports.
Skip to steps 4–5 with that case. Compare designs in full for teams, customers, hard-to-undo choices or on request.

## 2. The forces, confirmed

At most ten lines, then one question to the owner (AskUserQuestion) to correct them: what will vary (kinds of thing, sports,
outside services, screens): each becomes a plug-in point; what must never break; where it runs (server, browser, phone); how
big it gets in a year; who works on it.

## 3. The board of architects

Three architects, each its own subagent, all in one message, with the brief (the forces and what you read) and one stance:
**layers with ports** (pure rules in the middle, every outside service behind an interface the middle owns), **a plug-in core**
(a small core and lists that kinds and features register in), **a pipeline** (steps in order over a shared context, kinds as
strategies per step); or another the forces call for (events, modules by domain). Each answers in 40 lines at most:

- the modules in tiers, as a text figure: one row of boxes per tier, lowest at the bottom, at most 100 characters wide;
- the plug-in points: for each, its interface and the list kinds register in;
- what is a plain function, what an object (below), and how outside packages come in;
- on code that exists, the moves from today in refactor cards, lowest tier first;
- its three biggest risks.

Then a critic, a fourth subagent that sees only the three answers and any mix you consider: it walks three likely future features
(the later goals in `PRODUCT.md`, or the owner's) through each option, names the parts each touches and counts the files it would open
outside its own new folder.

**You choose**, from the critic's counts, the cards to get there and the risks: only a programmer can judge this, so don't ask the
owner to pick. Choose only what the critic walked. Ask only when the options differ in something the owner would notice, pay for or can't undo.
Write the proposal (step 4), then show in the owner's words why this shape: each wish of theirs with what it did to the shape, and in one
line per other option what it makes harder. Say what is an estimate. When you can show cards in the chat with a "shape", follow
`.claude/skills/arch/shown.md`; else show the chosen option's figure and those lines, no table. A doubt of the owner is weighed
honestly, and another shape they ask for is taken into the proposal.

## 4. The map, concrete

`npm run arch -- --propose "<title>"` (on code that exists and has no map yet, add `--from-draft`: the draft as the start).
Edit the map in it to the chosen shape: each module one folder (its `path`; the folder tree is the map, so a new file lands
in a module by where it is made), its `tier`, `door`, `uses`, `owns` (the rules from the
*Rules and where each lives* table it holds; written `{ "rule": "...", "patterns": ["<regex>"] }`, the gate fails a second
copy of it outside the module), the `packages` and who may load them, the `wiring` files. Fill each part of the
proposal; in *The case*, walk the selected examples through the map file by file. Each plug-in point is a seam the proposal names
(interface, implementations), added to `code.json` on the owner's yes. Draft the top of `docs/ARCHITECTURE.md` beside it:
*The shape*, at most 30 lines, with the tiers' figure, the plug-in points and the rules below.

**Objects or functions** (the default, unless the shape asks otherwise): a rule or a calculation is a plain function over plain
data; anything from outside is an interface the side that uses it owns, and the real service is a class that implements it
(its fake in the tests too); a class holds a lifetime (a cache, a connection, an index); kinds differ by a small object behind
one interface, never by a check on the kind in a shared step; no inheritance deeper than one level.

## 5. The owner decides

They can doubt the shape and approve the proposal: they read it and run `npm run arch -- --approve <n>` in their own terminal (or `--decline <n> "<why>"`). After approval in a new repo with no departures, keep the map and return to setup. For existing departures:
`npm run gate -- --update-baseline --allow-growth "proposal <n>"` takes the code's departures once, and each group of them
becomes a refactor card (lowest tier first; `npm run board -- --depends` between them). The first card moves the files into
the modules' folders (`npm run arch` lists where the folders differ from the map; the gate holds that count): moves and import
paths only, the tests unchanged, before any other card. Report: the shape in two lines, the cards.

## After it: every card

- Before writing code, `npm run arch -- --where <file>`: its module and what it may use.
- A feature that cannot plug in where the map allows is never bent around it: `npm run arch -- --propose`, and the card waits
  for the owner's answer. The gate fails such an import until then.
