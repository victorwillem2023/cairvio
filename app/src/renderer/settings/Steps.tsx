import type { ReactNode } from 'react';
import type { Rules, Size } from '../../shared/types';
import { EXTRA } from './changed';
import { Pick, withKey, type Edit } from './rows';

const SIZE: Record<Size, string> = { always: 'For every card', small: 'From small cards', medium: 'From medium cards', large: 'For large cards', never: 'Never' };
const BIG = ['400 lines or 15 files', '800 lines or 25 files', '1500 lines or 50 files', 'never'];

/** The extra steps around the work, and from which size of card they are taken. */
export function Steps({ read, rules, onRules }: Edit) {
  const preset = read.presets[rules.phase ?? 'production'];
  const size = (key: string, about?: string) => (
    <Pick key={key} name={EXTRA[key]!} {...(about ? { about } : {})} value={rules.process?.[key]} normal={SIZE[preset.process[key] ?? 'never']} options={(['always', 'small', 'medium', 'large', 'never'] as Size[]).map((s) => [s, SIZE[s]])}
      onPick={(v) => onRules({ ...rules, process: withKey(rules.process, key, v) })} />
  );
  const one = (key: 'reach' | 'cache', name: string, normal: string, options: [string, string][]) => (
    <Pick name={name} value={rules[key]} normal={normal} options={options} onPick={(v) => { const { [key]: _was, ...rest } = rules; onRules({ ...rest, ...(v ? { [key]: v } : {}) } as Rules); }} />
  );
  const at = preset.reviewAt;
  const big = (v: string) => (v === 'never' ? 'Never' : `From ${v}`);
  const own = rules.process?.reviewAt;
  const part = (title: string, rows: ReactNode) => <section><h2>{title}</h2><ul className="lines">{rows}</ul></section>;
  return (
    <>
      {part('Plan', <>{size('pitch', 'A few questions before anything is planned')}{size('spec')}{size('designs')}</>)}
      {part('Design', size('uiBoard'))}
      {part('Build', size('upkeep'))}
      {part('Review', <>
        {size('review', 'Someone who didn’t build it looks for mistakes')}
        <Pick name={EXTRA.reviewAt!} value={own} normal={at ? big(`${at.lines} lines or ${at.files} files`) : 'Never'} options={[...new Set([...BIG, ...(own ? [own] : [])])].map((b) => [b, big(b)])} onPick={(v) => onRules({ ...rules, process: withKey(rules.process, 'reviewAt', v) })} />
      </>)}
      {part('Tests', <>
        {one('reach', 'Tests it looks at', 'All it can reach', [['direct', 'Only right beside it']])}
        {one('cache', 'Tests that passed before', 'Again before shipping', [['all', 'Skipped if nothing changed']])}
      </>)}
    </>
  );
}
