/** The letters that came with a drawing, by their names. */
export const lettersIn = (html: string) => [...new Set([...html.matchAll(/@font-face\{font-family:'([^']+)'[^}]*url\(a\/[\w-]+\.woff2\)/g)].map((m) => m[1]!))];

const onPage = (name: string) => name.replace(/\s+/g, ' ').replaceAll('|', '/');
/** What the page about the style says of them, so an agent that takes such a file along also writes down that it may. */
export const lettersLine = (letters: string[]) => (letters.length ? `
- **Its letters.** ${letters.map(onPage).join(', ')}, from Google Fonts, which only holds letters that everyone may use, also in an app for others. The commit that puts a file of them in the app also adds them to "licences", with the licence and the address of their page there: https://fonts.google.com/specimen/ and the name.` : '');
