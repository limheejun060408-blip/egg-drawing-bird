/* 홈 화면에 설치할 수 있게 하는 서비스 워커.
   - 이 사이트의 파일만 다룬다. 책(Supabase)·초대 확인 같은 다른 곳 요청은 손대지 않는다.
   - 언제나 먼저 네트워크에서 받고, 연결이 끊겼을 때만 마지막으로 받아 둔 화면을 보여 준다.
   - 책 파일 보관함(al-book)은 reader.js의 것이라 지우지 않는다. */
var SHELL = 'al-shell-1';

function keyOf(url) { return url.origin + url.pathname; }   /* ?v= 가 바뀌어도 한 자리만 차지한다 */

/* 설치될 때 첫 화면과 그 화면이 부르는 css·js를 받아 둔다(끊겼을 때 '닿지 못했습니다'라도 보이게) */
self.addEventListener('install', function (e) {
  self.skipWaiting();
  var root = new URL('./', self.location.href);
  e.waitUntil(caches.open(SHELL).then(function (c) {
    return fetch(root, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) return;
      return res.clone().text().then(function (html) {
        var put = [c.put(keyOf(root), res)], re = /(?:src|href)="([^"#:]+\.(?:js|css|svg|webmanifest)(?:\?[^"]*)?)"/g, m;
        while ((m = re.exec(html))) {
          (function (u) {
            put.push(fetch(u).then(function (r) { if (r.ok) return c.put(keyOf(u), r); }).catch(function () {}));
          })(new URL(m[1], root));
        }
        return Promise.all(put);
      });
    });
  }).catch(function () { /* 받아 두지 못해도 설치는 된다 */ }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return n.indexOf('al-shell-') === 0 && n !== SHELL; })
      .map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/book-local/') !== -1) return;   /* 시연용 책 파일은 보관하지 않는다 */
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok && res.type === 'basic') {
      var copy = res.clone();
      caches.open(SHELL).then(function (c) { return c.put(keyOf(url), copy); }).catch(function () {});
    }
    return res;
  }, function () {
    return caches.match(keyOf(url)).then(function (hit) {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match(keyOf(new URL('./', self.location.href)));
      return Response.error();
    });
  }));
});
