/* 알을 그리는 새 · 우주의 기록을 어디서 가져오는가
   Supabase가 설정되어 있으면 실제 기록을, 아니면(또는 주소에 ?demo) 시연용 기록을 쓴다.
   어느 쪽이든 화면은 같은 약속(start, join, saveRead, book, createInvite, revokeInvite, saveReview, saveMark, removeMark, …)으로만 묻는다.
   초대 주소 없이 온 사람은 '둘러보는 사람'(guest)이다. 이름도 감상도 없는 우주의 모양과, 책의 프롤로그까지만 받는다. */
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
  function list(raw) { var a = null; try { a = raw ? JSON.parse(raw) : null; } catch (e) { a = null; } return Array.isArray(a) ? a : []; }

  /* 감상: 기록의 꼴 → 화면의 꼴 */
  function toReview(r) {
    if (!r) return null;
    if (!r.body && !r.url) return { kind: 'text', open: false, text: '' };
    if (r.url) return { kind: 'link', open: !!r.public, text: r.body || '다른 곳에 남긴 글', url: r.url };
    return { kind: 'text', open: !!r.public, text: r.body };
  }
  /* 프레임을 써 본 기록들: [{f, body, url, public}] → {프레임 id: 감상과 같은 꼴} */
  function toUses(a) {
    var o = {};
    (a || []).forEach(function (u) { if (u && u.f) o[u.f] = toReview(u); });
    return o;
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
    var present = { author: true }, people = [], pendings = [], uses = { author: toUses(j.author_uses) };
    (j.people || []).forEach(function (p) {
      if (p.pending) { pendings.push({ id: p.id, name: p.name, rel: p.rel }); return; }
      var o = { id: map(p.id), name: p.name, parent: map(p.parent), rel: p.rel, progress: p.progress || 0, review: toReview(p.review), mark: p.mark === 'heart' ? 'heart' : null };
      if (!present[o.parent]) return;   // 숨겨진 사람 아래로 이어진 가지는 그리지 않는다
      present[o.id] = true; people.push(o);
      uses[o.id] = toUses(p.uses);
    });
    return {
      people: people, pendings: pendings, meId: mine, isAuthor: !!me.is_author, guest: false, uses: uses,
      me: { name: me.name, rel: me.rel, parent: map(me.parent), progress: me.progress || 0, place: me.place || 0, pages: me.pages || [], marks: me.marks || [] },
      inviter: j.inviter ? { id: map(j.inviter.id), name: j.inviter.name } : null
    };
  }
  /* 둘러보는 사람이 받는 우주: 누가 누구에게서 이어졌는지, 무슨 관계인지, 얼마나 읽었는지, 감상이 있는지만. 이름은 오지 않는다 */
  function toGuestWorld(j) {
    var present = { author: true }, people = [];
    ((j && j.people) || []).forEach(function (p) {
      if (!present[p.parent]) return;
      present[p.id] = true;
      people.push({ id: p.id, name: '', parent: p.parent, rel: p.rel, progress: p.progress || 0, review: p.review ? { kind: 'text', open: false, text: '' } : null, mark: null });
    });
    return { people: people, pendings: [], meId: null, isAuthor: false, guest: true, me: null, inviter: null, uses: {} };
  }

  var real = {
    start: function () {
      key = keyFromAddress();
      if (!key) return real.peek(false);
      return rpc('enter', { p_key: key }).then(function (j) {
        if (!j || j.status === 'invalid') { local('al-key', null); key = null; return real.peek(true); }
        world = toWorld(j);
        return { state: j.status === 'in' ? 'in' : 'invited', world: world };
      }, function (e) { return { state: 'offline', error: e }; });
    },
    /* 열쇠가 없거나 맞지 않을 때: 문을 닫아걸지 않고, 우주의 모양을 보여 준다 */
    peek: function (invalid) {
      return rpc('peek', {}).then(function (j) {
        world = toGuestWorld(j);
        return { state: 'guest', invalid: !!invalid, world: world };
      }, function (e) { return { state: e && e.code === 'network' ? 'offline' : invalid ? 'invalid' : 'closed', error: e }; });
    },
    join: function (name) { return rpc('join_universe', { p_key: key, p_name: name }); },
    createInvite: function (name, rel) {
      return rpc('create_invite', { p_key: key, p_name: name, p_rel: rel }).then(function (j) { return { id: j.id, link: linkFor(j.key) }; });
    },
    revokeInvite: function (id) { return rpc('revoke_invite', { p_key: key, p_id: id }); },
    saveReview: function (r) {
      return rpc('save_review', { p_key: key, p_body: r.body || null, p_url: r.url || null, p_public: !!r.open }).then(toReview);
    },
    /* 읽던 자리와, 머물러 읽은 쪽들(인쇄본 쪽 번호). 서버는 지금까지의 것에 더하기만 한다 */
    /* 책의 프레임 하나를 써 본 기록. 프레임마다 하나씩, 다시 남기면 고쳐진다 */
    saveUse: function (f, r) {
      return rpc('save_use', { p_key: key, p_frame: f, p_body: r.body || null, p_url: r.url || null, p_public: !!r.open }).then(toReview);
    },
    removeUse: function (f) { return rpc('remove_use', { p_key: key, p_frame: f }); },
    saveRead: function (place, pages) { return rpc('save_read', { p_key: key, p_place: place, p_pages: pages || [] }, true); },
    saveMark: function (m) { return rpc('save_mark', { p_key: key, p_k: m.k, p_pg: m.pg, p_quote: m.quote, p_note: m.note || null, p_ver: m.ver || null }); },
    removeMark: function (k) { return rpc('remove_mark', { p_key: key, p_k: k }); },
    /* 지은이만: 기록 전체(초대 주소의 열쇠까지)와, 사람 숨기기 */
    authorExport: function () { return rpc('author_export', { p_key: key }); },
    hide: function (id, hidden) { return rpc('hide_member', { p_key: key, p_id: id, p_hidden: !!hidden }); },
    /* 책 파일은 공개되지 않은 보관함에 있다. 책 함수가 열쇠를 확인하고 잠깐 쓸 주소를 준다.
       열쇠 없이 물으면 프롤로그까지만 추린 본문(book)과 거기 쓰인 그림의 주소만 준다 */
    book: function () {
      return fetch(C.supabaseUrl.replace(/\/+$/, '') + '/functions/v1/book', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(key ? { key: key } : {})
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j.url) throw fail(/^(invalid_key|no_book|no_preview)$/.test(j.error) ? (j.error === 'invalid_key' && !key ? 'no_preview' : j.error) : 'server');
          return { ver: j.ver, get: function (path) { return j.url[path] || null; }, book: j.book || null };
        });
      }, function () { throw fail('network'); });
    },
    reset: function () { local('al-key', null); }
  };

  /* ── 시연용 기록 ───────────────────────────────────── */
  var demoGuest = /[?&]guest\b/.test(location.search);
  function demoMyUses() { var o = null; try { o = JSON.parse(session('al-uses') || 'null'); } catch (e) { o = null; } return o && typeof o === 'object' ? o : {}; }
  var demo = {
    start: function () {
      var D = Al.DEMO, inviter = Al.people.filter(function (p) { return p.id === D.inviter; })[0];
      if (demoGuest) {   /* 초대 없이 둘러보는 사람의 화면: 이름을 지우고 모양만 */
        return Promise.resolve({ state: 'guest', invalid: false, world: toGuestWorld({ people: Al.people.map(function (p) { return { id: p.id, parent: p.parent, rel: p.rel, progress: p.progress, review: !!p.review }; }) }) });
      }
      var people = Al.people.slice(), joined = session('al-in') === '1' && !/[?&]door\b/.test(location.search);
      var pages = list(session('al-pages'));
      var me = { name: session('al-name') || D.name, rel: D.rel, parent: D.inviter, progress: pages.length / Al.BOOK.pages, place: parseInt(session('al-place'), 10) || 0, pages: pages, marks: list(session('al-marks')) };
      if (joined) people.push({ id: 'me', name: me.name, parent: me.parent, rel: me.rel, progress: me.progress, review: null });
      var uses = { me: demoMyUses() };
      (Al.DEMO_USES || []).forEach(function (u) { (uses[u[0]] = uses[u[0]] || {})[u[1]] = u[2]; });
      return Promise.resolve({
        state: joined ? 'in' : 'invited',
        world: { people: people, pendings: [], meId: 'me', isAuthor: false, guest: false, me: me, inviter: { id: inviter.id, name: inviter.name }, uses: uses }
      });
    },
    join: function (name) { session('al-in', '1'); session('al-name', name); return Promise.resolve({ status: 'in' }); },
    createInvite: function () {
      var code = Math.random().toString(16).slice(2, 10);
      return Promise.resolve({ id: null, link: location.origin + location.pathname + '#k=시연용-' + code });
    },
    revokeInvite: function () { return Promise.resolve(true); },
    saveReview: function (r) { return Promise.resolve(r.url ? { kind: 'link', open: !!r.open, text: r.body || '다른 곳에 남긴 글', url: r.url } : { kind: 'text', open: !!r.open, text: r.body }); },
    saveUse: function (f, r) {
      var rv = r.url ? { kind: 'link', open: !!r.open, text: r.body || '다른 곳에 남긴 글', url: r.url } : { kind: 'text', open: !!r.open, text: r.body };
      var o = demoMyUses(); o[f] = rv; session('al-uses', JSON.stringify(o));
      return Promise.resolve(rv);
    },
    removeUse: function (f) { var o = demoMyUses(); delete o[f]; session('al-uses', JSON.stringify(o)); return Promise.resolve(true); },
    saveRead: function (place, pages) {
      session('al-place', String(place)); session('al-pages', JSON.stringify(pages || []));
      return Promise.resolve((pages || []).length / Al.BOOK.pages);
    },
    saveMark: function (m) {
      var a = list(session('al-marks')).filter(function (x) { return x.k !== m.k; });
      a.push({ k: m.k, pg: m.pg, quote: m.quote, note: m.note || null }); session('al-marks', JSON.stringify(a));
      return Promise.resolve(m);
    },
    removeMark: function (k) { session('al-marks', JSON.stringify(list(session('al-marks')).filter(function (x) { return x.k !== k; }))); return Promise.resolve(true); },
    authorExport: function () { return Promise.reject(fail('not_author')); },
    hide: function () { return Promise.reject(fail('not_author')); },
    /* 시연용: 저장소에 올리지 않는 book-local 폴더가 있을 때만(지은이 컴퓨터에서 시험할 때) 책이 펼쳐진다.
       둘러보는 사람의 시연(?guest)에서는 책 함수가 하는 것처럼 프롤로그까지만 추려서 준다 */
    book: function () {
      function get(path) { return 'book-local/' + path; }
      if (!demoGuest) return fetch('book-local/book.json', { method: 'HEAD' }).then(function (r) {
        if (!r.ok) throw fail('demo');
        return { ver: 'local', get: get, book: null };
      }, function () { throw fail('demo'); });
      return fetch('book-local/book.json').then(function (r) { if (!r.ok) throw fail('demo'); return r.json(); }, function () { throw fail('demo'); }).then(function (b) {
        var cut = 0, i, T = b.toc || [];
        for (i = 0; i < T.length; i++) if (T[i].lv === 0 && /^프롤로그/.test(T[i].x)) break;
        for (i = i + 1; i < T.length; i++) if (T[i].lv === 0) { cut = T[i].pg; break; }
        if (!cut) throw fail('no_preview');
        return { ver: 'local~p', get: get, book: {
          v: b.v, title: b.title, pages: b.pages, preview: cut, cover: { front: b.cover && b.cover.front },
          blocks: b.blocks.filter(function (x) { return x.pg < cut && x.t !== 'back'; }),
          toc: T.map(function (t) { return { pg: t.pg, lv: t.lv, x: t.x }; })
        } };
      });
    },
    reset: function () { try { sessionStorage.clear(); } catch (e) { /* 무시 */ } }
  };

  var impl = REAL ? real : demo;
  ['start', 'join', 'saveRead', 'book', 'createInvite', 'revokeInvite', 'saveReview', 'saveUse', 'removeUse', 'saveMark', 'removeMark', 'authorExport', 'hide', 'reset'].forEach(function (k) { S[k] = impl[k]; });
  S.linkFor = linkFor;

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
      empty: '감상을 적거나, 글의 주소를 붙여 주십시오.',
      bad_mark: '이 문단은 표시하지 못했습니다. 다른 문단을 골라 주십시오.',
      long_note: '쪽지는 300자까지 적을 수 있습니다.',
      many_marks: '표시가 많이 쌓였습니다. 앞서 남긴 표시를 지운 뒤 다시 남겨 주십시오.',
      not_author: '지은이만 볼 수 있는 기록입니다.',
      bad_frame: '이 프레임에는 아직 기록을 남길 수 없습니다.',
      empty_use: '써 본 일을 적거나, 그 일을 적은 글의 주소를 붙여 주십시오.',
      long_use: '기록은 600자까지 적을 수 있습니다.'
    })[c] || '잠시 문제가 생겼습니다. 다시 해 주십시오.';
  };
})();
