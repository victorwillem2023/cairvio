import { expect, test, vi } from 'vitest';
import type { PermissionResult } from '@anthropic-ai/claude-agent-sdk';
import { confirming, yesTo } from '../src/engine/confirming';

const tick = { type: 'object', properties: { confirm: { type: 'boolean', description: 'Allow the project to launch' } } };
const { signal } = new AbortController();

test('a tool that asks for a yes gets the person’s answer, in the shape it asked for', async () => {
  const may = vi.fn(async (): Promise<PermissionResult> => ({ behavior: 'allow' }));
  const ask = confirming(may), request = { serverName: 'godot', message: 'run_project wants to launch a Godot project.', mode: 'form' as const, requestedSchema: tick };
  expect(await ask(request, { signal } as never)).toEqual({ action: 'accept', content: { confirm: true } });
  expect(may).toHaveBeenCalledWith('mcp__godot', { why: 'Allow the project to launch', asks: 'run_project wants to launch a Godot project.' }, signal);
  may.mockResolvedValueOnce({ behavior: 'deny', message: 'no' });
  expect(await ask(request, { signal } as never)).toEqual({ action: 'decline' });
});

test('what a yes doesn’t answer is refused without a question', async () => {
  const may = vi.fn(async (): Promise<PermissionResult> => ({ behavior: 'allow' }));
  for (const other of [{ mode: 'url' as const, url: 'https://x.y' }, { requestedSchema: { properties: { name: { type: 'string' } } } }, { requestedSchema: { properties: { a: { type: 'boolean' }, b: { type: 'boolean' } } } }]) {
    expect(await confirming(may)({ serverName: 's', message: 'm', ...other }, { signal } as never)).toEqual({ action: 'decline' });
  }
  expect(may).not.toHaveBeenCalled();
  expect(yesTo('form', undefined)).toEqual({});
});
