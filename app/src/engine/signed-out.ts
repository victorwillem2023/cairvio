/** Claude's own program says this in the talk when nobody is signed in. The person hears it from Cairvio, with a button. */
export const notSignedIn = (m: { type: string; message?: unknown }): boolean => {
  const { model, content } = (m.message ?? {}) as { model?: unknown; content?: unknown };
  return m.type === 'assistant' && model === '<synthetic>' && Array.isArray(content) && content.some((b: { text?: unknown }) => typeof b.text === 'string' && /\/login\b/.test(b.text));
};
