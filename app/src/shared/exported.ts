/** Whether a talk made such a game: then its button stands there too. */
export const saysGame = (texts: string[]): boolean => texts.some((t) => /\bdist[\\/]windows\b|\w\.exe\b/i.test(t));
