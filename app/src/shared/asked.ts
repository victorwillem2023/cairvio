/** A question with what stands behind it apart, so the question itself is read first. */
export function inTwo(title: string): [ask: string, rest: string] {
  const at = /\?["”’)]*\s+(?=\S)/.exec(title);
  return at ? [title.slice(0, at.index + at[0].length).trim(), title.slice(at.index + at[0].length).trim()] : [title, ''];
}
/** Agents write their advice behind the name of a choice. */
export function advised(label: string): [name: string, advice: boolean] {
  const name = label.replace(/\s*\((?:recommended|advised)\)\s*$/i, '');
  return name && name !== label ? [name, true] : [label, false];
}
