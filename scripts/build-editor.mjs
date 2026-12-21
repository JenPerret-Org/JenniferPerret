import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isScalar, parseDocument } from 'yaml';
import { draftRevision, sourcePath } from '../api/editor/publish.mjs';
import { getBrand } from '../src/lib/brand-config.mjs';
import { isMain } from './cli.mjs';
import { parseLetter, readLetters } from './content.mjs';

export function publishableSource(source) {
  const parsed = parseLetter(source);
  assert(parsed.data.draft, 'Only drafts can be approved in the editor');
  const header = /^(\uFEFF?---\r?\n)([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  const flag = parseDocument(header[2]).get('draft', true);
  const opening = header[1].length;
  const newline = header[1].endsWith('\r\n') ? '\r\n' : '\n';
  let published;
  if (flag === undefined) {
    published = `${source.slice(0, opening)}draft: false${newline}${source.slice(opening)}`;
  } else {
    assert(isScalar(flag) && flag.value === true && flag.range, 'Expected a literal draft flag');
    const [start, end] = flag.range;
    published = `${source.slice(0, opening + start)}false${source.slice(opening + end)}`;
  }
  assert.deepEqual(parseLetter(published), { ...parsed, data: { ...parsed.data, draft: false } });
  return published;
}

async function buildEditor() {
  const brand = getBrand();
  assert.equal(brand.environment, 'staging', 'The letter editor can only be packaged for staging.');
  const drafts = (await readLetters()).filter(({ data }) => data.draft)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf() || a.id.localeCompare(b.id));
  const manifest = await Promise.all(drafts.map(async ({ id, data }) => {
    const source = await readFile(sourcePath(id));
    return {
      slug: id, title: data.title, date: data.pubDate.toISOString().slice(0, 10),
      revision: draftRevision(source),
      publishedSource: Buffer.from(publishableSource(source.toString('utf8'))).toString('base64'),
    };
  }));
  const revisions = Object.fromEntries(manifest.map(({ slug, revision }) => [slug, revision]));
  const temp = await mkdtemp(path.join(tmpdir(), 'letter-editor-'));
  try {
    execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', temp], {
      env: { ...process.env, EDITOR_PREVIEW_REVISIONS: JSON.stringify(revisions) },
      stdio: 'inherit',
    });
    const output = '.editor-api';
    const preview = path.join(output, 'editor', 'preview');
    await rm(output, { recursive: true, force: true });
    await mkdir(preview, { recursive: true });
    for (const file of ['host.json', 'editor/function.json', 'editor/index.cjs', 'editor/publish.mjs']) {
      await copyFile(path.join('api', file), path.join(output, file));
    }

    for (const { slug, revision } of manifest) {
      const html = await readFile(path.join(temp, 'letter', slug, 'index.html'), 'utf8');
      assert(html.includes(`name="revision" value="${revision}"`), `Missing approval form for ${slug}`);
      const stylesheets = html.match(/<link\b[^>]*rel="stylesheet"[^>]*>/gi) ?? [];
      assert(stylesheets.every((link) => /\bhref="https:\/\/fonts\.googleapis\.com\//i.test(link)),
        `Draft site styling must be inline: ${slug}`);
      await writeFile(path.join(preview, `${slug}.html`), html);
    }
    await writeFile(path.join(preview, 'manifest.json'), JSON.stringify({ origin: new URL(brand.site).origin, drafts: manifest }));
    console.log(`Packaged ${drafts.length} previews in the private staging API, outside dist.`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) await buildEditor();
