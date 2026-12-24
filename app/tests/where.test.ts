import { describe, expect, it } from 'vitest';
import { opensOn, wasOn } from '../src/renderer/where';

describe('the page a project opens on', () => {
  it('is the project itself the first time, whatever was open in the project before', () => {
    expect(opensOn(wasOn({}, '/a', 'studio'), '/b', false)).toBe('project');
  });
  it('is the board the first time as long as Cairvio isn’t switched on there', () => {
    expect(opensOn({}, '/a', false, false)).toBe('board');
    expect(opensOn({ '/a': 'studio' }, '/a', false, false)).toBe('studio');
  });
  it('is the page the person was on in that project', () => {
    const last = wasOn(wasOn({}, '/a', 'architecture'), '/b', 'studio');
    expect([opensOn(last, '/a', false), opensOn(last, '/b', false)]).toEqual(['architecture', 'studio']);
  });
  it('is never Settings, but the page before it', () => {
    expect(opensOn(wasOn(wasOn({}, '/a', 'storm'), '/a', 'settings'), '/a', false)).toBe('storm');
    expect(opensOn(wasOn({}, '/a', 'settings'), '/a', false)).toBe('project');
  });
  it('is its start as long as that is not finished', () => {
    expect(opensOn({ '/a': 'studio' }, '/a', true)).toBe('start');
    expect(opensOn(wasOn({}, '/a', 'start'), '/a', false)).toBe('project');
  });
});
