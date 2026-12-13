/*
 * Keeps the app working with no signal: the app's own files are stored on the phone.
 * Change VERSION whenever any file below changes, so phones pick up the new version. Keep it one short line (no notes).
 */
var VERSION = 'ch-2026-12-10-cf2'; // one short line: the cache name only. What changed goes in handbook/changelog.md
var FILES = ['./', 'index.html', 'config.js', 'ui.css', 'admin.css', 'app.css', 'fonts/inter-latin-wght.woff2', 'icons.js', 'schema.js', 'db.js', 'app.js', 'manifest.webmanifest',
  'icons/cocoahead-64.png', 'brand/batchstory-icon.svg', 'brand/batchstory-icon-192.png', 'brand/batchstory-icon-512.png', 'brand/batchstory-icon-maskable-512.png', 'brand/batchstory-icon-apple-180.png', 'paper.html', 'paper.js', 'batch.html', 'common.js', 'model.js', 'batch.js', 'print.html', 'print.js', 'labelkit.js', 'vendor/qrcode.js', 'signin.html', 'signin-page.js', 'turns.js', 'fresh.js', 'help-content.js', 'photos.js', 'ranges.js', 'trace-model.js', 'trace.js', 'trace.css', 'receipt.js']; // the admin pages and their scripts (settings, admin.js, signin.js…) are always fetched fresh, never kept here

self.addEventListener('install', function (e) {
  // cache: 'reload' skips the browser's HTTP cache, so one version never mixes old and new files
  // A new version takes over as soon as it is fully stored; the app reloads itself when idle.
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (e) { if (e.data === 'skipWaiting') self.skipWaiting(); });

// The admin pages, their sign-in and their own scripts: always fetched fresh, never kept (2.1 review N1: also labels.html and labels.js; print.html, the phone's labels, stays kept). (2.1.1: also admin.js, signin.js, settings.js; 1.23.0: help.html and help.js; P3-A: finances.html, finances.js, finance-model.js; 2.21.0: statement.html, statement.js; P4-B/2: scan.html, scan.js; 1.39.0: receipt.html, receipt-page.js (the admin's printed receipt; the phone's receipt.js is kept); 1.33.0: vendor/jsQR.js, which only scan.html loads; help-content.js is precached above for the field app's Help, so the cache answers it first)
var FRESH = /\/(dashboard|entries|people|lists|labels|signin|settings|report|exports|qb|iif|help|financ|invoice|statement|scan)[^/]*$|\/receipt\.html$|\/receipt-page\.js$|\/admin\.js$|\/vendor\/jsQR\.js$|\/pdfpage\.js$/;

/*
 * Refactor 2.1 review M1: is this request made by an always-fresh page (an admin page or the sign-in)? Such a page is always
 * the newest, so every file it asks for (common.js, model.js, config.js, ui.css…) comes from the network first and the kept
 * copy only without a connection; a new page never runs with an older shared file. Found by the request's referrer; only a
 * request with none (the sign-in page sends none) asks which page it came from (clientId), so the field app's files, which
 * have a referrer, never wait for that step. A page being opened (a navigation) is never one.
 */
function fromFreshPage(e) {
  if (e.request.mode === 'navigate') return Promise.resolve(false);
  var fresh = function (u) { try { return FRESH.test(new URL(u).pathname); } catch (x) { return false; } };
  if (e.request.referrer) return Promise.resolve(fresh(e.request.referrer));
  if (!e.clientId || !self.clients || !self.clients.get) return Promise.resolve(false);
  return self.clients.get(e.clientId).then(function (c) { return !!c && fresh(c.url); }, function () { return false; });
}

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  // the server (Google's script.google.com today, a Batchstory server after the Cloudflare move) is another site:
  // its requests go straight to the network, never answered from or kept in the cache (tests/sw-files.test.js checks)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.slice(-5) === '/exec') return; // live data is never cached
  var kept = function () { return caches.match(e.request, { ignoreSearch: true }); };
  e.respondWith(fromFreshPage(e).then(function (admin) {
    // an admin page's files: the network first (never stored, so the field app's kept files stay one version), else the kept copy.
    // Review: only a plain answer from this site counts (not an error, a redirect or an opaque answer); anything else: the kept copy
    if (admin) return fetch(e.request).then(function (res) { return res.ok && !res.redirected && res.type === 'basic' ? res : kept().then(function (hit) { return hit || res; }); }, function (err) { return kept().then(function (hit) { if (hit) return hit; throw err; }); });
    // everything else: the kept copy first. A page with a query string (batch.html?f=2.1, opened by a QR code) is answered from
    // the cached page, so scanning a bag works with no signal; such URLs are never stored themselves.
    return kept().then(function (hit) {
      return hit || fetch(e.request).then(function (res) {
        if (res.ok && !url.search && !FRESH.test(url.pathname)) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(e.request, copy); });
        }
        return res;
      });
    });
  }));
});
