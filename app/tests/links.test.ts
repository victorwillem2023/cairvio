import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { marked } from 'marked';
import { describe, expect, it } from 'vitest';
import { iconHtml } from '../src/renderer/Icon';
import { clean, ICONS } from '../src/renderer/Markdown';
import { faceOf, isSafeHref, LOCAL, type LinkFace, type LinkKind } from '../src/shared/links';

it.each<[string, string, LinkFace]>([
  // local preview app & general web links
  ['http://127.0.0.1:4100/', 'http://127.0.0.1:4100/', { kind: 'app', name: 'Your app' }],
  ['http://localhost:4100/routes', 'http://localhost:4100/routes', { kind: 'app', name: 'Your app', at: '/routes' }],
  ['http://localhost:4100/routes', 'the routes', { kind: 'app', name: 'the routes' }],
  ['http://[::1]:3000/map', '', { kind: 'app', name: 'Your app', at: '/map' }],
  ['https://www.example.com/a/b?c=d', 'https://www.example.com/a/b?c=d', { kind: 'web', name: 'example.com' }],
  ['https://example.com/a', 'their guide', { kind: 'web', name: 'their guide', at: 'example.com' }],
  // a stray % used to break the whole window, also halfway a word that is still being written
  ['https://shop.example/50%off', '', { kind: 'web', name: 'shop.example' }],
  ['http://localhost:4100/Caf%C3', '', { kind: 'app', name: 'Your app', at: '/Caf%C3' }],
  ['../STACK.md', 'The stack', { kind: 'page', name: 'The stack' }],
])('gives %s a face', (href, words, face) => { expect(faceOf(href, words)).toEqual(face); });

describe('GitHub rich links', () => {
  it.each<[string, string, LinkFace]>([
    // pull requests (bare URL, shorthand labels, sub-tabs, anchors, custom labels)
    ['https://github.com/me/bikes/pull/12', 'https://github.com/me/bikes/pull/12', { kind: 'pr', name: 'bikes#12', hint: 'Pull request #12 · me/bikes' }],
    ['https://github.com/victor/cairvio/pull/6', '#6', { kind: 'pr', name: 'cairvio#6', hint: 'Pull request #6 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/pull/6', 'PR #6', { kind: 'pr', name: 'cairvio#6', hint: 'Pull request #6 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/pull/6', 'pull request #6', { kind: 'pr', name: 'cairvio#6', hint: 'Pull request #6 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/pull/6/files', '', { kind: 'pr', name: 'cairvio#6', hint: 'Pull request #6 (files) · victor/cairvio' }],
    ['https://github.com/victor/cairvio/pull/6/commits', '', { kind: 'pr', name: 'cairvio#6', hint: 'Pull request #6 (commits) · victor/cairvio' }],
    ['https://github.com/victor/cairvio/pull/6#discussion_r9988', '', { kind: 'pr', name: 'cairvio#6', hint: 'Pull request #6 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/pull/6', 'Fix link pills', { kind: 'pr', name: 'Fix link pills', at: 'cairvio#6', hint: 'Pull request #6 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/pulls', '', { kind: 'pr', name: 'Pull requests', at: 'cairvio', hint: 'Pull requests · victor/cairvio' }],
    // issues & discussions
    ['https://github.com/me/bikes/issues/7', '', { kind: 'issue', name: 'bikes#7', hint: 'Issue #7 · me/bikes' }],
    ['https://github.com/victor/cairvio/issues/42', 'issue #42', { kind: 'issue', name: 'cairvio#42', hint: 'Issue #42 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/issues/42', 'Login crash', { kind: 'issue', name: 'Login crash', at: 'cairvio#42', hint: 'Issue #42 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/discussions/12', '#12', { kind: 'discussion', name: 'cairvio#12', hint: 'Discussion #12 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/discussions/12', 'Roadmap chat', { kind: 'discussion', name: 'Roadmap chat', at: 'cairvio#12', hint: 'Discussion #12 · victor/cairvio' }],
    // commits
    ['https://github.com/victor/cairvio/commit/8319afd8deadbeef1234', '', { kind: 'commit', name: '8319afd', at: 'cairvio', hint: 'Commit 8319afd · victor/cairvio' }],
    ['https://github.com/victor/cairvio/commit/8319afd8deadbeef1234', '8319afd8deadbeef1234', { kind: 'commit', name: '8319afd', at: 'cairvio', hint: 'Commit 8319afd · victor/cairvio' }],
    ['https://github.com/victor/cairvio/commit/8319afd8deadbeef1234', 'Merge 6.11', { kind: 'commit', name: 'Merge 6.11', at: 'cairvio@8319afd', hint: 'Commit 8319afd · victor/cairvio' }],
    // releases & tags
    ['https://github.com/victor/cairvio/releases/tag/v6.11.0', '', { kind: 'release', name: 'v6.11.0', at: 'cairvio', hint: 'Release v6.11.0 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/releases', '', { kind: 'release', name: 'Releases', at: 'cairvio', hint: 'Releases · victor/cairvio' }],
    ['https://github.com/victor/cairvio/releases/latest', '', { kind: 'release', name: 'Latest release', at: 'cairvio', hint: 'Latest release · victor/cairvio' }],
    // actions & workflow runs
    ['https://github.com/victor/cairvio/actions/runs/12345', '', { kind: 'checks', name: 'Run #12345', at: 'cairvio', hint: 'Workflow run #12345 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/actions/runs/12345/job/999', 'run 12345', { kind: 'checks', name: 'Run #12345', at: 'cairvio', hint: 'Workflow run #12345 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/actions', '', { kind: 'checks', name: 'Checks', at: 'cairvio', hint: 'Actions · victor/cairvio' }],
    ['https://github.com/victor/cairvio/actions/workflows/ci.yml', '', { kind: 'checks', name: 'ci.yml', at: 'cairvio', hint: 'Workflow ci.yml · victor/cairvio' }],
    // compare / diff
    ['https://github.com/victor/cairvio/compare/main...release-6.11.0', '', { kind: 'diff', name: 'main…release-6.11.0', at: 'cairvio', hint: 'Compare main…release-6.11.0 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/compare/8319afd8deadbeef...9420bce1feedface', '', { kind: 'diff', name: '8319afd…9420bce', at: 'cairvio', hint: 'Compare 8319afd…9420bce · victor/cairvio' }],
    // code files & folders with line ranges
    ['https://github.com/victor/cairvio/blob/main/app/src/shared/links.ts#L10-L20', '', { kind: 'file', name: 'links.ts:10-20', at: 'cairvio', hint: 'app/src/shared/links.ts:10-20 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/blob/main/README.md#L5', '', { kind: 'file', name: 'README.md:5', at: 'cairvio', hint: 'README.md:5 · victor/cairvio' }],
    ['https://github.com/victor/cairvio/tree/main/app/src/renderer', '', { kind: 'file', name: 'renderer', at: 'cairvio', hint: 'app/src/renderer · victor/cairvio' }],
    ['https://github.com/victor/cairvio/tree/rich-links', '', { kind: 'repo', name: 'victor/cairvio', at: 'rich-links', hint: 'Branch rich-links · victor/cairvio' }],
    // repo root & non-repo GitHub pages
    ['https://github.com/victor/cairvio', '', { kind: 'repo', name: 'victor/cairvio', hint: 'Repository · victor/cairvio' }],
    ['https://www.github.com/victor/cairvio/', 'Cairvio home', { kind: 'repo', name: 'Cairvio home', at: 'victor/cairvio', hint: 'Repository · victor/cairvio' }],
    ['https://github.com/settings/profile', '', { kind: 'web', name: 'github.com' }],
    ['https://github.com/orgs/google', '', { kind: 'web', name: 'github.com' }],
  ])('formats %s (%s)', (href, words, expected) => {
    expect(faceOf(href, words)).toEqual(expected);
  });
});

describe('GitLab rich links (gitlab.com and self-hosted /-/)', () => {
  it.each<[string, string, LinkFace]>([
    ['https://gitlab.com/team/cairvio/-/merge_requests/6', '', { kind: 'pr', name: 'cairvio!6', hint: 'Merge request !6 · team/cairvio' }],
    ['https://gitlab.com/team/cairvio/-/merge_requests/6', 'MR !6', { kind: 'pr', name: 'cairvio!6', hint: 'Merge request !6 · team/cairvio' }],
    ['https://gitlab.com/team/sub/cairvio/-/merge_requests/6/diffs#note_10', '', { kind: 'pr', name: 'cairvio!6', hint: 'Merge request !6 (diffs) · team/sub/cairvio' }],
    ['https://gitlab.com/team/cairvio/merge_requests/6', '', { kind: 'pr', name: 'cairvio!6', hint: 'Merge request !6 · team/cairvio' }],
    ['https://git.company.internal/platform/cairvio/-/merge_requests/6', 'https://git.company.internal/platform/cairvio/-/merge_requests/6', { kind: 'pr', name: 'cairvio!6', hint: 'Merge request !6 · platform/cairvio' }],
    ['https://git.company.internal/platform/cairvio/-/merge_requests/6', 'Fix deploy', { kind: 'pr', name: 'Fix deploy', at: 'cairvio!6', hint: 'Merge request !6 · platform/cairvio' }],
    ['https://git.company.internal/platform/cairvio/-/issues/42', '', { kind: 'issue', name: 'cairvio#42', hint: 'Issue #42 · platform/cairvio' }],
    ['https://gitlab.com/team/cairvio/-/commit/8319afd8deadbeef', '', { kind: 'commit', name: '8319afd', at: 'cairvio', hint: 'Commit 8319afd · team/cairvio' }],
    ['https://gitlab.com/team/cairvio/-/pipelines/777', '', { kind: 'checks', name: 'Pipeline #777', at: 'cairvio', hint: 'Pipeline #777 · team/cairvio' }],
    ['https://gitlab.com/team/cairvio/-/releases/v1.0.0', '', { kind: 'release', name: 'v1.0.0', at: 'cairvio', hint: 'Release v1.0.0 · team/cairvio' }],
    ['https://gitlab.com/team/cairvio/-/compare/main...feat', '', { kind: 'diff', name: 'main…feat', at: 'cairvio', hint: 'Compare main…feat · team/cairvio' }],
    ['https://gitlab.com/team/cairvio/-/blob/main/src/app.ts#L10-20', '', { kind: 'file', name: 'app.ts:10-20', at: 'cairvio', hint: 'src/app.ts:10-20 · team/cairvio' }],
    ['https://gitlab.com/team/cairvio', '', { kind: 'repo', name: 'team/cairvio', hint: 'Repository · team/cairvio' }],
    ['https://gitlab.com/groups/team/-/issues', '', { kind: 'web', name: 'gitlab.com' }],
    ['https://git.company.internal/groups/team/-/issues', '', { kind: 'web', name: 'git.company.internal' }],
  ])('formats %s (%s)', (href, words, expected) => {
    expect(faceOf(href, words)).toEqual(expected);
  });
});

describe('docs, file pages, and line anchors', () => {
  it.each<[string, string, LinkFace]>([
    ['notes.md#L10-L20', '', { kind: 'page', name: 'notes.md:10-20' }],
    ['notes.md#L10-L20', 'notes.md', { kind: 'page', name: 'notes.md:10-20' }],
    ['docs/notes.md#L10-L20', 'docs/notes.md#L10-L20', { kind: 'page', name: 'notes.md:10-20', hint: 'docs/notes.md:10-20' }],
    ['docs/notes.md#L10-L20', 'Design note', { kind: 'page', name: 'Design note', at: 'notes.md:10-20', hint: 'docs/notes.md:10-20' }],
    ['app/src/shared/links.ts#L5-L12', '', { kind: 'file', name: 'links.ts:5-12', hint: 'app/src/shared/links.ts:5-12' }],
    ['docs/notes.md', '', { kind: 'page', name: 'notes.md', hint: 'docs/notes.md' }],
    ['docs/notes.md', 'notes.md', { kind: 'page', name: 'notes.md', hint: 'docs/notes.md' }],
    ['app/src/shared/links.ts', 'links.ts', { kind: 'file', name: 'links.ts', hint: 'app/src/shared/links.ts' }],
  ])('formats %s (%s)', (href, words, expected) => {
    expect(faceOf(href, words)).toEqual(expected);
  });
});

it('stays idempotent when hover re-reads a rendered pill label', () => {
  const urls = [
    'https://github.com/victor/cairvio/pull/6',
    'https://github.com/victor/cairvio/issues/42',
    'https://github.com/victor/cairvio/discussions/12',
    'https://github.com/victor/cairvio/commit/8319afd8deadbeef',
    'https://github.com/victor/cairvio/releases/tag/v6.11.0',
    'https://github.com/victor/cairvio/actions/runs/12345',
    'https://github.com/victor/cairvio/compare/main...release-6.11.0',
    'https://github.com/victor/cairvio/blob/main/app/src/shared/links.ts#L10-L20',
    'https://github.com/victor/cairvio',
    'https://gitlab.com/team/cairvio/-/merge_requests/6',
    'docs/notes.md#L10-L20',
    'docs/notes.md',
    'app/src/shared/links.ts',
  ];
  for (const href of urls) {
    const first = faceOf(href, '');
    expect(faceOf(href, first.name)).toEqual(first);
  }
});

it('autolinks bare GitHub and GitLab URLs in markdown into rich pill faces', () => {
  const md = 'Opened https://github.com/victor/cairvio/pull/6 and https://gitlab.com/team/cairvio/-/merge_requests/9, not `https://github.com/victor/cairvio/pull/99`.';
  const raw = marked.parse(md, { async: false, breaks: true }) as string;
  const links = [...raw.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)];
  expect(links).toHaveLength(2);
  expect(links.map(([, href, text]) => faceOf(href!, text!))).toEqual([
    { kind: 'pr', name: 'cairvio#6', hint: 'Pull request #6 · victor/cairvio' },
    { kind: 'pr', name: 'cairvio!9', hint: 'Merge request !9 · team/cairvio' },
  ]);
  for (const [, href] of links) expect(clean(false).ALLOWED_URI_REGEXP.test(href!)).toBe(true);
});

it('maps every LinkKind to a valid inline SVG icon', () => {
  const kinds: LinkKind[] = ['pr', 'issue', 'discussion', 'commit', 'release', 'checks', 'diff', 'file', 'repo', 'app', 'page', 'web'];
  for (const kind of kinds) {
    const svg = iconHtml(ICONS[kind]);
    expect(svg, kind).toMatch(/^<svg aria-hidden="true"[^>]+><path d="M[^"]+"\/><\/svg>$/);
  }
});

describe('safety and malformed URLs', () => {
  const UNSAFE = [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'http://evil.example/phish',
    'http://localhost:80@evil.com/phish',
    'http://127.0.0.1:@evil.com/',
    'http://localhost@evil.com/',
    'http://[::1]:80@evil.com/',
    'https://github.com@evil.com/phish',
    'https://user:pass@evil.com/',
    '//evil.example/phish',
    '/\\evil.example/phish',
    '\\/evil.example/phish',
    '\\\\evil.example/phish',
  ];

  it('blocks unsafe URIs in LOCAL, allowlists, and DOMPurify URI policy', () => {
    const chatRe = clean(false).ALLOWED_URI_REGEXP;
    const docsRe = clean(true).ALLOWED_URI_REGEXP;
    for (const uri of UNSAFE) {
      expect(LOCAL.test(uri), uri).toBe(false);
      expect(isSafeHref(uri, false), uri).toBe(false);
      expect(isSafeHref(uri, true), uri).toBe(false);
      expect(chatRe.test(uri), uri).toBe(false);
      expect(docsRe.test(uri), uri).toBe(false);
    }
    expect(isSafeHref('https://github.com/victor/cairvio/pull/6', false)).toBe(true);
    expect(isSafeHref('https://github.com/victor/cairvio/blob/main/@scope/pkg.ts', false)).toBe(true);
    expect(chatRe.test('https://github.com/victor/cairvio/blob/main/@scope/pkg.ts')).toBe(true);
    expect(isSafeHref('http://localhost:4100/routes', false)).toBe(true);
    expect(LOCAL.test('http://localhost:4100/routes')).toBe(true);
    expect(LOCAL.test('http://127.0.0.1')).toBe(true);
    expect(isSafeHref('../STACK.md', false)).toBe(false);
    expect(isSafeHref('../STACK.md', true)).toBe(true);
    expect(docsRe.test('../STACK.md')).toBe(true);
    expect(chatRe.test('../STACK.md')).toBe(false);
  });

  it('never throws on malformed URLs and never echoes unsafe schemes', () => {
    expect(faceOf('http://[bad', '')).toEqual({ kind: 'page', name: 'http://[bad' });
    expect(faceOf('', '')).toEqual({ kind: 'page', name: '' });
    expect(faceOf('javascript:alert(1)', 'javascript:alert(1)')).toEqual({ kind: 'web', name: '' });
    expect(faceOf('data:text/html,hi', 'data:text/html,hi')).toEqual({ kind: 'web', name: '' });
  });

  it('styles hover/focus for all tinted pill kinds and truncates long peek notes', () => {
    const css = readFileSync(join(__dirname, '../src/renderer/styles.css'), 'utf8');
    expect(css).toMatch(/\.md a:is\(\.pr, \.issue, \.discussion, \.commit, \.release, \.checks, \.diff, \.file\):is\(:hover, :focus-visible\)/);
    expect(css).toMatch(/\.peek > p span \{[^}]*min-width:\s*0;[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;/);
  });
});
