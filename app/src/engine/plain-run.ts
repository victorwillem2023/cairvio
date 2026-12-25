import { readCommand } from './steps';

/** Code that is written for a computer: signs a sentence never has, a path, or a program with its options. */
const CODE = /[{}$`|<>;=]|&&|\\|(?:^|\s)-{1,2}[a-z]|(?:^|\s)(?:~|\.{1,2})?\/\w|^(?:cd|node|npm|npx|pnpm|yarn|bun|python3?|git|bash|sh|cairvio|curl|sleep|find|godot|pwsh|powershell)\s/i;
const LONGEST = 90;
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

/** What goes on behind the talk, in words. Claude Code names a command without a description after the command itself, however long that is. */
export function behindSaid(description = '', kind = '', commands: Iterable<string> = []): string {
  const said = flat(description), helper = /agent|workflow/.test(kind);
  if (helper || (said && !CODE.test(said) && ![...commands].some((c) => flat(c) === said))) return said.length > LONGEST ? `${said.slice(0, LONGEST - 1)}…` : said || 'A helper';
  const { gate, review } = readCommand(description);
  return gate ? 'Running the checks' : review ? 'A review by fresh eyes' : 'A step on this computer';
}

/** Said when an agent's own safety check stopped a step. The name of its rule, between brackets, says nothing to a person, and frightens. */
export function heldBack(agent: string, why = ''): string {
  const reason = flat(why.replace(/\[[^\]\n]*\]/g, ' ')).replace(/^[\s:.,-]+/, '');
  return `**One step was skipped to be safe.** ${agent}’s own safety check stopped it. The agent knows that, and can take another way.${/[a-z]{3,}\s+[a-z]/i.test(reason) ? ` What it says about it: ${reason}${/[.!?]$/.test(reason) ? '' : '.'}` : ''}\n\nIf you do want that step, say so in your own words.`;
}
