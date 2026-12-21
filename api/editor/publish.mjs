import { createHash } from 'node:crypto';

const repository = 'JenPerret-Org/JenniferPerret';
const repoApi = `/repos/${repository}`;
const trackerPath = 'DRAFT-REVIEW-TRACKER.md';
export const sourcePath = (slug) => `src/content/letter/${slug}.md`;
export const draftRevision = (source) => createHash('sha256').update(source).digest('hex');

export class EditorError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function approveTracker(tracker, slug) {
  const lines = tracker.split(/(\r?\n)/);
  const rows = lines.map((line, i) => line.startsWith('|') && line.split('|')[2]?.includes(`](${sourcePath(slug)})`) ? i : -1)
    .filter((i) => i !== -1);
  if (rows.length !== 1) throw new EditorError(409, 'Expected exactly one review tracker row for this letter.');
  const cells = lines[rows[0]].split('|');
  for (const index of [4, 5]) {
    if (!/^\s*\[[ x]\]\s*$/i.test(cells[index] ?? '')) {
      throw new EditorError(409, 'The review tracker row has invalid approval boxes.');
    }
    cells[index] = cells[index].replace(/\[[ x]\]/i, '[x]');
  }
  lines[rows[0]] = cells.join('|');
  return lines.join('');
}

export async function publishDraft(slug, draft, token, fetcher = fetch) {
  if (!token) throw new EditorError(503, 'Publishing is not configured. You can still review drafts here.');

  async function github(path, body, expectedStatus) {
    const response = await fetcher(`https://api.github.com${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === expectedStatus) return null;
    if (!response.ok) throw new Error(`GitHub request failed (${response.status}): ${path}`);
    return response.json();
  }

  async function readSource(path, ref, expectedStatus) {
    const file = await github(`${repoApi}/contents/${path}?ref=${encodeURIComponent(ref)}`, undefined, expectedStatus);
    if (!file) return null;
    if (file.type !== 'file' || file.encoding !== 'base64') throw new Error(`Expected GitHub file: ${path}`);
    return Buffer.from(file.content, 'base64');
  }

  const { object: { sha: base } } = await github(`${repoApi}/git/ref/heads/staging`);
  const letterPath = sourcePath(slug);
  const [letter, tracker] = await Promise.all([readSource(letterPath, base, 404), readSource(trackerPath, base)]);
  if (!letter || draftRevision(letter) !== draft.revision) {
    throw new EditorError(409, 'This letter changed on staging after the preview was built. Review the updated draft after staging redeploys.');
  }
  const approved = approveTracker(tracker.toString('utf8'), slug);
  const branch = `publish/${slug}-${base.slice(0, 12)}`;
  const prQuery = `${repoApi}/pulls?state=open&base=staging&head=${encodeURIComponent(`JenPerret-Org:${branch}`)}`;
  const existing = (await github(prQuery))[0];
  if (existing) return existing.number;

  const created = await github(`${repoApi}/git/refs`, { ref: `refs/heads/${branch}`, sha: base }, 422);
  const head = created?.object.sha ?? (await github(`${repoApi}/git/ref/heads/${branch}`)).object.sha;
  if (head === base) {
    const result = await github('/graphql', {
      query: 'mutation ($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }',
      variables: {
        input: {
          branch: { repositoryNameWithOwner: repository, branchName: branch },
          expectedHeadOid: base,
          message: { headline: `Approve letter: ${slug}`, body: 'Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>' },
          fileChanges: { additions: [
            { path: letterPath, contents: draft.publishedSource },
            { path: trackerPath, contents: Buffer.from(approved).toString('base64') },
          ] },
        },
      },
    });
    if (!result.data?.createCommitOnBranch?.commit.oid) throw new Error('GitHub did not accept the publishing commit.');
  } else {
    // A previous attempt may have committed the files but failed to open the PR.
    const commit = await github(`${repoApi}/commits/${head}`);
    const expected = new Map([[letterPath, draft.publishedSource], [trackerPath, Buffer.from(approved).toString('base64')]]);
    if (commit.parents.length !== 1 || commit.parents[0].sha !== base || commit.files.length !== expected.size ||
      !(await Promise.all(commit.files.map(async ({ filename, status }) =>
        status === 'modified' && expected.has(filename) &&
        (await readSource(filename, head))?.toString('base64') === expected.get(filename)))).every(Boolean)) {
      throw new EditorError(409, 'The publishing branch has unexpected changes. Review it in GitHub before retrying.');
    }
  }

  const pr = await github(`${repoApi}/pulls`, {
    title: `Publish letter: ${slug}`, head: branch, base: 'staging',
    body: `The signed-in author reviewed and approved \`${slug}\` in the staging letter editor.\n\nMerge into staging, verify the letter there, then promote staging to main. No newsletter or social distribution is authorized.`,
  }, 422);
  const number = pr?.number ?? (await github(prQuery))[0]?.number;
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('GitHub did not create a publishing pull request.');
  return number;
}
