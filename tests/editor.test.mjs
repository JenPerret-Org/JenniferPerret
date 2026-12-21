import assert from 'node:assert/strict';
import test from 'node:test';
import { editorHandler } from '../api/editor/index.cjs';
import { approveTracker, draftRevision, publishDraft, sourcePath } from '../api/editor/publish.mjs';
import { publishableSource } from '../scripts/build-editor.mjs';

const slug = 'my-letter';
const origin = 'https://staging.jenperret.com';
const source = '---\r\ntitle: My letter\r\ndescription: Summary\r\npubDate: 2026-03-01\r\npillar: ai-general\r\ndraft: true # keep\r\n---\r\nDraft body.\r\n';
const draft = {
  slug, title: '<My letter>', date: '2026-03-01', revision: draftRevision(source),
  publishedSource: Buffer.from(publishableSource(source)).toString('base64'),
};
const row = `| 001 | [My letter](${sourcePath(slug)}) | 2026-03-01 | [ ] | [ ] | Keep notes |`;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64');
const principal = encode({ identityProvider: 'github', userId: 'owner', userRoles: ['authenticated', 'letter_editor'] });

test('editor fails closed and never loads previews for uninvited users', async () => {
  const handler = editorHandler({ loadManifest: () => assert.fail('Read private data without authorization') });
  for (const value of [undefined, 'not valid', encode({ identityProvider: 'github', userId: 'another', userRoles: ['authenticated'] })]) {
    const context = {};
    await handler(context, { method: 'GET', headers: { 'x-ms-client-principal': value }, params: { path: slug } });
    assert.equal(context.res.status, 403);
  }
});

test('editor previews are non-cacheable and approval needs the current revision, consent and same origin', async () => {
  const calls = [];
  const handler = editorHandler({
    loadManifest: async () => ({ origin, drafts: [draft] }),
    loadPreview: async () => '<h1>Draft body</h1>',
    token: () => 'test-only',
    openPR: async (...args) => { calls.push(args); return 42; },
  });
  async function request(overrides = {}) {
    const context = {};
    const { headers, ...rest } = overrides;
    await handler(context, {
      method: 'POST', params: { path: `${slug}/publish` },
      rawBody: `approve=yes&revision=${draft.revision}`,
      headers: { 'x-ms-client-principal': principal, origin, 'content-type': 'application/x-www-form-urlencoded', ...headers },
      ...rest,
    });
    return context.res;
  }
  const listing = await request({ method: 'GET', params: {} });
  assert.match(listing.body, /&lt;My letter&gt;/);
  const preview = await request({ method: 'GET', params: { path: slug } });
  assert.equal(preview.body, '<h1>Draft body</h1>');
  assert.equal(preview.headers['Cache-Control'], 'private, no-store');
  assert.match(preview.headers['Content-Security-Policy'], /script-src 'none'/);
  assert.equal((await request({ method: 'GET' })).status, 405);
  assert.equal((await request({ headers: { origin: 'https://example.com' } })).status, 403);
  assert.equal((await request({ rawBody: `revision=${draft.revision}` })).status, 400);
  assert.equal((await request({ rawBody: 'approve=yes&revision=stale' })).status, 409);
  assert.equal(calls.length, 0);
  const approved = await request();
  assert.equal(approved.status, 303);
  assert.match(approved.headers.Location, /\/pull\/42$/);
  assert.deepEqual(calls, [[slug, draft, 'test-only']]);
});

test('approval preserves Markdown, dates and unrelated tracker rows', () => {
  assert.equal(publishableSource(source), source.replace('draft: true', 'draft: false'));
  const implicit = source.replace('draft: true # keep\r\n', '');
  assert.equal(publishableSource(implicit), implicit.replace('---\r\n', '---\r\ndraft: false\r\n'));
  const other = row.replace(slug, 'other-letter');
  const tracker = `${row}\r\n${other}\r\n`;
  assert.equal(approveTracker(tracker, slug), tracker.replace(row, row.replaceAll('[ ]', '[x]')));
  assert.throws(() => approveTracker(`${row}\n${row}`, slug), /exactly one/);
});

test('publishing commits only the chosen letter and tracker to a PR branch, and rejects changed source', async () => {
  const base = 'a'.repeat(40);
  const writes = [];
  async function simulate(currentSource) {
    return publishDraft(slug, draft, 'test-only', async (url, options) => {
      const { pathname } = new URL(url);
      if (options.method === 'POST') writes.push([pathname, JSON.parse(options.body)]);
      if (pathname.endsWith('/git/ref/heads/staging') || pathname.endsWith('/git/refs')) {
        return Response.json({ object: { sha: base } });
      }
      if (pathname.includes('/contents/')) {
        const content = Buffer.from(pathname.endsWith('.md') && pathname.includes('/letter/') ? currentSource : row).toString('base64');
        return Response.json({ type: 'file', encoding: 'base64', content });
      }
      if (pathname === '/graphql') return Response.json({ data: { createCommitOnBranch: { commit: { oid: 'approved' } } } });
      if (pathname.endsWith('/pulls')) return Response.json(options.method === 'GET' ? [] : { number: 42 });
      assert.fail(`Unexpected GitHub request: ${pathname}`);
    });
  }
  await assert.rejects(simulate(source + 'New paragraph'), /letter changed/);
  assert.equal(writes.length, 0);
  assert.equal(await simulate(source), 42);
  const [{ ref }, { variables: { input } }, pr] = writes.map(([, body]) => body);
  assert.equal(ref, `refs/heads/${pr.head}`);
  assert.match(pr.head, /^publish\//);
  assert.equal(pr.base, 'staging');
  assert.equal(input.expectedHeadOid, base);
  assert.deepEqual(input.fileChanges.additions.map(({ path }) => path), [sourcePath(slug), 'DRAFT-REVIEW-TRACKER.md']);
});
