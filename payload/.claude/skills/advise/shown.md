# The board's view as a drawing in the chat

Cairvio's window draws it: your advice, every option, and what each advisor sees in it. One card in the file for cards you were told about:

[{ "title": "Where the photos are kept", "button": "shown", "show": [{ "views": {
  "options": [{ "name": "On our own server", "says": "Beside everything else" }, { "name": "At a photo service", "says": "They keep them and make them smaller" }],
  "advisors": [
    { "role": "Money", "takes": "On our own server", "sees": [{ "option": "On our own server", "says": "Nothing extra until about 5 000 photos." }, { "option": "At a photo service", "says": "A fixed amount each month, also when nobody uploads." }] },
    { "role": "Safety", "takes": "At a photo service", "sees": [{ "option": "On our own server", "says": "You have to check each upload yourself." }, { "option": "At a photo service", "says": "They check uploads, but your photos leave the app." }] }],
  "advise": "On our own server", "why": "You have few photos now, and moving them later is a day of work.",
  "unsure": ["How many photos people add each week. Counting it for two weeks tells."] } }] }]

- "options": 2 to 5, "advisors": 1 to 5. Names under 60 letters, in the owner's words, each different; roles too ("Money", no job title).
- "sees": what that advisor thinks of that option, one sentence under 200 letters. "option", "takes" and "advise" are a name from "options",
  letter for letter. An advisor who would take none has no "takes". Leave no dissent out: the window counts who takes what.
- "why" (under 300 letters) also answers the strongest dissent. "unsure": what nobody could check, and the cheapest way to find out.
- Beside it in "show" only { "text": "..." } and { "points": [...] }, such as a price with its date. Links go in your text.
- It is never a yes: ask for the next step in your text, without telling the drawing again.
