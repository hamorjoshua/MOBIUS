import {join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

const publicDir = new URL('./public/', import.meta.url);
const publicFiles = readdirSync(publicDir, {recursive:true, withFileTypes:true})
  .filter(entry => entry.isFile())
  .map(entry => relative(fileURLToPath(publicDir), join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();

export default defineConfig({
  base: './',
  plugins: [{
    name: 'offline-game',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml() {
      return publicFiles.filter(file => file.startsWith('launch/')).map(file => {
        const [,w,h,scale] = file.match(/(\d+)x(\d+)@(\d+)\.png$/);
        const portrait = Number(w) < Number(h);
        return {tag:'link', attrs:{rel:'apple-touch-startup-image', href:'./'+file,
          media:`(device-width: ${Math.min(w,h)}px) and (device-height: ${Math.max(w,h)}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: ${portrait ? 'portrait' : 'landscape'})`}};
      });
    },
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files = ['index.html', ...publicFiles];
      for (const file of publicFiles) {
        hash.update(readFileSync(new URL(`./public/${file}`, import.meta.url)));
      }
      for (const [path, entry] of Object.entries(bundle)) {
        files.push(path);
        hash.update(entry.type === 'asset' ? entry.source : entry.code);
      }

      const version = hash.digest('hex').slice(0, 12);
      const precache = JSON.stringify([...new Set(files)]);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `
const scope = self.registration.scope;
const prefix = \`mobius:\${scope}:\`;
const cacheName = prefix + '${version}';
const urls = ${precache}.map((path) => new URL(path, scope).href);
const index = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll(urls.map((url) => new Request(url, { cache: 'reload' })))
  ));
});

self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(self.skipWaiting());
  if (event.data === 'clean-caches') event.waitUntil(cleanCaches());
});

// Each page asks for this once it has loaded. Older caches stay while another window may still need them,
// or while a newer version is downloading or waiting, because its cache would look out of date from here.
async function cleanCaches() {
  const keys = await caches.keys();
  const windows = (await self.clients.matchAll({includeUncontrolled:true})).filter(client => client.url.startsWith(scope));
  if (windows.length > 1 || self.registration.installing || self.registration.waiting) return;
  for (const key of keys) {
    if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  }
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // During an explicitly requested update, other windows may still use old hashed assets.
    if (!(await self.clients.matchAll({includeUncontrolled:true})).some(client => client.url.startsWith(scope))) {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(cacheName).then(async (cache) => await cache.match(index) || fetch(request))
    );
  } else if (!urls.includes(request.url) && request.url.startsWith(new URL('assets/', scope).href)) {
    event.respondWith((async () => {
      for (const key of await caches.keys()) {
        if (!key.startsWith(prefix)) continue;
        const found = await caches.match(request, {cacheName:key});
        if (found) return found;
      }
      return fetch(request);
    })());
  } else if (urls.includes(request.url)) {
    event.respondWith(
      caches.open(cacheName).then(async (cache) => await cache.match(request.url) || fetch(request))
    );
  }
});
`,
      });
    },
  }],
});
