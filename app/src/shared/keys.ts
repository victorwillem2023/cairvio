// The names of the keys an agent or a test can press. The window reads this too, so nothing here leans on a package.

const NAMED: Record<string, [code: string, number: number, key?: string]> = {
  ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40],
  Space: ['Space', 32, ' '], Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9], Backspace: ['Backspace', 8],
  Shift: ['ShiftLeft', 16], Control: ['ControlLeft', 17], Alt: ['AltLeft', 18],
};
const OTHER: Record<string, string> = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', ' ': 'Space', spacebar: 'Space', esc: 'Escape', ctrl: 'Control', return: 'Enter' };
/** A key as the browser takes it. Null for one that doesn't exist, so a mistake in a name is heard and not lost. */
export function keyOf(said: string): { name: string; key: string; code: string; windowsVirtualKeyCode: number; text?: string } | null {
  const name = OTHER[said.toLowerCase()] ?? Object.keys(NAMED).find((n) => n.toLowerCase() === said.toLowerCase()) ?? said;
  const known = Object.hasOwn(NAMED, name) ? NAMED[name]! : null;
  if (known) return { name, key: known[2] ?? name, code: known[0], windowsVirtualKeyCode: known[1], ...(name === 'Space' ? { text: ' ' } : name === 'Enter' ? { text: '\r' } : {}) };
  const bare = /^(?:Key|Digit)?([a-z\d])$/i.exec(name)?.[1];
  if (!bare) return null;
  const digit = /\d/.test(bare), up = bare.toUpperCase();
  return { name: up, key: bare.toLowerCase(), code: `${digit ? 'Digit' : 'Key'}${up}`, windowsVirtualKeyCode: up.charCodeAt(0), text: bare.toLowerCase() };
}
