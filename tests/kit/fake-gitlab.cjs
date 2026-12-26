// A GitLab of one project, as far as a merge request needs it, over a bare git repository. It stands in for `glab` (its arguments are
// glab's), and as a server (node fake-gitlab.cjs --serve PORT) the real glab can talk to it. State is in $GITLAB_STATE.
const fs = require('fs'), { execFileSync } = require('child_process');
const file = process.env.GITLAB_STATE, repo = process.env.ORIGIN;
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { mr: null, calls: [] }; } };

function answer(method, url, body) {
  const s = read(), { pathname, searchParams } = new URL(url, 'http://x'), ok = (json, status = 200) => ({ status, json });
  s.calls.push({ method, path: pathname + (searchParams.size ? `?${searchParams}` : ''), body });
  const done = (r) => { fs.writeFileSync(file, JSON.stringify(s)); return r; };
  const at = /\/projects\/([^/]+)\/(.*)$/.exec(pathname);
  if (!at || decodeURIComponent(at[1]) !== 'studio/games/hopper') return done(ok({ message: '404 Project Not Found' }, 404));
  const head = s.mr && s.mr.state === 'opened' ? git('rev-parse', s.mr.source_branch) : s.mr?.sha;
  const shown = () => ({ ...s.mr, sha: head, head_pipeline: s.pipeline ? { sha: s.pipelineSha ?? head, ref: s.mr.source_branch, status: s.pipeline } : null, detailed_merge_status: s.status ?? 'mergeable' });
  if (at[2].startsWith('protected_branches/')) return done(s.guard ? ok(s.guard) : ok({ message: '404 Not found' }, 404));
  if (at[2] === 'merge_requests' && method === 'GET') return done(ok(s.mr && s.mr.state === 'opened' && s.mr.source_branch === searchParams.get('source_branch') ? [shown()] : []));
  if (at[2] === 'merge_requests') {
    s.mr = { iid: 7, state: 'opened', draft: false, source_project_id: 3, target_project_id: 3, author: { username: 'maker' }, web_url: 'https://gitlab.com/studio/games/hopper/-/merge_requests/7', ...body };
    return done(ok(shown(), 201));
  }
  const what = at[2].replace('merge_requests/7', '');
  if (what === '' && method === 'GET') return done(ok(shown()));
  if (what === '') { Object.assign(s.mr, body); return done(ok(shown())); }
  if (what === '/approvals') return done(ok({ approved: true, approved_by: s.approved ?? [] }));
  if (what === '/versions') return done(ok([{ id: 1, head_commit_sha: head, created_at: '2026-12-26T10:00:00.000Z' }]));
  if (what === '/merge') {
    if (body.sha !== head) return done(ok({ message: 'SHA does not match HEAD of source branch' }, 409));
    if (s.refuse) return done(ok({ message: '405 Method Not Allowed' }, 405));
    const squash = git('commit-tree', `${head}^{tree}`, '-p', 'main', '-m', 'squashed'), merge = s.fast ? null : git('commit-tree', `${head}^{tree}`, '-p', 'main', '-p', squash, '-m', 'merged');
    git('update-ref', 'refs/heads/main', merge ?? squash);
    Object.assign(s.mr, { state: 'merged', sha: head, squash_commit_sha: squash, merge_commit_sha: merge });
    return done(ok(shown()));
  }
  return done(ok({ message: 'not known here' }, 404));
}

if (process.argv[2] === '--serve') {
  require('http').createServer((q, r) => {
    let text = '';
    q.on('data', (d) => { text += d; }).on('end', () => { const { status, json } = answer(q.method, q.url, text ? JSON.parse(text) : undefined); r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify(json)); });
  }).listen(Number(process.argv[3]), '127.0.0.1', () => console.log('ready'));
} else {
  const a = process.argv.slice(2), after = (f) => a[a.indexOf(f) + 1];
  if (a[0] !== 'api' || after('--hostname') !== 'gitlab.com') process.exit(2);
  const input = a.includes('--input') ? JSON.parse(fs.readFileSync(0, 'utf8')) : undefined;
  const { status, json } = answer(a.includes('-X') ? after('-X') : 'GET', `/api/v4/${a.find((x) => x.startsWith('projects/'))}`, input);
  console.log(JSON.stringify(json));
  if (status >= 400) { console.error(`glab: ${json.message} (HTTP ${status})`); process.exit(1); }
}
