import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';
import { fileURLToPath } from 'node:url';
import { makeEmoncHtml, makeEmoncManifest } from './scripts/emoncPage.js';
import { makeChHtml, makeChManifest } from './scripts/chPage.js';

// Translations are loaded on demand, one language per visitor (src/i18n.js).
// A dynamic import only starts once the app code has run, so this puts a small
// script in index.html that starts the right language file straight away,
// alongside the app: Arabic when the saved or browser language is Arabic,
// English otherwise (the same rule i18next's detector follows).
const preloadLocale = () => {
  let base = '/';
  return {
    name: 'preload-locale',
    apply: 'build',
    configResolved(config) { base = config.base || '/'; }, // './' for the desktop build
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const file = (name) => Object.values(ctx.bundle || {}).find((c) => c.type === 'chunk' && c.name === name)?.fileName;
        const ar = file('locale-ar');
        const en = file('locale-en');
        if (!ar || !en) return html;
        const script = `<script>(function(){var h=${JSON.stringify(base + en)};try{var l=localStorage.getItem('i18nextLng')||(navigator.languages||[navigator.language]).join(',');if(/^ar/i.test(l||''))h=${JSON.stringify(base + ar)};}catch(e){}var k=document.createElement('link');k.rel='modulepreload';k.crossOrigin='';k.href=h;document.head.appendChild(k);})();</script>`;
        return html.replace('</head>', `    ${script}\n  </head>`);
      },
    },
  };
};

// The EmONC Hosting site (src/siteMode.js) gets its own copy of the start page,
// dist/emonc.html, made from the finished index.html: its own title,
// description, tab icon, loading-screen logo and install manifest, so neither
// the browser tab nor a WhatsApp/link preview says "Child Health Program".
// firebase.json's emonc target serves it in place of index.html. The main
// sites and the Android app keep index.html unchanged.
const emoncPage = () => ({
  name: 'emonc-page',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const index = bundle['index.html'];
    if (!index || index.type !== 'asset') return;
    this.emitFile({ type: 'asset', fileName: 'emonc.html', source: makeEmoncHtml(String(index.source)) });
    this.emitFile({
      type: 'asset',
      fileName: 'emonc.webmanifest',
      source: makeEmoncManifest(),
    });
  },
});

// The same for the ch-sudan site: dist/ch.html with its own title, link-preview
// tags and install manifest. firebase.json's ch target serves it in place of
// index.html.
const chPage = () => ({
  name: 'ch-page',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const index = bundle['index.html'];
    if (!index || index.type !== 'asset') return;
    this.emitFile({ type: 'asset', fileName: 'ch.html', source: makeChHtml(String(index.source)) });
    this.emitFile({ type: 'asset', fileName: 'ch.webmanifest', source: makeChManifest() });
  },
});

export default defineConfig({
  plugins: [
    react(),
    preloadLocale(),
    emoncPage(),
    chPage(),
    VitePWA({
      // CHANGED from 'autoUpdate'. With 'autoUpdate' the plugin reloads the page
      // by itself as soon as a new service worker is ready, so the
      // "Restart and install / Later" popup never appears and a user can be
      // reloaded in the middle of filling a form.
      registerType: 'prompt',

      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'National Child Health Program',
        short_name: 'NCHP',
        description: 'Program & Course Monitoring System',
        theme_color: '#1e293b',
        background_color: '#f8fafc',
        // child.png is a single 2362x2362, 479 KB image that was declared at
        // both icon sizes, so every install downloaded half a megabyte for a
        // launcher icon. These are the same artwork resized properly.
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // PAGES COME FROM THE SERVER FIRST, like an ordinary website.
        // navigateFallback used to answer every page load with the index.html
        // saved at install time, so opening a link after a release showed the
        // previous version, and only a second refresh showed the new one. Now
        // the page is fetched from the network; the saved copy is used only
        // offline or when the network takes longer than a few seconds.
        navigateFallback: null,

        // Deletes caches left by older Workbox versions. Without this, old
        // precache entries stay on the device forever and can be served
        // instead of the new build.
        cleanupOutdatedCaches: true,

        // A new service worker takes over as soon as it has downloaded, instead
        // of waiting for every tab to close. A browser stuck on a broken
        // release (see app-chunks below) could otherwise never receive the fix:
        // its page is blank, so the "Restart and install" prompt cannot show.
        // Nothing is reloaded by this — main.jsx offers the restart itself when
        // the new worker takes control.
        skipWaiting: true,
        clientsClaim: true,

        // PRECACHE THE SHELL ONLY.
        //
        // This used to glob every built file with a 12 MiB per-file ceiling,
        // which meant the service worker downloaded ~15 MB on install — every
        // lazy route, the map data and the spreadsheet libraries — and again
        // after each release. On the mobile networks this app runs on, that
        // download often never finished.
        //
        // Now only what is needed to start the app is precached; route chunks
        // arrive with the screen that needs them and are cached on first use,
        // so they are still available offline afterwards.
        // The firebase chunk is a static import of the entry, so it has to be
        // present for the app to boot offline. splash.png is a copy of the
        // source artwork used only to generate the native splash screens; it is
        // 479 KB and the web app never renders it.
        globPatterns: [
          'index.html',
          'manifest.webmanifest',
          'assets/app-*.js',
          'assets/firebase-*.js',
          // Translations: one of them is needed to boot (i18n.js). Both are
          // precached so either language starts offline after an update.
          'assets/locale-*.js',
          'assets/*.css',
          'icon-*.png',
          'favicon.ico',
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,

        runtimeCaching: [
          {
            // Page loads (see navigateFallback above).
            //
            // `/oauth/`, `/mcp` and `/.well-known/` are Cloud Functions behind
            // Hosting rewrites, not pages of this app, and `connect_claude` is
            // the redirect the authorisation step lands on: those always go
            // straight to the network, never to a saved copy of the app.
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' &&
              ![/\.apk$/, /\.json$/, /^\/__\//, /^\/oauth\//, /^\/mcp$/, /^\/\.well-known\//]
                .some((re) => re.test(url.pathname)) &&
              !/[?&]connect_claude=/.test(url.search),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pages',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 40 },
              cacheableResponse: { statuses: [200] },
              plugins: [
                {
                  // Offline and never opened before: the app shell saved at install.
                  handlerDidError: async () =>
                    (await caches.match('/index.html', { ignoreSearch: true })) || Response.error(),
                },
              ],
            },
          },
          {
            // The neonatal guideline's pictures (charts, photos, forms): kept
            // once seen, so a page read once opens without internet. "Save the
            // whole guideline" on its start page fills the same cache
            // (src/components/guidelines/neonatal/ngOffline.js).
            urlPattern: ({ url }) => url.pathname.startsWith('/neonatal-guideline/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'neonatal-guideline-v1',
              expiration: { maxEntries: 600, maxAgeSeconds: 365 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // The guideline's text, one file per chapter (manualChunks below):
            // its own cache, so the 14 files never push app code out of
            // app-chunks-v2. The names change with the text, so a saved copy
            // is always the right one.
            urlPattern: ({ url }) => url.pathname.startsWith('/assets/ng-text-'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'neonatal-guideline-text',
              expiration: { maxEntries: 60, maxAgeSeconds: 365 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
              plugins: [
                {
                  cacheWillUpdate: async ({ response }) => {
                    if (!response || response.status !== 200) return null;
                    const type = response.headers.get('content-type') || '';
                    return type.includes('text/html') ? null : response;
                  },
                },
              ],
            },
          },
          {
            // Route chunks and shared vendor chunks: serve from cache, refresh
            // in the background. This is what makes the app work offline
            // without paying for everything up front.
            //
            // Only real scripts and styles are kept. After a release, a chunk
            // from the previous build no longer exists, and Hosting used to
            // answer that request with index.html and a 200. That page was
            // stored under the chunk's name, so the next start loaded HTML as
            // code and showed a white screen. The cache was renamed so copies
            // poisoned that way are never read again.
            urlPattern: ({ url }) => url.pathname.startsWith('/assets/'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'app-chunks-v2',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
              plugins: [
                {
                  cacheWillUpdate: async ({ response }) => {
                    if (!response || response.status !== 200) return null;
                    const type = response.headers.get('content-type') || '';
                    return type.includes('text/html') ? null : response;
                  },
                },
              ],
            },
          },
          {
            // Map data: large, and it changes about once a year.
            urlPattern: ({ url }) => url.pathname.startsWith('/geo/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'geo-data',
              expiration: { maxEntries: 8, maxAgeSeconds: 180 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|woff2?|ttf)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'static-assets',
              expiration: { maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            // Never cache the update manifest: a cached copy would hide new versions.
            urlPattern: /\/latest\/update\.json$/,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  // Training links (src/training/): every Firestore and Cloud Functions import
  // goes through a thin wrapper that, only when the tab was opened from a
  // course's training link, sends reads and writes to that course's sandbox.
  // The wrappers import the real SDK from '@firebase/…', so there is no loop.
  resolve: {
    alias: [
      { find: /^firebase\/firestore$/, replacement: fileURLToPath(new URL('./src/training/firestoreShim.js', import.meta.url)) },
      { find: /^firebase\/functions$/, replacement: fileURLToPath(new URL('./src/training/functionsShim.js', import.meta.url)) },
    ],
  },
  base: '/',
  define: {
    // The app version now comes from package.json, so you only bump it in one
    // place. Before, VITE_APP_VERSION was never set and the code fell back to a
    // hard-coded '1.0.2' that did not match package.json's 1.0.0.
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version),
    // The version number users SEE. CI gives every build its own version
    // (above), which the update system needs; showing that number made it
    // change after every small over-the-air update. This one changes only when
    // "releaseVersion" in package.json is raised by hand for a big release.
    'import.meta.env.VITE_RELEASE_VERSION': JSON.stringify(pkg.releaseVersion || pkg.version),

    FIREBASE_WEBAPP_CONFIG: process.env.FIREBASE_WEBAPP_CONFIG
      ? JSON.stringify(JSON.parse(process.env.FIREBASE_WEBAPP_CONFIG))
      : "undefined",
  },
  build: {
    // manualChunks used to force chart.js, jspdf and leaflet into named chunks.
    // Rollup then made all three static imports of the entry chunk, so ~1.9 MB
    // was downloaded before the login screen could render — undoing most of the
    // lazy() work in App.jsx. Rollup's default splitting follows the dynamic
    // imports, which is what we want; only Firebase is grouped, because every
    // screen needs it and it is worth one long-lived cached file.
    rollupOptions: {
      output: {
        // The entry gets a distinct name so the service worker can precache it
        // by pattern. Vite names chunks after their module, and several lazy
        // routes live in files called index.jsx — so an `assets/index-*` glob
        // silently precached those route chunks too.
        entryFileNames: 'assets/app-[hash].js',
        manualChunks(id) {
          // Analytics is loaded after the page is idle (firebase.js), so it is
          // left out of the start-up Firebase chunk and gets one of its own.
          if (/node_modules\/(@firebase\/analytics|firebase\/analytics)\//.test(id)) return undefined;
          // Translations (i18n.js): each language is its own long-cached file,
          // so a text change no longer invalidates the app code, and the
          // service worker can precache them by name.
          const locale = id.match(/\/src\/locales\/(\w+)\.json$/);
          if (locale) return `locale-${locale[1]}`;
          // The neonatal guideline's text: one file per chapter (and one for
          // the front matter) instead of one per section, all loaded together
          // when the guideline opens and kept for offline use (see above).
          const ng = id.match(/\/guidelines\/neonatal\/content\/(?:(\d+)\.\d+|[a-z-]+)\.json$/);
          if (ng) return `ng-text-${ng[1] ? `ch${ng[1]}` : 'front'}`;
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'firebase';
          }
          return undefined;
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
});
