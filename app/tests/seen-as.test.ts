import { expect, it } from 'vitest';
import { readChecks } from '../src/engine/report';
import { gateOf } from '../src/shared/flow';
import { seenAs } from '../src/shared/seen-as';
import type { SessionView } from '../src/shared/types';

it('never calls fine or switched off what a check didn’t look at', () => {
  const checks = readChecks([
    'ok   tests (2.1s)', 'ok   licences (0.1s) - every data file is allowed; 9 models, pictures or sounds not checked', "off  functions (not checked) - Cairvio can't read the code of a Godot game for this",
    'off  map (set to off)', 'ok   gate (0.1s) - passed on exactly these files: not checked again',
    'ok   audit (0.0s) - skipped: offline', 'ok   quality (0.0s) - not reached by this change',
  ].join('\n'));
  expect(checks.map((c) => [c.label, seenAs(c)])).toEqual([['Tests', 'ok'], ['Licences', 'part'], ['Functions stay short', 'unread'], ['File map is current', 'off'], ['gate', 'ok'], ['Safe packages', 'skipped'], ['Quality score', 'skipped']]);
  const gate = gateOf({ items: [{ id: 'c', kind: 'checks', checks }] } as unknown as SessionView);
  expect([gate.fine.length, gate.part.length, gate.unread.length, gate.off]).toEqual([2, 1, 1, 1]);
});
