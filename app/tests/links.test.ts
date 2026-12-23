import { expect, it } from 'vitest';
import { faceOf } from '../src/shared/links';

it.each([
  ['http://127.0.0.1:4100/', 'http://127.0.0.1:4100/', { kind: 'app', name: 'Your app' }],
  ['http://localhost:4100/routes', 'http://localhost:4100/routes', { kind: 'app', name: 'Your app', at: '/routes' }],
  ['http://localhost:4100/routes', 'the routes', { kind: 'app', name: 'the routes' }],
  ['https://github.com/me/bikes/pull/12', 'https://github.com/me/bikes/pull/12', { kind: 'work', name: 'Pull request 12', at: 'bikes' }],
  ['https://github.com/me/bikes/issues/7', '', { kind: 'work', name: 'Card 7', at: 'bikes' }],
  ['https://www.example.com/a/b?c=d', 'https://www.example.com/a/b?c=d', { kind: 'web', name: 'example.com' }],
  ['https://example.com/a', 'their guide', { kind: 'web', name: 'their guide', at: 'example.com' }],
  // a stray % used to break the whole window, also halfway a word that is still being written
  ['https://shop.example/50%off', '', { kind: 'web', name: 'shop.example' }],
  ['http://localhost:4100/Caf%C3', '', { kind: 'app', name: 'Your app', at: '/Caf%C3' }],
  ['../STACK.md', 'The stack', { kind: 'page', name: 'The stack' }],
])('gives %s a face', (href, words, face) => { expect(faceOf(href, words)).toEqual(face); });
