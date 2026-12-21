export function editorPreviewEnabled() {
  return Boolean(process.env.EDITOR_PREVIEW_REVISIONS);
}

/** @param {string} slug */
export function editorPreviewRevision(slug) {
  const revision = JSON.parse(process.env.EDITOR_PREVIEW_REVISIONS || '{}')[slug];
  if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) {
    throw new Error(`Missing revision for draft preview: ${slug}`);
  }
  return revision;
}
