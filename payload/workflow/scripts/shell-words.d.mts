/** A line that goes on under itself, as one line. */
export function joined(command: unknown): string;
/** The command without its comments. */
export function withoutComments(command: unknown): string;
/** The command as Bash reads a \ before a space, a quote or a bracket. */
export function escapesRead(command: unknown): string;
/** Its separate commands. */
export function shellSegments(command: unknown): string[];
/** The words of one command. */
export function shellTokens(segment: string): string[];
/** From the command itself on: without sudo, env, xargs and the like. */
export function bareWords(words: string[]): string[];
/** The command another shell gets as text, or ''. */
export function givenText(words: string[]): string;
/** `{a,b}` in a word as the words Bash makes of it. */
export function braced(word: string): string[];
/** The command without the text a file gets from `cat > file <<'END'`. */
export function withoutHeredocs(command: unknown): string;
/** Follows where a shell stands, one segment after the other. */
export function standing(start: string, to: (at: string, folder: string) => string): { readonly at: string; step(segment: string, look: (segment: string) => void): void };
/** Git Bash writes C:\ as /c/. */
export function windowsDrive(path: string): string;
