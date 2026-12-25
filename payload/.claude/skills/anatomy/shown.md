# The jobs and their homes as a drawing in the chat

Cairvio's window draws the jobs as steps, each with where it is done, and lets the owner switch between now and how it would be. One
card in the file for cards you were told about:

[{ "title": "How a booking is made", "button": "shown", "show": [{ "jobs": {
  "jobs": [{ "job": "See which rooms there are", "home": ["The room list"] },
    { "job": "Is the room free?", "home": ["The booking page", "The confirmation"], "wrong": "two", "to": "Room availability" },
    { "job": "Work out the price", "home": ["Prices"], "wrong": "flag", "to": "Group prices" }],
  "end": "Both pages ask one place whether a room is free, so they can't disagree anymore." } }] }]

- "jobs": 2 to 14, in the order they happen; put small ones together in a longer flow. "job" in the owner's words, under 100 letters.
- "home": where it is done today, as the part's name on the map and never a file name, under 60 letters. None: [].
- "wrong", only where the page marks it: "two" (done in more than one place), "flag" (a shared step asks which kind this is), "none" (no
  home of its own), "name" (the name says something else). "to": its home in the end state, only for a job that moves.
- "end": what gets better for the people who use it, in one or two sentences.
- Beside it in "show" only { "text": "..." } and { "points": [...] }. Then ask again in your text, without telling the drawing again.
