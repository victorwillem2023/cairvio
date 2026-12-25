# The costs as a drawing in the chat

Cairvio's window draws a bar for each cost and adds everything up. One card in the file for cards you were told about:

[{ "title": "What sharing live rides would cost", "button": "shown", "show": [{ "costs": {
  "money": "€", "today": 38,
  "rows": [{ "what": "Sending where a rider is", "who": "The name of the service", "now": 15, "later": 90, "checked": "2026-12-20" },
    { "what": "A bigger database", "who": "The host", "now": 8, "later": 25, "once": 40 }] } }] }]

- The numbers above are made up. Each of yours comes from a price page read now, never from memory. "checked" is the day you read it;
  leave it out for what you couldn't check, and the window says that the price isn't checked.
- "now": what it adds each month at today's use, "later": what it adds each month with ten times the users, "once": what you pay one time.
  Plain numbers, all in one currency, and below zero for what it saves. The window adds them up, so write no sums and no row "total".
- "today": the real bill each month, from `npm run costs`. Without a real one, leave it out.
- "money": a sign or three letters ("€", "USD"). "rows": at most 24, one per new or changed cost; put many small ones of one kind together.
- Beside it in "show" only { "text": "..." } and { "points": [...] }. The links to the price pages, the hours and your verdict go in your text.
