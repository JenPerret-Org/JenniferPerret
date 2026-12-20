# Site images

`jp-sign.svg` is the navigation logo. The simpler `public/favicon.svg` and `public/favicon.ico` use only the JP letters on navy for browser tabs. `site-share.png` is the 1200 × 630 default social-preview image; article hero images can override it. Its editable source is `src/assets/site-share.svg`. After editing it, export the PNG at the original size:

```powershell
node --input-type=module -e "import sharp from 'sharp'; await sharp('src/assets/site-share.svg').png().toFile('public/images/site-share.png');"
```

`messy-dimensional-frame-transparent.webp` is the navy-and-orange framed-sign artwork used on the homepage. The JPEG rendition and `messy-hold-*` files are retained artwork variants. The original sign images were generated with the available image tool; no Microsoft-specific model provenance is claimed. `jennifer-perret-headshot.jpg` is the author-provided photo used on the About page. For article images, use an article-specific folder and follow `docs/publishing-workflow.md`. Everything in this directory is public.
