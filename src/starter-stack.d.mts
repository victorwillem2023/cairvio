export interface StarterOp {
  kind: 'write';
  path: string;
  owner: 'project';
  content: string;
}

export function starterStackOp(name: string, language: string, start?: { title: string } | null, date?: string): StarterOp;
export function withStarterStack(ops: StarterOp[], name: string, language: string, start?: { title: string } | null, date?: string): StarterOp[];
