import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// A page hands something to the bar at the bottom, and the bar doesn't have to know the page.

type Name = 'bar' | 'tools' | 'line' | 'who';
const places = new Map<Name, HTMLElement>(), tells = new Set<() => void>();
const put = (name: Name) => { let was: HTMLElement | null = null; return (e: HTMLElement | null) => { if (e) { was = e; places.set(name, e); } else if (places.get(name) === was) places.delete(name); for (const f of tells) f(); }; };
const puts: Record<Name, (e: HTMLElement | null) => void> = { bar: put('bar'), tools: put('tools'), line: put('line'), who: put('who') };
export const useSlot = (name: Name) => useSyncExternalStore((f) => { tells.add(f); return () => { tells.delete(f); }; }, () => places.get(name) ?? null);
/** Where it comes to stand. */
export const Slot = ({ name, className }: { name: Name; className?: string }) => <div ref={puts[name]} className={className} />;
export function Into({ name, children }: { name: Name; children: ReactNode }) { const at = useSlot(name); return at && createPortal(children, at); }
