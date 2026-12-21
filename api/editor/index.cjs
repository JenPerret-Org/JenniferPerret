const { readFile } = require('node:fs/promises');
const path = require('node:path');

const directory = path.join(__dirname, 'preview');
const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "script-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const escape = (text) => text.replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>:root{color-scheme:light dark}body{max-width:48rem;margin:3rem auto;padding:0 1rem;font:1rem/1.6 system-ui}</style><main><h1>${title}</h1>${body}</main></html>`;

function isEditor(value) {
  try {
    const principal = JSON.parse(Buffer.from(value ?? '', 'base64').toString('utf8'));
    return principal?.identityProvider === 'github' && typeof principal.userId === 'string' &&
      principal.userId.length > 0 && Array.isArray(principal.userRoles) && principal.userRoles.includes('letter_editor');
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
}

function editorHandler({
  loadManifest = async () => JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8')),
  loadPreview = (slug) => readFile(path.join(directory, `${slug}.html`), 'utf8'),
  token = () => process.env.LETTER_EDITOR_GITHUB_TOKEN,
  openPR,
} = {}) {
  return async (context, req) => {
    const { EditorError, publishDraft } = await import('./publish.mjs');
    const reply = (status, body, extraHeaders) => { context.res = { status, body, headers: { ...headers, ...extraHeaders } }; };
    const fail = (status, message) => reply(status, page('Letter editor', `<p>${escape(message)}</p><a href="/api/editor">Back to drafts</a>`));

    if (!isEditor(req.headers['x-ms-client-principal'])) return fail(403, 'Sign in with the GitHub account invited to review letters.');
    const route = req.params.path ?? '';
    const match = /^([a-z0-9]+(?:-[a-z0-9]+)*)(\/publish)?\/?$/.exec(route);
    if (route && !match) return fail(404, 'Draft not found.');
    if (req.method !== (match?.[2] ? 'POST' : 'GET')) return fail(405, 'Method not allowed.');

    try {
      const { origin, drafts } = await loadManifest();
      if (!match) {
        const list = drafts.map(({ slug, title, date }) =>
          `<li><a href="/api/editor/${slug}">${escape(title)}</a> &middot; <time>${escape(date)}</time></li>`).join('');
        return reply(200, page('Letter drafts', '<p>Private site previews. Approving a letter opens a pull request; it does not make the letter public.</p>' +
          (list ? `<ul>${list}</ul>` : '<p>No drafts to review.</p>') + '<a href="/.auth/logout">Sign out</a>'));
      }
      const draft = drafts.find(({ slug }) => slug === match[1]);
      if (!draft) return fail(404, 'Draft not found.');
      if (!match[2]) return reply(200, await loadPreview(draft.slug));
      if (req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site') {
        return fail(403, `Open the editor at ${origin} before approving a draft.`);
      }
      if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded' ||
        typeof req.rawBody !== 'string' || req.rawBody.length > 512) {
        return fail(400, 'Invalid approval form.');
      }
      const form = new URLSearchParams(req.rawBody);
      if (form.get('approve') !== 'yes') return fail(400, 'Confirm that you reviewed and approve the letter.');
      if (form.get('revision') !== draft.revision) return fail(409, 'The draft preview changed. Reopen it and review the new version.');
      const number = await (openPR ?? publishDraft)(draft.slug, draft, token());
      return reply(303, '', { Location: `https://github.com/JenPerret-Org/JenniferPerret/pull/${number}` });
    } catch (error) {
      if (error instanceof EditorError) return fail(error.status, error.message);
      context.log.error(error.message);
      return fail(502, 'The editor could not complete the request. Check GitHub for an existing publishing PR before retrying.');
    }
  };
}

module.exports = editorHandler();
module.exports.editorHandler = editorHandler;
