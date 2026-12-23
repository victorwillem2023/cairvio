type RuntimeContext = {
  projectRoot: string;
  worktreeRoot: string;
  mainWorktreeRoot: string;
  runtimeRoot: string;
  home: string;
  specDir: string;
  config: Record<string, unknown>;
  tool(name: string, ...args: string[]): { ok: boolean; out: string };
};
export const standalone: RuntimeContext | undefined;
export function bindProject(context: RuntimeContext): void;
export function cmd(command: string): string;
export function inMode(strings: TemplateStringsArray, ...values: unknown[]): string;
export function sayWith(render: (text: string) => string): void;
