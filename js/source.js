/* 알을 그리는 새 · 우주의 기록을 어디서 가져오는가
   Supabase가 설정되어 있으면 실제 기록을, 아니면(또는 주소에 ?demo) 시연용 기록을 쓴다.
   어느 쪽이든 화면은 같은 약속(start, join, setProgress, createInvite, revokeInvite, saveReview)으로만 묻는다. */
(function () {
  'use strict';
  var Al = window.Al, C = Al.CONFIG || {};
  var S = (Al.source = {});
  var REAL = !!(C.supabaseUrl && C.supabaseKey) && !/[?&]demo\b/.test(location.search);
  S.demo = !REAL;

  function local(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
    catch (e) { return null; }
    return null;
  }
  function session(k, v) {
    try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); }
    catch (e) { return null; }
    return null;
  }
  function fail(code) { var e = new Error(code); e.code = code; return e; }

  /* 감상: 기록의 꼴 → 화면의 꼴 */
  function toReview(r) {
    if (!r) return null;
    if (!r.body && !r.url) return { kind: 'text', open: false, text: '' };
    if (r.url) return { kind: 'link', open: !!r.public, text: r.body || '다른 곳에 남긴 글', url: r.url };
    return { kind: 'text', open: !!r.public, text: r.body };
  }

  /* ── 실제 기록(Supabase) ───────────────────────────── */
  function rpc(fn, args, keepalive) {
    return fetch(C.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { apikey: C.supabaseKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {}),
      keepalive: !!keepalive   // 책을 덮으며 창을 닫아도 마지막 자리가 남도록
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        if (!r.ok) throw fail((j && j.message && /^[a-z_]+$/.test(j.message)) ? j.message : 'server');
        return j;
      });
    }, function () { throw fail('network'); });
  }

  /* 초대 주소의 열쇠. #k=... 로 오고, 같은 기기에서는 기억해 둔다 */
  function keyFromAddress() {
    var m = /[#&]k=([0-9a-f]{32})\b/i.exec(location.hash);
    if (m) { local('al-key', m[1].toLowerCase()); return m[1].toLowerCase(); }
    var saved = local('al-key');
    if (saved && /^[0-9a-f]{32}$/.test(saved)) {
      if (history.replaceState) history.replaceState(null, '', location.pathname + location.search + '#k=' + saved);
      return saved;
    }
    return null;
  }

  function linkFor(key) { return location.origin + location.pathname + '#k=' + key; }

  var key = null, world = null;

  function toWorld(j) {
    var authorId = j.author, me = j.me, mine = me.is_author ? 'author' : 'me';
    function map(id) { if (!id) return null; if (id === authorId) return 'author'; if (!me.is_author && id === me.id) return 'me'; return id; }
    var present = { author: true }, people = [], pendings = [];
    (j.people || []).forEach(function (p) {
      if (p.pending) { pendings.push({ id: p.id, name: p.name, rel: p.rel }); return; }
      var o = { id: map(p.id), name: p.name, parent: map(p.parent), rel: p.rel, progress: p.progress || 0, review: toReview(p.review), mark: p.mark === 'heart' ? 'heart' : null };
      if (!present[o.parent]) return;   // 숨겨진 사람 아래로 이어진 가지는 그리지 않는다
      present[o.id] = true; people.push(o);
    });
    return {
      people: people, pendings: pendings, meId: mine, isAuthor: !!me.is_author,
      me: { name: me.name, rel: me.rel, parent: map(me.parent), progress: me.progress || 0, place: me.place || 0 },
      inviter: j.inviter ? { id: map(j.inviter.id), name: j.inviter.name } : null
    };
  }

  var real = {
    start: function () {
      key = keyFromAddress();
      if (!key) return Promise.resolve({ state: 'closed' });
      return rpc('enter', { p_key: key }).then(function (j) {
        if (!j || j.status === 'invalid') { local('al-key', null); return { state: 'invalid' }; }
        world = toWorld(j);
        return { state: j.status === 'in' ? 'in' : 'invited', world: world };
      }, function (e) { return { state: 'offline', error: e }; });
    },
    join: function (name) { return rpc('join_universe', { p_key: key, p_name: name }); },
    setProgress: function (v) { return rpc('set_progress', { p_key: key, p_progress: v }); },
    createInvite: function (name, rel) {
      return rpc('create_invite', { p_key: key, p_name: name, p_rel: rel }).then(function (j) { return { id: j.id, link: linkFor(j.key) }; });
    },
    revokeInvite: function (id) { return rpc('revoke_invite', { p_key: key, p_id: id }); },
    saveReview: function (r) {
      return rpc('save_review', { p_key: key, p_body: r.body || null, p_url: r.url || null, p_public: !!r.open }).then(toReview);
    },
    savePlace: function (place, progress) { return rpc('save_place', { p_key: key, p_place: place, p_progress: progress }, true); },
    /* 책 파일은 공개되지 않은 보관함에 있다. 책 함수가 열쇠를 확인하고 잠깐 쓸 주소를 준다 */
    book: function () {
      return fetch(C.supabaseUrl.replace(/\/+$/, '') + '/functions/v1/book', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j.url) throw fail(j.error === 'invalid_key' || j.error === 'no_book' ? j.error : 'server');
          return { ver: j.ver, get: function (path) { return j.url[path] || null; } };
        });
      }, function () { throw fail('network'); });
    },
    reset: function () { local('al-key', null); }
  };

  /* ── 시연용 기록 ───────────────────────────────────── */
  var demo = {
    start: function () {
      var D = Al.DEMO, inviter = Al.people.filter(function (p) { return p.id === D.inviter; })[0];
      var people = Al.people.slice(), joined = session('al-in') === '1' && !/[?&]door\b/.test(location.search);
      var me = { name: session('al-name') || D.name, rel: D.rel, parent: D.inviter, progress: parseFloat(session('al-read')) || 0, place: parseInt(session('al-place'), 10) || 0 };
      if (joined) people.push({ id: 'me', name: me.name, parent: me.parent, rel: me.rel, progress: me.progress, review: null });
      return Promise.resolve({
        state: joined ? 'in' : 'invited',
        world: { people: people, pendings: [], meId: 'me', isAuthor: false, me: me, inviter: { id: inviter.id, name: inviter.name } }
      });
    },
    join: function (name) { session('al-in', '1'); session('al-name', name); return Promise.resolve({ status: 'in' }); },
    setProgress: function (v) { session('al-read', String(v)); return Promise.resolve(v); },
    createInvite: function () {
      var code = Math.random().toString(16).slice(2, 10);
      return Promise.resolve({ id: null, link: location.origin + location.pathname + '#k=시연용-' + code });
    },
    revokeInvite: function () { return Promise.resolve(true); },
    saveReview: function (r) { return Promise.resolve(r.url ? { kind: 'link', open: !!r.open, text: r.body || '다른 곳에 남긴 글', url: r.url } : { kind: 'text', open: !!r.open, text: r.body }); },
    savePlace: function (place, progress) {
      session('al-place', String(place));
      if (progress > (parseFloat(session('al-read')) || 0)) session('al-read', String(progress));
      return Promise.resolve(progress);
    },
    /* 시연용: 저장소에 올리지 않는 book-local 폴더가 있을 때만(지은이 컴퓨터에서 시험할 때) 책이 펼쳐진다 */
    book: function () {
      return fetch('book-local/book.json', { method: 'HEAD' }).then(function (r) {
        if (!r.ok) throw fail('demo');
        return { ver: 'local', get: function (path) { return 'book-local/' + path; } };
      }, function () { throw fail('demo'); });
    },
    reset: function () { try { sessionStorage.clear(); } catch (e) { /* 무시 */ } }
  };

  var impl = REAL ? real : demo;
  ['start', 'join', 'setProgress', 'savePlace', 'book', 'createInvite', 'revokeInvite', 'saveReview', 'reset'].forEach(function (k) { S[k] = impl[k]; });

  /* 화면에 보일 말 */
  S.message = function (e) {
    var c = (e && e.code) || '';
    return ({
      network: '지금은 이 우주에 닿지 못했습니다. 잠시 뒤 다시 해 주십시오.',
      invalid_key: '이 초대 주소로는 더 들어올 수 없습니다.',
      not_yet: '1부를 다 읽으면 초대장을 쓸 수 있습니다.',
      too_many: '아직 열리지 않은 초대장이 많습니다. 먼저 보낸 초대가 열리거나 거둔 뒤에 다시 써 주십시오.',
      bad_name: '이름은 한 글자에서 열두 글자 사이로 적어 주십시오.',
      bad_rel: '이 사람이 당신에게 누구인지 하나를 골라 주십시오.',
      bad_url: '주소는 https://로 시작하게 붙여 주십시오.',
      empty: '감상을 적거나, 글의 주소를 붙여 주십시오.'
    })[c] || '잠시 문제가 생겼습니다. 다시 해 주십시오.';
  };
})();
