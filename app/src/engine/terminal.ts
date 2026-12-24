/**
 * The words of a command, for `cmd /k`. Node quotes a word only for a space, and cmd also stops at an & in a path. When the first
 * word has quotes, cmd takes the first and the last quote of the whole line away, so "call" goes before it.
 */
export function forCmd(command: string[]): string[] {
  const words = command.map((w) => (/^[\w:\\/.-]+$/.test(w) ? w : `"${w}"`));
  return words[0]?.startsWith('"') ? ['call', ...words] : words;
}
