# The chosen shape as a drawing in the chat

Cairvio's window draws it and plays it step by step. Write one card in the file for cards you were told about:

[{ "title": "How the code is divided", "button": "chosen", "show": [{ "shape": {
  "name": "Sheets + drawers",
  "rows": [{ "as": "sheets", "parts": ["an idea", "your changes", "read from the plan"] }, { "as": "drawers", "parts": ["sockets", "lights"] }],
  "because": [{ "want": "You want to fix walls by hand", "so": "So your changes get their own sheet", "why": "When the plan is read again, only the sheet below is replaced.", "parts": ["read from the plan", "your changes"] }],
  "instead": [{ "name": "Strict floors", "but": "The most has to be moved around before you see anything new.", "rows": [{ "as": "floors", "parts": [["screens", "saving"], "the work", "the rules"] }], "parts": ["the work", "the rules"] }] } }] }]

- "rows": 1 or 2, the first on top. "as" is what the parts do: "sheets" lie over each other and can come off, "floors" rest on the ones
  below, "drawers" stand apart. "parts": at most 6 different names from top to bottom, for drawers from left to right, each at most 24
  letters in the owner's words, no file names. Names in a list of their own stand beside each other on one floor (at most 3). "on": the
  small part that all drawers share.
- "because": 1 to 4 real wishes of the owner, in the order the shape grows. "so" is what that wish did to the shape, "why" one or two short
  sentences, "parts" what came in with it. Only what is true of this shape; what every option gives is no reason.
  Keep "want" under 80 letters, "so" under 100, "why" and "but" under 240: longer is cut off.
- "instead": the 1 to 3 other options, with what each makes harder and the "parts" where that is.
- Every name in "parts" of a wish or an option stands in its own "rows", letter for letter. An estimate is called one, in a
  { "text": "..." } beside the shape. Only text and points can stand there.
- They can press "Challenge this" on it. The card is never a yes: the proposal still needs their approval, so ask for that in your text.
