// Builds the National Reproductive Health Program site's (rh-sudan.web.app, the
// 'emonc' site in the code) start page and install manifest from the main ones
// (see emoncPage in vite.config.js). Kept apart from vite.config.js so the
// tests can import it.
import { withSocialTags } from './chPage.js';
const EMONC_TITLE = 'National Reproductive Health Program';
const EMONC_DESCRIPTION = 'National Reproductive Health Program, Sudan - EmONC courses, surveys and RH guidelines';
const EMONC_LOGO = '/emonc-logo.png'; // same file as EMONC_LOGO_URL in src/siteMode.js
export const makeEmoncHtml = (html) => {
  const out = withSocialTags(html
    .replace(/<title>[^<]*<\/title>/, `<title>${EMONC_TITLE}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${EMONC_DESCRIPTION}$2`)
    .replace(/(<link rel="icon"[^>]*href=")[^"]*(")/, `$1${EMONC_LOGO}$2`)
    .replace(/(<link rel="apple-touch-icon"[^>]*href=")[^"]*(")/, `$1${EMONC_LOGO}$2`)
    .replace(/(<link rel="manifest"[^>]*href=")[^"]*(")/, `$1/emonc.webmanifest$2`)
    .replace(/(<div class="boot-logo"><img src=")[^"]*(")/, `$1${EMONC_LOGO}$2`),
  { siteName: EMONC_TITLE, title: EMONC_TITLE, description: EMONC_DESCRIPTION, image: `https://rh-sudan.web.app${EMONC_LOGO}` });
  if (/Child Health|NCHP/i.test(out)) throw new Error('emonc.html still mentions the Child Health Program');
  return out;
};

export const makeEmoncManifest = () => JSON.stringify({
  name: EMONC_TITLE,
  short_name: 'RH Sudan',
  description: EMONC_DESCRIPTION,
  start_url: '/',
  display: 'standalone',
  theme_color: '#1e293b',
  background_color: '#f8fafc',
  icons: [
    { src: EMONC_LOGO, sizes: '512x512', type: 'image/png' },
    { src: EMONC_LOGO, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2);
