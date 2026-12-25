# What you would build it with, as a drawing in the chat

Cairvio's window draws a row for each part. One card in the file for cards you were told about:

[{ "title": "What I would build it with", "button": "shown", "show": [{ "stack": {
  "rows": [{ "part": "What people open", "choice": "An app in the browser that you can install", "why": "You want it on phones, also without internet.", "until": "You need something only a real phone app can do." }],
  "left": [{ "what": "A second server", "when": "When one can't keep up, which is far from now." }] } }] }]

- "rows": at most 20, the ones that matter most to the owner first. "part" in their words and each different, "choice" under 100 letters,
  "why" says which of their answers it follows from (under 260), "until" what would make you change it (under 200).
- "left": what you left out on purpose, and when to add it. At most 10.
- What it costs is a second drawing: `.claude/skills/estimate/shown.md`, in a card of its own.
- Beside it in "show" only { "text": "..." } and { "points": [...] }. The full page still goes in `docs/STACK.md`, with links and dates.
- It is never a yes: ask for that in your text.
