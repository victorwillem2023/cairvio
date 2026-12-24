import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './Icon';
import { stepTo } from './keys';

export interface Item {
  value: string;
  label: string;
  hint?: string | undefined;
  /** At its end: what can be typed for the same. */
  after?: string;
  mark?: ReactNode;
  /** Said above it, where another kind of thing starts. */
  heading?: string | undefined;
  /** A line above it. */
  apart?: boolean;
  /** It is there, but can't be picked. */
  off?: boolean;
  /** Its hint is news. */
  fresh?: boolean;
  /** Its hint says that something waits for the person. */
  waits?: boolean;
  /** Something to do, not something to choose. */
  act?: boolean;
  /** It leads to more in the same menu, or back, so the menu stays. */
  into?: boolean;
}

interface Props {
  label: string;
  items: Item[];
  value?: string | undefined;
  onPick: (value: string) => void;
  className?: string;
  /** What the button shows, when that isn't the chosen one. */
  children?: ReactNode;
  /** With this the list has a field to search in. */
  find?: string | undefined;
  onClosed?: () => void;
}

/** A menu in the window's own look, instead of the list of the system. It lies above everything, so nothing cuts it off. */
export function Menu({ label, items, value, onPick, className = '', children, find, onClosed }: Props) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [words, setWords] = useState('');
  const now = items.find((i) => i.value === value);
  const asked = words.trim().toLowerCase();
  const seen = asked ? items.filter((i) => i.act || i.label.toLowerCase().includes(asked)) : items;
  const rows = () => [...(list.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [])];
  const into = useRef(false);
  const pick = (v: string) => {
    if (items.some((i) => i.into && i.value === v)) { into.current = true; onPick(v); return; }
    list.current?.hidePopover();
    if (v !== value) onPick(v);
  };
  // what was pressed is gone, so the keys go on at the first of the new ones
  useEffect(() => { if (into.current) { into.current = false; rows()[0]?.focus(); } });
  const key = (e: KeyboardEvent) => {
    const typing = e.target instanceof HTMLInputElement;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const first = seen.find((i) => !i.off);
    if (typing && e.key === 'Enter' && first) { e.preventDefault(); pick(first.value); return; }
    if (typing && !e.key.startsWith('Arrow')) return;
    const all = rows();
    const to = stepTo(e.key, all.indexOf(document.activeElement as HTMLButtonElement), seen.filter((i) => !i.off).map((i) => i.label));
    if (to === null) return;
    e.preventDefault();
    all[to]?.focus();
  };
  return (
    <>
      <button type="button" className={`opens ${className}`} popoverTarget={id} aria-haspopup="menu" aria-label={now ? `${label}: ${now.label}` : label}>
        {children ?? <><span className="name">{now?.label ?? 'Choose'}</span><Icon name="down" size={14} /></>}
      </button>
      <div id={id} ref={list} className="menu" popover="auto" role="menu" aria-label={label} onKeyDown={key}
        onToggle={(e) => {
          if (e.newState !== 'open') { setWords(''); onClosed?.(); return; }
          const field = list.current?.querySelector('input');
          (field ?? rows().find((b) => b.ariaChecked === 'true') ?? rows()[0])?.focus();
        }}>
        {find && <label><Icon name="search" size={14} /><input value={words} onChange={(e) => setWords(e.target.value)} placeholder={find} aria-label={find} /></label>}
        {seen.map((i) => (
          <Fragment key={i.value}>
            {i.apart && <hr />}
            {i.heading && !asked && <h3>{i.heading}</h3>}
            <button type="button" tabIndex={-1} disabled={i.off} {...(i.act ? { role: 'menuitem' } : { role: 'menuitemradio', 'aria-checked': i.value === value })} onClick={() => pick(i.value)}>
              {i.mark}<span className="name">{i.label}{i.hint && <small className={i.waits ? 'amber' : i.fresh ? 'blue' : ''}>{i.hint}</small>}</span>{i.after && <span className="after">{i.after}</span>}{!i.act && i.value === value && <Icon name="ok" size={14} />}
            </button>
          </Fragment>
        ))}
      </div>
    </>
  );
}
