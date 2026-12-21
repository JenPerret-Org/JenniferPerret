// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { getBrand } from './src/lib/brand-config.mjs';
import { editorPreviewEnabled } from './src/lib/editor-preview.mjs';

// https://astro.build/config
export default defineConfig({
  site: getBrand().site,
  build: { inlineStylesheets: editorPreviewEnabled() ? 'always' : 'auto' },
  vite: {
    plugins: [tailwindcss()]
  }
});
