import { describe, expect, test } from 'vitest';
import { noteLeft, noteStep, returnAfterPrompt, startReturn, type Place } from '../src/renderer/drawn-return';
import { placeNow } from '../src/renderer/goes-to';

const settle = async () => undefined;

describe('returning to the previous page after adding a drawing to the prompt', () => {
  test('goes back to the page they came from after go + drawing to prompt, and drops the intermediate “This is …” line', async () => {
    const visited: string[] = [];
    const studio: Place = { id: 'studio', go: () => visited.push('studio') };
    const project: Place = { id: 'project', go: () => visited.push('project') };

    const note = startReturn(studio);
    const says: string[] = [];
    says.push('This is “Project”');
    noteStep(note, { do: 'go', to: 'project' }, 'This is “Project”');
    says.push('It waits in your prompt for this project, until you send it');
    noteStep(note, { do: 'drawing', on: 'mark 1', to: 'prompt' }, 'It waits in your prompt for this project, until you send it');

    expect(await returnAfterPrompt(note, project, says, settle)).toBe(true);
    expect(visited).toEqual(['studio']);
    expect(says).toEqual(['It waits in your prompt for this project, until you send it']);
  });

  test('goes back after drawing from another page and adding it to the prompt (MAPS jump)', async () => {
    const visited: string[] = [];
    const board: Place = { id: 'board', go: () => visited.push('board') };
    const project: Place = { id: 'project', go: () => visited.push('project') };

    const note = startReturn(board);
    const says = ['Drew a boat on the map', 'It waits in your prompt for this project, until you send it'];
    noteLeft(note);
    noteStep(note, { do: 'draw', text: 'boat' }, says[0]!);
    noteStep(note, { do: 'drawing', on: 'mark 2', to: 'prompt' }, says[1]!);

    expect(await returnAfterPrompt(note, project, says, settle)).toBe(true);
    expect(visited).toEqual(['board']);
    expect(says).toEqual(['Drew a boat on the map', 'It waits in your prompt for this project, until you send it']);
  });

  test('does not yank back if the user started on the map and manually clicked away while promptDrawn ran', async () => {
    const visited: string[] = [];
    const project: Place = { id: 'project', go: () => visited.push('project') };
    const studio: Place = { id: 'studio', go: () => visited.push('studio') };

    const note = startReturn(project);
    const says = ['It waits in your prompt for this project, until you send it'];
    noteStep(note, { do: 'drawing', on: 'mark 1', to: 'prompt' }, says[0]!);

    // User manually clicked to Studio while promptDrawn was running
    expect(await returnAfterPrompt(note, studio, says, settle)).toBe(false);
    expect(visited).toEqual([]);
  });

  test('does not yank back if the user manually navigated away from the map while promptDrawn ran', async () => {
    const visited: string[] = [];
    const board: Place = { id: 'board', go: () => visited.push('board') };
    const studio: Place = { id: 'studio', go: () => visited.push('studio') };

    const note = startReturn(board);
    const says = ['This is “Project”', 'It waits in your prompt for this project, until you send it'];
    noteStep(note, { do: 'go', to: 'project' }, says[0]!);
    noteStep(note, { do: 'drawing', on: 'mark 1', to: 'prompt' }, says[1]!);

    // User manually clicked to Studio before promptDrawn finished
    expect(await returnAfterPrompt(note, studio, says, settle)).toBe(false);
    expect(visited).toEqual([]);
  });

  test('does not yank back when the sentence itself never jumped to the map', async () => {
    const visited: string[] = [];
    const board: Place = { id: 'board', go: () => visited.push('board') };
    const project: Place = { id: 'project', go: () => visited.push('project') };

    const note = startReturn(board);
    const says = ['It waits in your prompt for this project, until you send it'];
    noteStep(note, { do: 'drawing', on: 'mark 1', to: 'prompt' }, says[0]!);

    expect(await returnAfterPrompt(note, project, says, settle)).toBe(false);
    expect(visited).toEqual([]);
  });

  test('stays on the map when they started on the map already', async () => {
    const visited: string[] = [];
    const project: Place = { id: 'project', go: () => visited.push('project') };

    const note = startReturn(project);
    const says = ['It waits in your prompt for this project, until you send it'];
    noteStep(note, { do: 'drawing', on: 'mark 1', to: 'prompt' }, says[0]!);

    expect(await returnAfterPrompt(note, project, says, settle)).toBe(false);
    expect(visited).toEqual([]);
  });

  test('stays where they asked to go when a later go follows adding to the prompt', async () => {
    const visited: string[] = [];
    const board: Place = { id: 'board', go: () => visited.push('board') };
    const settings: Place = { id: 'settings general', go: () => visited.push('settings') };

    const note = startReturn(board);
    const says = ['It waits in your prompt for this project, until you send it', 'This is “Settings”'];
    noteStep(note, { do: 'drawing', on: 'mark 1', to: 'prompt' }, says[0]!);
    noteStep(note, { do: 'go', to: 'settings general' }, says[1]!);

    expect(await returnAfterPrompt(note, settings, says, settle)).toBe(false);
    expect(visited).toEqual([]);
  });

  test('does not jump back for other drawing actions like save or page', async () => {
    const visited: string[] = [];
    const board: Place = { id: 'board', go: () => visited.push('board') };
    const project: Place = { id: 'project', go: () => visited.push('project') };

    const note = startReturn(board);
    const says = ['This is “Project”', 'Saved in your project'];
    noteStep(note, { do: 'go', to: 'project' }, says[0]!);
    noteStep(note, { do: 'drawing', on: 'mark 1', to: 'save' }, says[1]!);

    expect(await returnAfterPrompt(note, project, says, settle)).toBe(false);
    expect(visited).toEqual([]);
    expect(says).toEqual(['This is “Project”', 'Saved in your project']);
  });

  test('placeNow captures sessions, settings subpages, and regular pages', () => {
    const went: string[] = [];
    const onPlace = (to: string) => went.push(`place:${to}`);
    const onSettings = (p: string) => went.push(`settings:${p}`);
    const onSession = (id: string) => went.push(`session:${id}`);

    const s = placeNow({ openId: 's1', place: 'board', settingsAt: 'general', onPlace, onSettings, onSession });
    expect(s.id).toBe('session s1');
    s.go();

    const tab = placeNow({ openId: null, place: 'settings', settingsAt: 'checks', onPlace, onSettings, onSession });
    expect(tab.id).toBe('settings checks');
    tab.go();

    const page = placeNow({ openId: null, place: 'studio', settingsAt: 'general', onPlace, onSettings, onSession });
    expect(page.id).toBe('studio');
    page.go();

    expect(went).toEqual(['session:s1', 'settings:checks', 'place:studio']);
  });
});
