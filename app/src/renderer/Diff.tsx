/** A change as lines: green came in, red went out. */
export function Diff({ patch }: { patch: string }) {
  const lines = patch.replace(/^@@.*\n/, '').replace(/\n+$/, '').split('\n');
  return (
    <pre className="diff">
      {lines.map((l, i) => {
        if (l.startsWith('\\')) return null;
        const kind = l.startsWith('+') ? 'in' : l.startsWith('-') ? 'out' : l.startsWith('@@') ? 'jump' : '';
        return <span key={i} className={kind}>{kind === 'jump' ? '…' : l || ' '}</span>;
      })}
    </pre>
  );
}
