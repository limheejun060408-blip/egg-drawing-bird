/* 알을 그리는 새 · 지도 위의 쪽지와 단추들 */
(function () {
  'use strict';
  var Al = window.Al, U = Al.universe, P = Al.planets, S = Al.source;
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function narrow() { return window.innerWidth <= 720; }
  function pct(v) { return Math.round(v * 100); }
  /* 받침이 있으면 '이라', 없으면 '라' */
  function ira(word) { var c = word.charCodeAt(word.length - 1); return (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0) ? '이라' : '라'; }
  /* 받침이 있으면 '을', 없으면 '를' */
  function eul(word) { var c = word.charCodeAt(word.length - 1); return (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0) ? '을' : '를'; }

  var body = document.body, card = $('#card'), sheet = $('#invite'), door = $('#door'), closed = $('#closed'), notes = $('#notes'), room = $('#room'), roomBtn = $('#room-open'), arms = $('#arms');
  /* 책의 프레임을 써 본 기록: {사람 id: {프레임 id: 감상과 같은 꼴}} */
  var usesBy = {};
  var cardId = null, reviewOpen = false, myProgress = 0, myPlace = 0, rulesShown = false, pendingHatch = false;
  /* 머물러 읽은 쪽들(인쇄본 쪽 번호), 1부의 쪽을 모두 읽었는지, 갸웃한 자리들 */
  var myPages = [], myPart1 = false, myMarks = [];
  /* 이 기기에 남겨 두는 작은 기억. 시연에서는 창을 닫으면 사라지게 */
  function mem(k, v) {
    try { var st = S.demo ? sessionStorage : localStorage; if (v === undefined) return st.getItem(k); if (v === null) st.removeItem(k); else st.setItem(k, v); }
    catch (e) { return null; }
    return null;
  }
  var world = null, myId = 'me', amAuthor = false;
  var guest = false;   /* 초대 주소 없이 둘러보는 사람. 이름 없는 우주의 모양과 프롤로그까지만 본다 */
  /* 1부(0쪽부터 Al.PART1_LAST쪽까지) 가운데 읽은 쪽 수 */
  function part1Of(pages) { var seen = {}, c = 0; (pages || []).forEach(function (p) { if (p >= 0 && p <= Al.PART1_LAST && !seen[p]) { seen[p] = 1; c++; } }); return c; }

  /* ── 알림 쪽지 ────────────────────────────────────── */
  function dismiss(n) { if (!n || !n.isConnected) return; n.classList.add('is-out'); setTimeout(function () { n.remove(); }, 520); }
  function note(text, ms) {
    Array.prototype.slice.call(notes.querySelectorAll('.note:not(.rules)')).forEach(dismiss);
    var n = el('p', 'slip note', text); notes.appendChild(n);
    setTimeout(function () { dismiss(n); }, ms || 5200);
    return n;
  }
  Al.note = function (t, ms) { return note(t, ms); };
  var ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  var ICON_OUT = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 8.5l5-5M4.5 3.5h4v4"/></svg>';
  function xButton(label, fn) { var b = el('button', 'x'); b.type = 'button'; b.setAttribute('aria-label', label); b.innerHTML = ICON_X; b.addEventListener('click', fn); return b; }
  /* 기다리는 동안 단추를 잠근다 */
  function busy(btn, on) { btn.disabled = on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }

  /* 책을 끝까지 읽은 사람에게 건네는 규칙을 가볍게 알린다 */
  function showRules() {
    if (rulesShown) return; rulesShown = true;
    var n = el('section', 'slip note rules');
    n.appendChild(xButton('닫기', function () { dismiss(n); }));
    n.appendChild(el('h2', null, '이제 이 책을 건넬 수 있습니다.'));
    var ul = el('ul');
    ['한 번에 한 사람에게, 이름을 불러 건넵니다.', '초대장은 그 사람만 열 수 있습니다.', '이 소리가 닿았으면 하는 사람에게 건네 주십시오.'].forEach(function (t) { ul.appendChild(el('li', null, t)); });
    n.appendChild(ul);
    var acts = el('div', 'card-acts'), go = el('button', 'btn btn-main', '초대장 쓰기'); go.type = 'button';
    go.addEventListener('click', function () { dismiss(n); openInvite(); });
    acts.appendChild(go); n.appendChild(acts); notes.appendChild(n);
  }

  /* ── 말 만들기 ────────────────────────────────────── */
  function relLine(n) {
    if (n.id === 'author') return '지은이 ' + Al.AUTHOR.name;
    var p = U.node(n.parent), me = U.me(), rel = Al.RELS[n.rel].label;
    if (guest) return (p.id === 'author' ? '지은이의 ' : '건넨 사람의 ') + rel;   /* 둘러보는 사람에게는 이름이 오지 않는다 */
    var whose = p.id === 'author' ? (amAuthor ? '나의 ' : '지은이의 ') : (me && p.id === me.id) ? '나의 ' : p.name + ' 님의 ';
    return whose + rel;
  }
  function readLine(v) { return v <= 0 ? '아직 책을 펴지 않았습니다.' : v >= 1 ? '끝까지 읽었습니다.' : pct(v) + '%를 읽었습니다.'; }

  /* ── 행성 카드 ────────────────────────────────────── */
  function closeCard() { if (card.hidden) return; card.hidden = true; cardId = null; reviewOpen = false; U.select(null); }
  function renderCard(n) {
    var me = U.me(), isMe = me && n.id === me.id, head = el('div', 'card-head'), pic, txt = el('div');
    card.textContent = '';
    card.appendChild(xButton('닫기', closeCard));
    if (n.id === 'author') { pic = document.createElement('canvas'); pic.className = 'card-star'; }
    else if (n.isPending) pic = el('div', 'card-ghost');
    else { pic = document.createElement('canvas'); }
    head.appendChild(pic);
    txt.appendChild(el('h2', null, (n.name || '이어진 사람') + (isMe ? ' (나)' : '')));
    txt.appendChild(el('p', 'who', n.isPending ? '나의 ' + Al.RELS[n.rel].label + ' · 아직 열지 않은 초대' : relLine(n)));
    if (n.id !== 'author' && !n.isPending) {   /* 읽은 만큼 그어진 가는 선. 같은 내용은 아래 문장이 글로 말한다 */
      var bar = el('div', 'card-prog'), fill = el('i');
      bar.setAttribute('aria-hidden', 'true'); fill.style.width = (Math.max(0, Math.min(1, n.progress || 0)) * 100).toFixed(1) + '%';
      bar.appendChild(fill); txt.appendChild(bar);
    }
    head.appendChild(txt); card.appendChild(head);
    if (n.id === 'author') P.starThumb(pic, 68);
    else if (pic.tagName === 'CANVAS') P.thumb(pic, n.rel, { size: 68, variant: n.variant, ring: !!n.review, bright: P.brightOf(n.progress) });

    if (n.id === 'author') {
      card.appendChild(el('p', 'facts', '이 책이 처음 건네진 자리입니다. 지금 ' + (U.nodes().length - 1) + '명이 이어져 있습니다.'));
      var aa = el('div', 'card-acts'); branchButton(n, aa); if (aa.firstChild) card.appendChild(aa);
      addArms(n, amAuthor);
      return;
    }
    if (n.isPending) {
      card.appendChild(el('p', 'facts', n.name + ' 님이 초대장을 열고 이름을 적으면, ' + (amAuthor ? '알' : '당신의 행성') + '에서 선이 그어집니다.'));
      var pa = el('div', 'card-acts'), back = el('button', 'btn btn-ink', '초대 거두기');
      back.type = 'button';
      if (S.demo) {
        var acc = el('button', 'btn-demo', '시연: ' + n.name + ' 님이 초대장을 연 것으로 해 보기'); acc.type = 'button';
        acc.addEventListener('click', function () {
          var id = n.id, name = n.name; card.hidden = true; cardId = null;
          body.classList.add('is-arriving');
          U.acceptPending(id).then(function () { body.classList.remove('is-arriving'); buildList(); seenNow(); return U.home(1100); }).then(function () { note(name + ' 님과 이어졌습니다.'); });
        });
        pa.appendChild(acc);
      }
      back.addEventListener('click', function () {
        var name = n.name, id = n.id;
        /* 되돌릴 수 없으니 한 번 더 묻는다. 몇 초 안에 다시 누르지 않으면 원래대로 */
        if (!back.dataset.sure) {
          back.dataset.sure = '1'; back.textContent = '한 번 더 누르면 거둡니다';
          setTimeout(function () { if (back.isConnected && !back.disabled) { delete back.dataset.sure; back.textContent = '초대 거두기'; } }, 4000);
          return;
        }
        busy(back, true);
        S.revokeInvite(id).then(function () {
          U.removePending(id); card.hidden = true; cardId = null; note(name + ' 님에게 쓴 초대를 거두었습니다.');
        }, function (e) { busy(back, false); note(S.message(e)); });
      });
      pa.appendChild(back); card.appendChild(pa);
      return;
    }
    var passed = n.children.length;
    card.appendChild(el('p', 'facts', readLine(n.progress) + (passed ? ' ' + passed + '명에게 건넸습니다.' : '')));
    if (guest) {
      if (n.review) card.appendChild(el('blockquote', 'muted', '감상을 남겼습니다.'));
      card.appendChild(el('p', 'muted guest-fine', '이름과 감상은 이어진 사람에게만 보입니다.'));
      var ga = el('div', 'card-acts'); branchButton(n, ga); if (ga.firstChild) card.appendChild(ga);
      return;
    }

    var canSee = n.review && (n.review.open || isMe || (amAuthor && (n.review.text || n.review.url)));
    if (canSee) {
      var q = el('blockquote');
      if (n.review.kind === 'link') {
        /* 다른 사람이 적은 주소다. http(s)가 아니면(javascript: 등) 링크로 만들지 않는다 */
        var safe = /^https?:\/\//i.test(n.review.url || '') ? n.review.url : '#';
        var a = el('a', 'review-link'); a.href = safe; a.rel = 'noopener noreferrer'; if (safe !== '#') a.target = '_blank';
        a.appendChild(el('span', null, n.review.text)); a.insertAdjacentHTML('beforeend', ICON_OUT); q.appendChild(a);
        if (safe === '#') a.addEventListener('click', function (e) { e.preventDefault(); note(S.demo ? '시연용 감상이라 이어진 글이 없습니다.' : '이 감상에는 열 수 있는 주소가 없습니다.'); });
      } else q.textContent = n.review.text;
      card.appendChild(q);
      if (!n.review.open) card.appendChild(el('p', 'muted', isMe ? '지은이에게만 보입니다.' : '지은이에게만 남긴 감상입니다.'));
    } else if (n.review) {
      card.appendChild(el('blockquote', 'muted', '지은이에게만 남긴 감상이 있습니다.'));
    }

    if (isMe) {
      if (reviewOpen) { card.appendChild(reviewForm(n)); return; }
      var acts = el('div', 'card-acts'), w = el('button', 'btn btn-ink', n.review ? '감상 고치기' : '감상 남기기'); w.type = 'button';
      w.addEventListener('click', function () { reviewOpen = true; renderCard(n); var t = card.querySelector('textarea'); if (t) t.focus(); });
      acts.appendChild(w); branchButton(n, acts); card.appendChild(acts);
    } else {
      var oa = el('div', 'card-acts'); branchButton(n, oa); if (oa.firstChild) card.appendChild(oa);
    }
    addArms(n, isMe);
  }
  /* 카드 아래의 '책의 프레임': 내 카드에는 모든 프레임의 이름을, 남의 카드에는 그 사람이 써 본 프레임의 이름만 둔다 */
  function addArms(n, isMe) {
    if (guest) return;
    var mine = usesOf(n.id), list = Al.FRAMES.filter(function (f) { return isMe || mine[f.id]; });
    if (!list.length) return;
    var box = el('div', 'card-arms');
    box.appendChild(el('h3', null, '책의 프레임'));
    box.appendChild(el('p', 'muted', isMe ? '프레임을 누르면 쓰임을 보고, 써 본 일을 남길 수 있습니다.' : (n.id === 'author' ? '지은이가' : n.name + ' 님이') + ' 써 본 프레임입니다.'));
    var ul = el('ul', 'arm-chips');
    list.forEach(function (f) {
      var li = el('li'), b = el('button', 'arm-chip' + (isMe && mine[f.id] ? ' is-used' : ''), f.name); b.type = 'button';
      if (isMe && mine[f.id]) b.appendChild(el('span', 'sr-only', ', 기록을 남겼습니다'));
      b.addEventListener('click', function () { openArms(f.id, b, n.id); });
      li.appendChild(b); ul.appendChild(li);
    });
    box.appendChild(ul); card.appendChild(box);
  }
  /* 이 사람에게서 뻗어 나간 가지를 차례로 비춘다. 이어진 사람이 있을 때만 */
  function branchButton(n, box) {
    var me = U.me(), isMe = me && n.id === me.id, cnt = U.descendants(n.id).length;
    if (!cnt) return;
    var b = el('button', 'btn btn-ink', isMe ? '나에게서 이어진 은하 보기' : n.id === 'author' ? '알에서 이어진 은하 보기' : '이 행성에서 이어진 길 보기'); b.type = 'button';
    b.addEventListener('click', function () {
      closeCard();
      note((isMe ? '당신에게서' : n.id === 'author' ? '이 알에서' : n.name ? n.name + ' 님에게서' : '이 행성에서') + ' 모두 ' + cnt + '명이 이어졌습니다.', 7000);
      U.showBranch(n.id);
    });
    box.appendChild(b);
  }
  function reviewForm(n) {
    var f = el('form', 'review-form'); f.noValidate = true;
    var l1 = el('label', 'field-label', '감상'), ta = document.createElement('textarea'); ta.rows = 4; ta.maxLength = 600; ta.placeholder = '오래 멈춘 자리, 고개를 갸웃한 자리를 적어 주십시오.';
    l1.appendChild(ta);
    var l2 = el('label', 'field-label', '다른 곳에 쓴 글이 있다면 그 주소'), url = document.createElement('input'); url.type = 'url'; url.placeholder = 'https://'; url.inputMode = 'url'; url.maxLength = 500;
    l2.appendChild(url);
    var fs = el('fieldset'); fs.appendChild(el('legend', null, '누가 읽을 수 있나요'));
    [['open', '이어진 모든 사람'], ['author', '지은이에게만']].forEach(function (o, i) {
      var l = el('label', 'radio'), r = document.createElement('input'); r.type = 'radio'; r.name = 'vis'; r.value = o[0]; r.checked = n.review ? (n.review.open ? i === 0 : i === 1) : i === 0;
      l.appendChild(r); l.appendChild(el('span', null, o[1])); fs.appendChild(l);
    });
    var err = el('p', 'err'); err.hidden = true; err.setAttribute('role', 'alert');
    var acts = el('div', 'card-acts'), ok = el('button', 'btn btn-main btn-small', '남기기'), no = el('button', 'btn btn-ink', '그만두기'); ok.type = 'submit'; no.type = 'button';
    acts.appendChild(ok); acts.appendChild(no);
    if (n.review) {
      if (n.review.kind === 'link') { url.value = n.review.url; if (n.review.text !== '다른 곳에 남긴 글') ta.value = n.review.text; }
      else ta.value = n.review.text;
    }
    f.appendChild(l1); f.appendChild(l2); f.appendChild(fs); f.appendChild(err); f.appendChild(acts);
    var start = ta.value + '|' + url.value;
    f.addEventListener('input', function () { f.dataset.dirty = ta.value + '|' + url.value !== start ? '1' : ''; });
    no.addEventListener('click', function () { reviewOpen = false; renderCard(n); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = ta.value.trim(), link = url.value.trim();
      if (!text && !link) { err.textContent = S.message({ code: 'empty' }); err.hidden = false; ta.focus(); return; }
      if (link && !/^https?:\/\/\S+\.\S+/.test(link)) { err.textContent = S.message({ code: 'bad_url' }); err.hidden = false; url.focus(); return; }
      var open = f.querySelector('input[name="vis"]:checked').value === 'open';
      busy(ok, true); err.hidden = true;
      S.saveReview({ body: text, url: link, open: open }).then(function (review) {
        U.setReview(n.id, review);
        reviewOpen = false; renderCard(n); buildList(); updateActs();
        note(open ? '감상을 남겼습니다. 당신의 행성에 고리가 생겼습니다.' : '감상을 지은이에게만 남겼습니다. 당신의 행성에 고리가 생겼습니다.');
      }, function (er) { busy(ok, false); err.textContent = S.message(er); err.hidden = false; });
    });
    return f;
  }
  function placeCard() {
    if (card.hidden || narrow() || !cardId) return;
    var s = U.screenOf(cardId); if (!s) return;
    var w = card.offsetWidth, h = card.offsetHeight, gap = 20, x = s.x + s.r + gap, y;
    if (x + w > window.innerWidth - 16) x = s.x - s.r - gap - w;
    if (x < 16) x = 16;
    y = Math.max(16, Math.min(window.innerHeight - h - 16, s.y - Math.min(h * 0.32, 64)));
    card.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }
  U.onFrame = placeCard;
  U.onSelect = function (n) {
    if (!n) { if (!card.hidden) { card.hidden = true; cardId = null; reviewOpen = false; } return; }
    if (!sheet.hidden) closeInvite(true);
    if (cardId !== n.id) reviewOpen = false;
    Array.prototype.slice.call(notes.querySelectorAll('.note:not(.rules)')).forEach(dismiss);
    cardId = n.id; renderCard(n); card.hidden = false; placeCard();
  };

  /* ── 아래쪽 단추들 ────────────────────────────────── */
  var bookBtn = $('#open-book'), inviteBtn = $('#open-invite'), reviewBtn = $('#open-review');
  function canInvite() { return amAuthor || myPart1; }
  /* 아래 단추는 읽기 → 감상 → 건네기 차례로 놓는다. 단추 밑 작은 글은 '언제' 누르는지를 말하고,
     지금 할 차례인 단추 하나만 산호색이다: 읽는 동안은 책, 다 읽고 감상이 없으면 감상, 그다음은 초대장 */
  function setAct(btn, label, sub, main) {
    btn.querySelector('span').textContent = label;
    var s = btn.querySelector('small'); s.textContent = sub || ''; s.hidden = !sub;
    btn.classList.toggle('btn-main', !!main); btn.classList.toggle('btn-line', !main);
  }
  function updateActs() {
    if (guest) {
      setAct(bookBtn, '프롤로그 읽기', '초대 없이 여기까지', true);
      setAct(inviteBtn, '받은 초대 열기', '주소를 붙여 넣습니다', false);
      reviewBtn.hidden = true; return;
    }
    var me = U.me(), reviewed = !!(me && me.review), done = myProgress >= 1;
    setAct(bookBtn, amAuthor || myProgress <= 0 ? '책 펼치기' : done ? '다시 읽기' : '이어 읽기',
      amAuthor ? '' : myProgress <= 0 ? '처음부터 읽습니다' : done ? '끝까지 읽었습니다' : pct(myProgress) + '%를 읽었습니다',
      amAuthor || !done);
    reviewBtn.hidden = amAuthor || !me;
    setAct(reviewBtn, reviewed ? '감상 고치기' : '감상 남기기', reviewed ? '책의 프레임도 이곳에' : done ? '다 읽은 지금' : '읽는 중에도 언제든', !amAuthor && done && !reviewed);
    setAct(inviteBtn, '초대장 쓰기', canInvite() ? '한 번에 한 사람에게' : '1부를 다 읽으면 열립니다', !amAuthor && done && reviewed);
    if (canInvite()) inviteBtn.removeAttribute('aria-disabled'); else inviteBtn.setAttribute('aria-disabled', 'true');
  }
  /* 감상 남기기: 내 행성으로 가서 카드를 연다. 카드에 감상과 책의 프레임이 함께 있다 */
  reviewBtn.addEventListener('click', function () {
    if (!U.me()) return;
    closeInvite(true);
    U.centerOn(myId, { dur: 500 }); U.select(myId);
    setTimeout(function () { var w = card.querySelector('.card-acts .btn'); if (w) w.focus({ preventScroll: true }); }, 60);
  });
  bookBtn.addEventListener('click', function () {
    closeCard(); closeInvite(true);
    Array.prototype.slice.call(notes.querySelectorAll('.note:not(.rules)')).forEach(dismiss);
    Al.reader.open({
      guest: guest, place: myPlace, progress: myProgress, pages: myPages, part1: myPart1, marks: myMarks,
      onProgress: function (v, p1) { setProgress(v, false, p1); },
      onSave: function (place, pages) { myPlace = place; myPages = pages; S.saveRead(place, pages).catch(function () { /* 다음 쪽에서 다시 남긴다 */ }); },
      onMark: function (m) { return S.saveMark(m).then(function () { myMarks = myMarks.filter(function (x) { return x.k !== m.k; }).concat([m]); }); },
      onUnmark: function (k) { return S.removeMark(k).then(function () { myMarks = myMarks.filter(function (x) { return x.k !== k; }); }); },
      onGate: function () { openClosed(); },
      onClose: function (v, place) {
        if (guest) myPlace = place;
        U.resume(); dropOv('reader'); updateActs();
        if (pendingHatch) { pendingHatch = false; setTimeout(playHatch, 700); }
      }
    });
    if (Al.reader.isOpen) {
      pushOv('reader');
      /* 책이 화면을 다 덮고 나면, 가려진 우주는 그리지 않는다(책을 덮을 때 다시 그린다) */
      setTimeout(function () { if (Al.reader.isOpen) U.pause(); }, 800);
    }
  });
  inviteBtn.addEventListener('click', function () {
    if (guest) { openClosed(); return; }
    if (!canInvite()) { note('1부를 다 읽으면 초대장을 쓸 수 있습니다. 지금은 1부의 ' + Math.min(99, Math.floor(part1Of(myPages) / (Al.PART1_LAST + 1) * 100)) + '%를 읽었습니다.'); return; }
    openInvite();
  });
  $('#z-in').addEventListener('click', function () { U.zoomBy(1.4); });
  $('#z-out').addEventListener('click', function () { U.zoomBy(1 / 1.4); });
  $('#z-home').addEventListener('click', function () { U.home(); });
  /* 입체와 평면. 지금 보는 쪽이 채워진 두 칸 알약 */
  var dimSeg = $('#z-dim');
  function syncDim() {
    var solid = U.isSolid();
    Array.prototype.forEach.call(dimSeg.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', (b.dataset.solid === '1') === solid ? 'true' : 'false'); });
    $('#sky').setAttribute('aria-label', '책이 건네진 길을 그린 지도입니다. ' + (solid
      ? '끌어서 돌려 보고, 휠이나 두 손가락으로 확대합니다. 화살표 글쇠로 돌리고, Shift와 화살표로 옮기고, 더하기와 빼기로 확대합니다.'
      : '끌어서 움직이고, 휠이나 두 손가락으로 확대합니다. 화살표와 더하기, 빼기 글쇠로도 움직입니다.'));
  }
  dimSeg.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var want = b.dataset.solid === '1'; if (want !== U.isSolid()) U.setSolid(want); syncDim();
  });

  /* 읽은 분량이 바뀌었다. 저장은 책 화면이 읽던 자리와 함께 따로 한다. p1: 1부의 쪽을 모두 읽었는지(모르면 비워 둔다) */
  function setProgress(v, quiet, p1) {
    var before = myProgress, could = canInvite();
    myProgress = v; if (p1 != null) myPart1 = !!p1;
    U.setProgress(myId, v); updateActs();
    if (quiet) return;
    if (!could && canInvite()) showRules();
    if (before < 1 && v >= 1) { if (Al.reader.isOpen) pendingHatch = true; else playHatch(); }
    if (cardId === myId && !reviewOpen) renderCard(U.me());
  }

  /* ── 초대장 쓰기 ──────────────────────────────────── */
  var invForm = $('#invite-form'), invDone = $('#invite-done'), invName = $('#inv-name'), invRels = $('#inv-rels'), invSubmit = invForm.querySelector('button[type="submit"]'), relLook, lastInvite = null;
  function chosenRel() { var r = invRels.querySelector('input:checked'); return r ? r.value : null; }
  function syncGhost() {
    var rel = chosenRel(); U.setGhost({ name: invName.value.trim(), rel: rel });
    relLook.textContent = rel ? Al.RELS[rel].look : '';
  }
  function sheetOffset() {
    if (narrow()) return [0, -Math.round(Math.min(sheet.offsetHeight, window.innerHeight * 0.78) / 2) + 26];
    return [-Math.round((sheet.offsetWidth + 24) / 2), 0];
  }
  function openInvite() {
    if (Al.reader.isOpen) Al.reader.close();
    closeCard();
    invForm.reset(); invForm.hidden = false; invDone.hidden = true; busy(invSubmit, false);
    $('#inv-name-err').hidden = true; $('#inv-rel-err').hidden = true;
    sheet.hidden = false; sheet.scrollTop = 0; body.classList.add('is-inviting');
    U.setGhost({ name: '', rel: null }); relLook.textContent = '';
    var o = sheetOffset(); U.setOffset(o[0], o[1]);
    if (!narrow()) invName.focus();
  }
  function closeInvite(keepFocus) {
    if (sheet.hidden) return;
    sheet.hidden = true; body.classList.remove('is-inviting'); U.setGhost(null); U.setOffset(0, 0);
    if (!keepFocus) inviteBtn.focus();
  }
  $('#invite-x').addEventListener('click', function () { closeInvite(); });
  invName.addEventListener('input', function () { $('#inv-name-err').hidden = true; syncGhost(); });
  invForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = invName.value.trim(), rel = chosenRel(), e1 = $('#inv-name-err'), e2 = $('#inv-rel-err');
    e1.hidden = e2.hidden = true;
    if (!name) { e1.textContent = '건넬 사람의 이름을 적어 주십시오.'; e1.hidden = false; invName.focus(); return; }
    if (!rel) { e2.textContent = S.message({ code: 'bad_rel' }); e2.hidden = false; invRels.querySelector('input').focus(); return; }
    busy(invSubmit, true);
    S.createInvite(name, rel).then(function (res) {
      U.addPending({ id: res.id, name: name, rel: rel });
      lastInvite = { name: name, link: res.link };
      $('#invite-done-h').textContent = name + ' 님에게 건넬 초대장입니다.';
      $('#invite-done-lead').textContent = '이 주소는 ' + name + ' 님에게만 보내 주십시오. 열고 이름을 적으면 ' + (amAuthor ? '알' : '당신의 행성') + '에서 선이 그어집니다.';
      $('#inv-addr').textContent = res.link;
      /* 휴대폰처럼 바로 보낼 수 있으면 '보내기'가 주된 일이 된다. 산호색은 한 화면에 하나만 */
      var canShare = !!navigator.share, sh = $('#inv-share'), cp = $('#inv-copy');
      sh.hidden = !canShare;
      sh.className = 'btn ' + (canShare ? 'btn-main' : 'btn-ink');
      if (canShare && sh.nextElementSibling !== cp) cp.parentNode.insertBefore(sh, cp);
      $('#inv-back').className = 'btn ' + (canShare ? 'btn-ink inv-back-quiet' : 'btn-main');
      $('#inv-demo-fine').hidden = !S.demo;
      invForm.hidden = true; invDone.hidden = false; $('#invite-done-h').focus();
    }, function (er) {
      busy(invSubmit, false);
      var target = er.code === 'bad_name' ? e1 : e2; target.textContent = S.message(er); target.hidden = false;
    });
  });
  $('#inv-copy').addEventListener('click', function () {
    var t = $('#inv-addr').textContent, b = this;
    function done() { b.textContent = '복사했습니다'; setTimeout(function () { b.textContent = '주소 복사'; }, 2200); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { note('주소를 복사하지 못했습니다. 길게 눌러 직접 복사해 주십시오.'); });
    else note('주소를 복사하지 못했습니다. 길게 눌러 직접 복사해 주십시오.');
  });
  $('#inv-share').addEventListener('click', function () {
    if (!lastInvite || !navigator.share) return;
    navigator.share({ title: '알을 그리는 새', text: lastInvite.name + ' 님, 「알을 그리는 새」를 건넵니다.\n이 주소는 ' + lastInvite.name + ' 님만 열 수 있습니다. 1부를 다 읽고 나면 ' + lastInvite.name + ' 님도 이 책을 다른 사람에게 건넬 수 있고, 그 사람들은 ' + lastInvite.name + ' 님에게서 이어집니다.', url: lastInvite.link }).catch(function (e) {
      if (e && e.name === 'AbortError') return;   /* 보내기 창을 그냥 닫았을 때 */
      $('#inv-copy').click();                     /* 보내지 못했으면 주소라도 복사해 둔다 */
    });
  });
  $('#inv-back').addEventListener('click', function () { closeInvite(); note((amAuthor ? '알' : '당신의 행성') + ' 곁에 빈자리가 생겼습니다. 초대장이 열리면 선이 그어집니다.', 6500); });

  /* ── 범례와 관계 그림 ─────────────────────────────── */
  function buildRels() {
    var lg = $('#legend-rels'), dr = $('#door-rels');
    Al.REL_ORDER.forEach(function (key, i) {
      var r = Al.RELS[key], li = el('li'), c = document.createElement('canvas');
      li.appendChild(c); li.appendChild(el('b', null, r.label)); lg.appendChild(li);
      P.thumb(c, key, { size: 26 });

      var li2 = el('li'), c2 = document.createElement('canvas'); li2.dataset.rel = key;
      li2.appendChild(c2); li2.appendChild(document.createTextNode(r.label)); dr.appendChild(li2);
      P.thumb(c2, key, { size: 34 });

      var lab = el('label'), inp = document.createElement('input'), c3 = document.createElement('canvas');
      inp.type = 'radio'; inp.name = 'rel'; inp.value = key;
      lab.appendChild(inp); lab.appendChild(c3); lab.appendChild(el('b', null, r.label)); invRels.appendChild(lab);
      P.thumb(c3, key, { size: 48, variant: i % P.VARIANTS });
      inp.addEventListener('change', function () { $('#inv-rel-err').hidden = true; syncGhost(); });
    });
    relLook = el('p', 'rel-look'); relLook.setAttribute('aria-live', 'polite'); invRels.parentNode.appendChild(relLook);
    P.thumb($('#key-ring'), 'teacher', { size: 34, ring: true });
    P.starThumb($('#key-star'), 28);
    var lt = $('#legend-toggle'), legend = $('#legend');
    lt.addEventListener('click', function () { var open = legend.classList.toggle('is-open'); lt.setAttribute('aria-expanded', open ? 'true' : 'false'); });
  }
  function closeLegend() { var lg = $('#legend'); if (!lg.classList.contains('is-open')) return; lg.classList.remove('is-open'); $('#legend-toggle').setAttribute('aria-expanded', 'false'); }
  $('#sky').addEventListener('pointerdown', closeLegend);

  /* 글쇠로 행성을 고르는 사람을 위한 목록 */
  function buildList() {
    var ul = $('#sky-list'); ul.textContent = '';
    U.nodes().forEach(function (n) {
      var li = el('li'), b = el('button', null, (n.name || '이어진 사람') + ', ' + relLine(n) + (n.id === 'author' ? '' : ', ' + readLine(n.progress))); b.type = 'button';
      b.addEventListener('focus', function () { U.centerOn(n.id, { dur: 500 }); U.select(n.id); });
      b.addEventListener('click', function () { U.select(n.id); });
      li.appendChild(b); ul.appendChild(li);
    });
  }

  /* ── 끝까지 읽은 순간: 알이 깨지고 새가 날아간다 ───── */
  function playHatch() {
    if (amAuthor || !U.me()) return Promise.resolve();
    closeCard(); if (!sheet.hidden) closeInvite(true);
    Array.prototype.slice.call(notes.querySelectorAll('.note')).forEach(dismiss);
    mem('al-hatched', '1');
    body.classList.add('is-arriving');
    return U.hatch().then(function () {
      body.classList.remove('is-arriving');
      /* 아직 감상이 없으면 내 행성 카드를 열어 둔다. '감상 남기기'가 바로 앞에 있게 */
      var me = U.me(), ask = me && !me.review;
      if (ask) U.select(myId);
      note('끝까지 읽었습니다. 알을 깨고 나온 새가, 이 책이 시작된 알로 날아갔습니다.' + (ask ? ' 남기고 싶은 말이 있다면 감상으로 남겨 주십시오.' : ''), 9000);
    });
  }

  /* ── 지난번 이후 나에게서 이어진 사람들 ─────────────── */
  function seenNow() { mem('al-seen', JSON.stringify(U.descendants(myId))); }
  function freshOnes() {
    var all = U.descendants(myId), raw = mem('al-seen'), seen = null;
    try { seen = raw ? JSON.parse(raw) : null; } catch (e) { seen = null; }
    mem('al-seen', JSON.stringify(all));
    if (!seen) return [];   /* 처음 기억하는 날에는 보여 줄 '그사이'가 없다 */
    return all.filter(function (id) { return seen.indexOf(id) < 0; });
  }
  function playNews(ids) {
    var names = ids.map(function (id) { return U.node(id); }).filter(Boolean).sort(function (a, b) { return a.depth - b.depth; }).map(function (n) { return n.name; });
    if (!names.length) return Promise.resolve();
    body.classList.add('is-arriving');
    return U.replayJoin(ids).then(function () {
      body.classList.remove('is-arriving'); buildList();
      var who = names[0] + ' 님' + (names.length > 1 ? ' 외 ' + (names.length - 1) + '명이' : '이');
      note('지난번 이후 ' + who + (amAuthor ? ' 새로 이어졌습니다.' : ' 당신에게서 이어졌습니다.'), 7500);
    });
  }
  /* 다시 들어온 뒤 차례로: 그사이 소식 → (처음 끝까지 읽었다면) 알이 깨짐 → 홈 화면 안내 */
  function afterEnter() {
    var fresh = freshOnes(), finished = !amAuthor && myProgress >= 1, hatchNow = finished && !mem('al-hatched');
    if (finished && !hatchNow) U.setHatched();
    if (fresh.length) U.hideFresh(fresh);
    if (!fresh.length && !hatchNow) { laterHint(true); return; }
    setTimeout(function () {
      var chain = Promise.resolve();
      if (fresh.length) chain = chain.then(function () { return playNews(fresh); });
      if (hatchNow) chain = chain.then(function () { return new Promise(function (r) { setTimeout(r, fresh.length ? 2600 : 0); }); }).then(playHatch);
      chain.then(function () { laterHint(false); });
    }, 1200);
  }

  /* ── 들어오는 길 ──────────────────────────────────── */
  function settle() {
    body.classList.remove('is-door', 'is-arriving'); U.setLocked(false); buildList(); updateActs();
    $('#demo').hidden = !S.demo || guest; body.classList.toggle('is-demo', S.demo && !guest);
    pinBtn.hidden = guest || !canPin();
    roomBtn.hidden = !amAuthor;
    guideBtn.hidden = guest;
    if (S.demo && !guest && !narrow()) $('#demo').open = true;
  }
  /* 이미 이어진 사람이 다시 왔다 */
  function enterIn() {
    door.hidden = true; closed.hidden = true;
    U.setMe(myId);
    world.pendings.forEach(function (p) { U.addPending(p); });
    U.home(0);
    myPlace = world.me.place || 0; myPages = (world.me.pages || []).slice(); myMarks = (world.me.marks || []).slice();
    usesBy = world.uses || {};
    myPart1 = part1Of(myPages) > Al.PART1_LAST;
    settle();
    setProgress(world.me.progress || 0, true);
    try {   /* 입체 지도를 처음 보는 사람에게 한 번만 */
      if (U.isSolid() && !localStorage.getItem('al-turn-hint')) { localStorage.setItem('al-turn-hint', '1'); setTimeout(function () { note('지도를 끌면 우주를 돌려 볼 수 있습니다. 오른쪽 아래 2D 단추로 평면 지도로 돌아갑니다.', 7000); }, 900); }
    } catch (e) { /* 저장소가 막혀 있으면 알리지 않는다 */ }
    $('#demo-read').value = pct(myProgress); $('#demo-read-out').textContent = pct(myProgress) + '%';
    afterEnter();
  }
  /* 초대장을 열고 이름을 적었다 */
  function arrive(name) {
    var spec = { id: 'me', name: name, parent: world.inviter.id, rel: world.me.rel, progress: 0, isMe: true };
    usesBy = world.uses || {};
    door.classList.add('is-leaving'); body.classList.remove('is-door'); body.classList.add('is-arriving');
    setTimeout(function () {
      door.hidden = true;
      U.connect(spec).then(function () {
        settle(); setProgress(0, true);
        mem('al-seen', '[]');
        /* 선이 그어진 것을 잠깐 보여 준 뒤, 이곳에서 할 수 있는 일을 펼친다 */
        bookBtn.focus({ preventScroll: true });
        setTimeout(function () { openGuide('arrive'); }, 700);
      });
    }, 620);
  }
  function showDoor() {
    var inviter = world.inviter, rel = Al.RELS[world.me.rel].label, submit = $('#door-form button[type="submit"]');
    $('#door-from').textContent = inviter.name;
    $('.door-from-again').textContent = inviter.name;
    $('#door-rel').textContent = rel + ira(rel);
    $('#door-name').value = world.me.name;
    $('#door-hint').textContent = inviter.name + ' 님이 적은 이름입니다. 고쳐도 되고, 실명이 아니어도 됩니다. 이름은 이어진 모든 사람에게 보입니다.';
    Array.prototype.forEach.call($('#door-rels').children, function (li) { li.classList.toggle('is-you', li.dataset.rel === world.me.rel); });
    P.thumb($('#door-planet'), world.me.rel, { size: narrow() ? 88 : 104, variant: 2, bright: 0.72, ang: -2.2 });
    U.setLocked(true); U.home(0, inviter.id);
    door.hidden = false;
    $('#door-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('#door-name').value.trim(), err = $('#door-err');
      if (!name) { err.textContent = '이 우주에서 불릴 이름을 한 글자 이상 적어 주십시오.'; err.hidden = false; $('#door-name').focus(); return; }
      err.hidden = true; busy(submit, true);
      S.join(name).then(function () { arrive(name); }, function (er) {
        busy(submit, false); err.textContent = S.message(er); err.hidden = false;
      });
    });
    $('#door-name').addEventListener('input', function () { $('#door-err').hidden = true; });
  }
  /* 초대 없이 둘러보는 사람: 문을 닫아걸지 않는다. 이름 없는 우주를 보고, 프롤로그까지 읽는다 */
  function enterGuest(r) {
    guest = true; body.classList.add('is-guest');
    door.hidden = true; closed.hidden = true;
    inviteBtn.removeAttribute('aria-disabled');
    $('#z-home').setAttribute('aria-label', '처음 자리로');
    U.home(0); settle();
    if (r.invalid) openClosed('invalid');
    else if (standalone) openClosed('standalone');
    else setTimeout(function () { note('이 책이 건네진 길을 그린 지도입니다. 가운데 알에서 책이 시작되었고, 행성은 읽는 사람들입니다. 초대받지 않아도 프롤로그까지는 읽을 수 있습니다.', 10000); }, 900);
  }
  function closedText(kind) {
    var h = $('#closed-h'), b = $('#closed-body');
    h.textContent = '이 책은 누군가에게서 건네받아야 열립니다.';
    $('#closed-label').textContent = guest && !kind ? '받은 초대 주소' : '받은 초대 주소가 있다면 여기에 붙여 넣어도 됩니다';
    if (kind === 'invalid') b.textContent = '이 초대 주소로는 들어올 수 없습니다. 주소가 끝까지 복사되었는지, 거두어진 초대는 아닌지 건넨 사람에게 물어봐 주십시오.';
    else if (kind === 'offline') b.textContent = '지금은 이 우주에 닿지 못했습니다. 잠시 뒤 같은 주소를 다시 열어 주십시오.';
    else if (kind === 'standalone') {
      h.textContent = '처음 한 번만, 받은 초대 주소를 붙여 넣어 주십시오.';
      b.textContent = '홈 화면의 아이콘은 브라우저와 따로 기억합니다. 한 번 붙여 넣으면 그다음부터는 아이콘으로 바로 들어옵니다.';
    } else if (guest) {
      h.textContent = '받은 초대 주소를 붙여 넣어 주십시오.';
      b.textContent = '책을 건넨 사람이 보내 준 주소를 붙여 넣으면, 그 사람의 행성에서 당신에게 선이 이어지고 책이 끝까지 펼쳐집니다. 초대장은 이 책을 읽은 사람이 한 번에 한 사람에게, 이름을 불러 씁니다.';
    } else b.textContent = '이곳은 이 책을 건네받은 사람들이 선으로 이어진 우주입니다. 책을 건넨 사람이 보내 준 초대 주소로 들어와 주십시오.';
    $('#closed-form').hidden = kind === 'offline';
    $('#closed-err').hidden = true;
  }
  /* 열쇠가 없거나 맞지 않는데 우주의 모양도 받아 오지 못했을 때: 문 앞에서 멈춘다 */
  function showClosed(kind) {
    door.hidden = true; closedText(kind === 'closed' && standalone ? 'standalone' : kind);
    $('#closed-x').hidden = true; closed.hidden = false; U.setLocked(true); U.home(0);
    $('#closed-h').focus();
  }
  /* 둘러보는 사람이 받은 초대 주소를 넣으려 할 때: 닫을 수 있는 쪽지 */
  function openClosed(kind) {
    closeCard(); closedText(kind);
    $('#closed-x').hidden = false; closed.hidden = false; U.setLocked(true);
    $('#closed-h').focus();
  }
  function closeClosed() {
    if (closed.hidden || !guest) return;
    closed.hidden = true; U.setLocked(false); inviteBtn.focus({ preventScroll: true });
  }
  $('#closed-x').addEventListener('click', closeClosed);
  closed.addEventListener('click', function (e) { if (e.target === closed) closeClosed(); });

  /* ── 홈 화면에 두기 ───────────────────────────────── */
  var UA = navigator.userAgent || '';
  var inKakao = /KAKAOTALK/i.test(UA), inOtherApp = !inKakao && /Instagram|FBAN|FBAV|Line\/|NAVER\(inapp|DaumApps|everytimeApp|; wv\)/i.test(UA);
  var isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), isAndroid = /Android/i.test(UA), inSamsung = /SamsungBrowser/i.test(UA);
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var installEvt = null, pin = $('#pin'), pinBtn = $('#pin-home');
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; if (!pin.hidden) openPin(); });
  /* 갤럭시(삼성 인터넷·크롬)가 '앱 설치'를 띄우려면 서비스 워커가 있어야 한다 */
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* 설치만 못 할 뿐 */ }); });
  }
  window.addEventListener('appinstalled', function () { installEvt = null; closePin(); note('홈 화면에 두었습니다. 이제 아이콘으로 바로 들어옵니다.'); });
  /* 아이폰 홈 화면 앱은 사파리와 기억을 따로 쓴다. 앱 정보(manifest)의 시작 주소는 모두 같아서 열쇠가 빠지므로,
     아이폰에서는 앱 정보를 떼어 지금 주소(#k= 열쇠 포함)가 그대로 홈 화면 앱의 시작 주소가 되게 한다.
     이름·아이콘·전체 화면은 apple- 머리 태그가 맡는다. */
  if (isIOS && !standalone && /[#&]k=[0-9a-f]{32}/i.test(location.hash)) {
    var mf = document.querySelector('link[rel="manifest"]'); if (mf) mf.remove();
  }
  function canPin() { return !standalone && (isIOS || isAndroid || inKakao || inOtherApp || /[?&]pin\b/.test(location.search)); }
  function copyText(t, b, label) {
    function done() { b.textContent = '복사했습니다'; setTimeout(function () { b.textContent = label; }, 2200); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { note('주소를 복사하지 못했습니다. 주소창을 길게 눌러 직접 복사해 주십시오.'); });
    else note('주소를 복사하지 못했습니다. 주소창을 길게 눌러 직접 복사해 주십시오.');
  }
  function steps(list) { var ol = el('ol'); list.forEach(function (t) { ol.appendChild(el('li', null, t)); }); return ol; }
  function actBtn(cls, text, fn) { var b = el('button', 'btn ' + cls, text); b.type = 'button'; b.addEventListener('click', function () { fn(b); }); return b; }
  function openPin() {
    closeCard(); if (!sheet.hidden) closeInvite(true);
    var box = $('#pin-steps'), acts = $('#pin-acts'), link = location.href;
    box.textContent = ''; acts.textContent = '';
    if (inKakao) {
      box.appendChild(el('p', null, '카카오톡 안에서 연 화면은 홈 화면에 둘 수 없습니다. 먼저 휴대폰의 브라우저로 열어 주십시오.'));
      box.appendChild(el('p', 'fine', '브라우저가 열리면 오른쪽 위 ‘홈 화면에 두기’를 한 번 더 눌러 주십시오.'));
      acts.appendChild(actBtn('btn-main', '브라우저로 열기', function () { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(link); }));
    } else if (inOtherApp) {
      box.appendChild(el('p', null, '이 앱 안에서 연 화면은 홈 화면에 둘 수 없습니다. 화면 위나 아래의 메뉴에서 ‘다른 브라우저로 열기’를 눌러 주십시오.'));
      acts.appendChild(actBtn('btn-ink', '내 주소 복사', function (b) { copyText(link, b, '내 주소 복사'); }));
    } else if (isIOS) {
      box.appendChild(steps(['사파리 아래쪽(아이패드는 위쪽)의 공유 단추를 누릅니다. 네모에서 화살표가 위로 나오는 모양이고, 보이지 않으면 ⋯ 단추를 먼저 누릅니다.', '목록을 내려 ‘홈 화면에 추가’를 고릅니다.', '‘웹 앱으로 열기’가 보이면 켜 두고, 오른쪽 위의 ‘추가’를 누릅니다.']));
      box.appendChild(el('p', 'fine', '홈 화면의 알 아이콘을 누르면 주소창 없이 이 우주가 바로 열립니다. 혹시 처음 열 때 초대 주소를 물으면 붙여 넣을 수 있게, 내 주소를 복사해 두십시오.'));
      acts.appendChild(actBtn('btn-ink', '내 주소 복사', function (b) { copyText(link, b, '내 주소 복사'); }));
    } else if (installEvt) {
      box.appendChild(el('p', null, '아래 단추를 누르고 ‘설치’를 고르면 홈 화면에 알 아이콘이 생깁니다.'));
      acts.appendChild(actBtn('btn-main', '홈 화면에 추가', function () {
        var ev = installEvt; installEvt = null;
        ev.prompt(); ev.userChoice.then(function (c) { if (c && c.outcome !== 'accepted') installEvt = ev; });
      }));
    } else if (isAndroid && inSamsung) {
      box.appendChild(steps(['아래쪽 맨 오른쪽의 ≡ 메뉴를 누릅니다. (주소창에 내려받기 모양 단추가 보이면 그것을 눌러도 됩니다.)', '‘현재 페이지 추가’를 고릅니다.', '‘홈 화면’을 누르고 ‘추가’를 누릅니다.']));
    } else if (isAndroid) {
      box.appendChild(steps(['오른쪽 위의 ⋮ 메뉴를 누릅니다.', '‘앱 설치’ 또는 ‘홈 화면에 추가’를 고릅니다.', '‘설치’나 ‘추가’를 누릅니다.']));
    } else {
      box.appendChild(el('p', null, '휴대폰에서 초대 주소를 열면 홈 화면에 둘 수 있습니다. 컴퓨터에서는 이 화면을 즐겨찾기에 넣어 두십시오.'));
    }
    pin.hidden = false; $('#pin-h').focus();
  }
  function closePin() { if (pin.hidden) return; pin.hidden = true; pinBtn.focus({ preventScroll: true }); }
  pinBtn.addEventListener('click', openPin);
  $('#pin-x').addEventListener('click', closePin);
  /* 자주 올 사람에게 한 번만 알린다 */
  function pinHint() {
    if (!canPin() || mem('al-pin-hint') || !sheet.hidden || !card.hidden || Al.reader.isOpen || body.classList.contains('is-arriving')) return;
    mem('al-pin-hint', '1');
    note('자주 오시려면 오른쪽 위 ‘홈 화면에 두기’를 눌러 두십시오. 카카오톡에서 초대 주소를 다시 찾지 않아도 됩니다.', 8500);
  }
  /* ── 이곳에서 할 수 있는 일 ─────────────────────────
     처음 이어진 순간(그리고 이 안내가 생기기 전에 이어진 사람이 다시 왔을 때) 한 번 연다.
     '빛깔 읽는 법' 아래에서 언제든 다시 연다 */
  var guide = $('#guide'), guideBtn = $('#legend-guide');
  function guideSec(box, title, lines, act) {
    box.appendChild(el('h3', null, title));
    lines.forEach(function (t) { if (t) box.appendChild(el('p', null, t)); });
    if (act) { var a = el('div', 'guide-act'); a.appendChild(act); box.appendChild(a); }
  }
  function openGuide(kind) {
    if (guest) return;
    closeCard(); if (!sheet.hidden) closeInvite(true); closeLegend();
    if (!pin.hidden) closePin();
    mem('al-guide', '1'); if (canPin()) mem('al-pin-hint', '1');   /* 홈 화면에 두기도 이 안내가 함께 알린다 */
    var box = $('#guide-body'); box.textContent = '';
    $('#guide-h').textContent = kind === 'arrive' && world && world.inviter ? world.inviter.name + ' 님과 이어졌습니다.' : '이곳에서 할 수 있는 일';
    $('#guide-lead').textContent = (kind === 'arrive' ? '이곳에서 할 수 있는 일을 적어 둡니다. ' : '') + '이 안내는 ‘빛깔 읽는 법’에서 다시 볼 수 있습니다.';
    guideSec(box, '책 읽기', [
      '아래 맨 왼쪽 단추를 누르면 책을 처음부터 끝까지 이곳에서 읽습니다. 이 책은 파일로 나누어 주지 않아서, 읽는 곳은 이곳뿐입니다.',
      '머물러 읽은 쪽만큼 당신의 행성이 밝아집니다.',
      '읽다가 고개를 갸웃한 문단은 책 화면 위의 ‘갸웃’으로 지은이에게 남길 수 있습니다.'
    ]);
    var pinAct = null;
    if (canPin()) pinAct = actBtn('btn-ink', '홈 화면에 두기', function () { closeGuide(true); openPin(); });
    guideSec(box, '다시 들어오는 길', [
      '가입도 로그인도 없습니다. 받은 초대 주소가 당신의 열쇠입니다.',
      '노트북이나 패드에서도 같은 주소를 열면, 읽던 자리에서 이어 읽습니다.',
      canPin() ? '홈 화면에 두면 앱처럼 아이콘 하나로 바로 들어옵니다. 카카오톡에서 주소를 다시 찾지 않아도 됩니다.'
        : standalone ? '' : '이 화면을 즐겨찾기에 넣어 두면 주소를 다시 찾지 않아도 됩니다.'
    ], pinAct);
    var me = U.me();
    guideSec(box, '감상과 책의 프레임', [
      '아래 가운데 ‘감상 남기기’나 지도의 당신 행성을 누르면 감상을 남길 수 있습니다. 직접 쓴 글도 되고, 블로그 같은 곳에 쓴 글의 주소도 됩니다.',
      '이어진 모든 사람에게 보일지, 지은이에게만 보일지 고릅니다. 감상을 남기면 행성에 고리가 생깁니다.',
      '같은 곳의 ‘책의 프레임’에서는 이 책에 나오는 프레임 아홉 개를 하나씩 펼쳐 보고, 당신이 언제 어떻게 써 봤는지 남깁니다.'
    ], me && !amAuthor ? actBtn('btn-ink', '내 행성 열기', function () { closeGuide(true); U.select(myId); }) : null);
    guideSec(box, '건네기', [
      canInvite() && !amAuthor ? '1부를 다 읽어서, 지금 초대장을 쓸 수 있습니다.' : '1부를 다 읽으면 초대장을 쓸 수 있습니다.',
      '한 번에 한 사람에게, 이름을 불러 건넵니다. 당신이 건넨 사람은 당신의 행성에서 이어집니다.'
    ]);
    var acts = el('div', 'guide-acts');
    acts.appendChild(actBtn('btn-main', bookBtn.querySelector('span').textContent, function () { closeGuide(true); bookBtn.click(); }));
    acts.appendChild(actBtn('btn-ink', '지도 둘러보기', function () { closeGuide(); }));
    box.appendChild(acts);
    guide.hidden = false; guide.scrollTop = 0; $('#guide-h').focus({ preventScroll: true });
  }
  function closeGuide(keepFocus) {
    if (guide.hidden) return;
    guide.hidden = true;
    if (!keepFocus) (guideBtn.offsetParent ? guideBtn : bookBtn).focus({ preventScroll: true });
  }
  $('#guide-x').addEventListener('click', function () { closeGuide(); });
  guideBtn.addEventListener('click', function () { openGuide('again'); });
  /* 다른 것이 열려 있지 않을 때만 */
  function quietNow() { return sheet.hidden && card.hidden && pin.hidden && room.hidden && arms.hidden && guide.hidden && !Al.reader.isOpen && !body.classList.contains('is-arriving'); }
  /* 들어온 뒤의 한 번짜리 안내: 이 안내를 아직 못 본 사람에게는 이 안내를, 본 사람에게는 홈 화면에 두기를 */
  function laterHint(fast) {
    var needGuide = !amAuthor && !mem('al-guide');
    setTimeout(function () { if (needGuide) { if (quietNow()) openGuide('again'); } else pinHint(); }, needGuide ? (fast ? 1600 : 2400) : 9000);
  }

  /* 주소를 잃었거나, 홈 화면 아이콘으로 처음 열었을 때: 초대 주소를 붙여 넣는다 */
  $('#closed-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('#closed-addr').value, m = /k=([0-9a-f]{32})/i.exec(v), er = $('#closed-err');
    if (!m) { er.textContent = '초대 주소를 끝까지 붙여 넣어 주십시오. 주소 끝에 #k= 로 시작하는 부분이 있어야 합니다.'; er.hidden = false; $('#closed-addr').focus(); return; }
    er.hidden = true; location.hash = 'k=' + m[1].toLowerCase();
  });
  $('#closed-addr').addEventListener('input', function () { $('#closed-err').hidden = true; });

  /* ── 지은이의 방 ──────────────────────────────────────
     지은이만 연다. 기록 전체를 보고 내려받고(보관), 주소를 잃은 사람에게 초대 주소를 다시 찾아 주고, 장난으로 들어온 이름을 숨긴다 */
  var roomData = null;
  function dayOf(s) { var d = new Date(s); return isNaN(d.getTime()) ? '' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  function openRoom() {
    closeCard(); if (!sheet.hidden) closeInvite(true);
    var box = $('#room-body'); box.textContent = ''; box.appendChild(el('p', 'lead', '기록을 가져오고 있습니다.'));
    room.hidden = false; room.scrollTop = 0; $('#room-h').focus();
    S.authorExport().then(function (d) { roomData = d || {}; renderRoom(); }, function (e) {
      box.textContent = ''; var er = el('p', 'err', S.message(e)); er.setAttribute('role', 'alert'); box.appendChild(er);
    });
  }
  function closeRoom() { if (room.hidden) return; room.hidden = true; roomBtn.focus({ preventScroll: true }); }
  function renderRoom() {
    var d = roomData, box = $('#room-body'), by = {}, ms = d.members || [], marks = d.marks || [], p1 = d.part1_last == null ? Al.PART1_LAST : d.part1_last;
    ms.forEach(function (m) { by[m.id] = m; });
    var readers = ms.filter(function (m) { return !m.is_author; }), joined = readers.filter(function (m) { return m.joined_at; });
    function count(f) { return joined.filter(f).length; }
    box.textContent = '';

    var sum = el('dl', 'room-sum');
    [['이어진 사람', joined.length + '명'],
     ['책을 편 사람', count(function (m) { return m.progress > 0 || (m.pages || []).length > 0 || m.place > 0; }) + '명'],
     ['1부를 다 읽은 사람', count(function (m) { return part1Of(m.pages) > p1; }) + '명'],
     ['끝까지 읽은 사람', count(function (m) { return m.progress >= 1; }) + '명'],
     ['감상', (d.reviews || []).length + '개'],
     ['고개를 갸웃한 자리', marks.length + '곳'],
     ['프레임을 써 본 기록', (d.uses || []).length + '개'],
     ['아직 열리지 않은 초대', (readers.length - joined.length) + '개']].forEach(function (r) {
      var row = el('div'); row.appendChild(el('dt', null, r[0])); row.appendChild(el('dd', null, r[1])); sum.appendChild(row);
    });
    box.appendChild(sum);

    box.appendChild(el('h3', null, '사람들'));
    var ul = el('ul', 'room-people');
    readers.forEach(function (m) {
      var li = el('li'), who = el('div', 'room-who'), acts = el('div', 'room-acts'), par = by[m.parent_id];
      var nm = el('b', null, m.name); who.appendChild(nm);
      if (m.hidden) who.appendChild(el('span', 'room-tag', '숨김'));
      var line = (par ? (par.is_author ? '지은이의 ' : par.name + ' 님의 ') : '') + (Al.RELS[m.rel] ? Al.RELS[m.rel].label : '');
      line += m.joined_at ? ' · ' + dayOf(m.joined_at) + '에 이어짐 · ' + pct(m.progress || 0) + '% · 읽던 자리 ' + ((m.place || 0) + 1) + '쪽' : ' · 아직 열지 않은 초대';
      who.appendChild(el('small', null, line));
      var cp = el('button', 'btn btn-ink', '주소 복사'); cp.type = 'button';
      cp.addEventListener('click', function () {
        var link = S.linkFor(m.key);
        function done() { cp.textContent = '복사했습니다'; setTimeout(function () { cp.textContent = '주소 복사'; }, 2200); }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () { window.prompt('이 주소를 복사해 주십시오.', link); });
        else window.prompt('이 주소를 복사해 주십시오.', link);
      });
      acts.appendChild(cp);
      if (m.joined_at) {
        var hb = el('button', 'btn btn-ink', m.hidden ? '다시 보이기' : '숨기기'); hb.type = 'button';
        hb.addEventListener('click', function () {
          /* 숨기면 그 사람은 들어오지 못한다. 한 번 더 묻는다 */
          if (!m.hidden && !hb.dataset.sure) {
            hb.dataset.sure = '1'; hb.textContent = '한 번 더 누르면 숨깁니다';
            setTimeout(function () { if (hb.isConnected && !hb.disabled) { delete hb.dataset.sure; hb.textContent = '숨기기'; } }, 4000);
            return;
          }
          busy(hb, true);
          S.hide(m.id, !m.hidden).then(function () {
            m.hidden = !m.hidden; renderRoom();
            note(m.hidden ? m.name + ' 님을 숨겼습니다. 이 사람은 자신의 주소로 들어올 수 없고, 그 아래로 이어진 사람들도 지도에서 가려집니다. 지도는 다시 열면 바뀝니다.'
              : m.name + ' 님을 다시 보이게 했습니다. 지도는 다시 열면 바뀝니다.', 9000);
          }, function (e) { busy(hb, false); note(S.message(e)); });
        });
        acts.appendChild(hb);
      }
      li.appendChild(who); li.appendChild(acts); ul.appendChild(li);
    });
    if (readers.length) box.appendChild(ul); else box.appendChild(el('p', 'lead', '아직 건넨 사람이 없습니다.'));

    box.appendChild(el('h3', null, '고개를 갸웃한 자리'));
    if (!marks.length) box.appendChild(el('p', 'lead', '아직 남겨진 자리가 없습니다. 독자가 책을 읽다가 ‘갸웃’으로 문단을 표시하면 여기에 모입니다.'));
    else {
      var groups = {}, order = [];
      marks.forEach(function (k) { var id = k.k + '|' + k.quote; if (!groups[id]) { groups[id] = { pg: k.pg, k: k.k, quote: k.quote, list: [] }; order.push(groups[id]); } groups[id].list.push(k); });
      order.sort(function (a, b) { return a.pg - b.pg || a.k - b.k; });
      var ml = el('ul', 'room-marks');
      order.forEach(function (g) {
        var li = el('li'); li.appendChild(el('blockquote', null, '“' + g.quote + '…”'));
        li.appendChild(el('small', null, '인쇄본 ' + (g.pg + 1) + '쪽 · ' + g.list.length + '명'));
        var inner = el('ul');
        g.list.forEach(function (k) {
          var row = el('li'), w = by[k.member_id];
          row.appendChild(el('b', null, w ? w.name : '모르는 사람')); row.appendChild(document.createTextNode(k.note ? ' ' + k.note : ' (쪽지 없이 표시만)'));
          inner.appendChild(row);
        });
        li.appendChild(inner); ml.appendChild(li);
      });
      box.appendChild(ml);
    }

    box.appendChild(el('h3', null, '프레임을 써 본 기록'));
    var us = d.uses || [];
    if (!us.length) box.appendChild(el('p', 'lead', '아직 남겨진 기록이 없습니다. 독자가 카드의 ‘책의 프레임’에서 프레임을 눌러 남기면 여기에 모입니다.'));
    else {
      var al = el('ul', 'room-marks');
      Al.FRAMES.forEach(function (fr) {
        var these = us.filter(function (u) { return u.frame === fr.id; }); if (!these.length) return;
        var li = el('li'); li.appendChild(el('blockquote', null, fr.name));
        li.appendChild(el('small', null, fr.where + ' · ' + these.length + '명'));
        var inner = el('ul');
        these.forEach(function (u) {
          var row = el('li'), w = by[u.member_id];
          row.appendChild(el('b', null, w ? (w.is_author ? '지은이' : w.name) : '모르는 사람'));
          row.appendChild(document.createTextNode(' ' + (u.body || '') + (u.url ? ' ' + u.url : '') + (u.is_public ? '' : ' (지은이에게만)')));
          inner.appendChild(row);
        });
        li.appendChild(inner); al.appendChild(li);
      });
      box.appendChild(al);
    }

    box.appendChild(el('h3', null, '보관'));
    box.appendChild(el('p', 'fine', '기록 전체를 파일 하나로 내려받습니다. 이 파일에는 지은이 열쇠와 모든 초대 주소의 열쇠가 들어 있습니다. 다른 사람에게 보내지 말고, 공개 저장소에도 넣지 말고, 혼자 보관해 주십시오.'));
    var dl = el('button', 'btn btn-ink room-save', '기록 내려받기'); dl.type = 'button';
    dl.addEventListener('click', function () {
      var t = new Date(), day = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
      var url = URL.createObjectURL(new Blob([JSON.stringify(roomData, null, 2)], { type: 'application/json' })), a = el('a');
      a.href = url; a.download = '알을그리는새-기록-' + day + '.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    });
    box.appendChild(dl);
  }
  roomBtn.addEventListener('click', openRoom);
  $('#room-x').addEventListener('click', closeRoom);

  /* ── 책의 프레임 ────────────────────────────────────────
     지은이가 책에서 쓴 프레임마다 자리·쓰임·책에서 다룬 자리를 보이고, 이어진 사람들이 써 본 기록을 모은다.
     맨 끝에서 읽는 사람에게 묻는다. 카드에서 프레임 이름을 눌러 연다(카드는 그 뒤에 남는다) */
  var armsF = null, armsBack = null, armsFirst = null;
  function usesOf(id) { return usesBy[id] || {}; }
  function frameOf(id) { return Al.FRAMES.filter(function (f) { return f.id === id; })[0] || null; }
  function openArms(f, back, firstId) {
    if (!sheet.hidden) closeInvite(true);
    armsF = f; armsBack = back || null; armsFirst = firstId || null;
    renderArms(); arms.hidden = false; arms.scrollTop = 0; $('#arms-h').focus({ preventScroll: true });
  }
  function closeArms() {
    if (arms.hidden) return;
    var f = arms.querySelector('.review-form');
    arms.hidden = true;
    if (f && f.dataset.dirty) note('쓰던 기록은 남기지 않았습니다.');
    if (armsBack && armsBack.isConnected) armsBack.focus({ preventScroll: true }); else $('#sky').focus({ preventScroll: true });
  }
  function renderArms() {
    var fr = frameOf(armsF); if (!fr) return;
    var nav = $('#arms-nav'), box = $('#arms-body');
    nav.textContent = ''; box.textContent = '';
    Al.FRAMES.forEach(function (f) {
      var li = el('li'), b = el('button', 'arm-chip', f.name); b.type = 'button';
      b.setAttribute('aria-pressed', f.id === armsF ? 'true' : 'false');
      if (usesOf(myId)[f.id]) b.classList.add('is-used');
      b.addEventListener('click', function () {
        if (f.id === armsF) return;
        var dirty = arms.querySelector('.review-form');
        if (dirty && dirty.dataset.dirty) { note('쓰던 기록이 있습니다. 남기거나 ‘그만두기’를 누른 뒤에 다른 프레임으로 옮겨 주십시오.'); return; }
        armsF = f.id; armsFirst = null; renderArms(); arms.scrollTop = 0; $('#arms-h').focus({ preventScroll: true });
      });
      li.appendChild(b); nav.appendChild(li);
    });
    $('#arms-where').textContent = fr.where;
    $('#arms-h').textContent = fr.name;
    box.appendChild(el('p', 'arm-use', fr.use));

    box.appendChild(el('h3', null, '책에서 다룬 자리'));
    var at = el('ul', 'arm-at'); fr.at.forEach(function (t) { at.appendChild(el('li', null, t)); }); box.appendChild(at);

    /* 써 본 기록: 카드에서 연 사람의 것을 맨 앞에, 그다음 지도의 차례대로 */
    box.appendChild(el('h3', null, '써 본 기록'));
    var recs = [], kept = 0;
    U.nodes().forEach(function (n) {
      var r = usesOf(n.id)[armsF]; if (!r) return;
      var isMe = n.id === myId, can = r.open || isMe || (amAuthor && (r.text || r.url));
      if (!can) { kept++; return; }
      recs.push({ n: n, r: r, isMe: isMe });
    });
    if (armsFirst) recs.sort(function (a, b) { return (b.n.id === armsFirst) - (a.n.id === armsFirst); });
    if (recs.length) {
      var ul = el('ul', 'arm-recs');
      recs.forEach(function (x) {
        var li = el('li'), who = el('p', 'arm-who');
        who.appendChild(el('b', null, x.n.id === 'author' ? '지은이' : x.n.name + (x.isMe ? ' (나)' : '')));
        if (x.n.id !== 'author') who.appendChild(el('small', null, relLine(x.n)));
        li.appendChild(who);
        var q = el('blockquote');
        if (x.r.kind === 'link') {
          var safe = /^https?:\/\//i.test(x.r.url || '') ? x.r.url : '#';
          var a = el('a', 'review-link'); a.href = safe; a.rel = 'noopener noreferrer'; if (safe !== '#') a.target = '_blank';
          a.appendChild(el('span', null, x.r.text)); a.insertAdjacentHTML('beforeend', ICON_OUT); q.appendChild(a);
          if (safe === '#') a.addEventListener('click', function (e) { e.preventDefault(); note(S.demo ? '시연용 기록이라 이어진 글이 없습니다.' : '이 기록에는 열 수 있는 주소가 없습니다.'); });
        } else q.textContent = x.r.text;
        li.appendChild(q);
        if (!x.r.open) li.appendChild(el('p', 'muted', x.isMe ? '지은이에게만 보입니다.' : '지은이에게만 남긴 기록입니다.'));
        ul.appendChild(li);
      });
      box.appendChild(ul);
    } else box.appendChild(el('p', 'lead', kept ? '모두가 볼 수 있는 기록은 아직 없습니다.' : '아직 남긴 사람이 없습니다.'));
    if (kept) box.appendChild(el('p', 'fine', '지은이에게만 남긴 기록이 ' + kept + '개 있습니다.'));

    /* 맨 끝: 읽는 사람에게 묻는다 */
    var ask = el('div', 'arm-ask');
    ask.appendChild(el('p', 'arm-q', '당신은 이 프레임을 언제 어떻게 써 봤는지 알려 주십시오.'));
    ask.appendChild(useForm(fr));
    box.appendChild(ask);
  }
  function useForm(fr) {
    var mine = usesOf(myId)[fr.id] || null;
    var f = el('form', 'review-form'); f.noValidate = true;
    var l1 = el('label', 'field-label', '써 본 일'), ta = document.createElement('textarea'); ta.rows = 4; ta.maxLength = 600;
    ta.placeholder = '언제, 어떤 자리에서 이 프레임을 썼는지, 그때 무엇이 달리 보였는지 적어 주십시오.';
    l1.appendChild(ta);
    var l2 = el('label', 'field-label', '다른 곳에 쓴 글이 있다면 그 주소'), url = document.createElement('input'); url.type = 'url'; url.placeholder = 'https://'; url.inputMode = 'url'; url.maxLength = 500;
    l2.appendChild(url);
    var fs = el('fieldset'); fs.appendChild(el('legend', null, '누가 읽을 수 있나요'));
    [['open', '이어진 모든 사람'], ['author', '지은이에게만']].forEach(function (o, i) {
      var l = el('label', 'radio'), r = document.createElement('input'); r.type = 'radio'; r.name = 'use-vis'; r.value = o[0]; r.checked = mine ? (mine.open ? i === 0 : i === 1) : i === 0;
      l.appendChild(r); l.appendChild(el('span', null, o[1])); fs.appendChild(l);
    });
    var err = el('p', 'err'); err.hidden = true; err.setAttribute('role', 'alert');
    var acts = el('div', 'card-acts'), ok = el('button', 'btn btn-main btn-small', mine ? '고쳐 남기기' : '남기기'); ok.type = 'submit';
    acts.appendChild(ok);
    if (mine) {
      var rm = el('button', 'btn btn-ink', '지우기'); rm.type = 'button'; acts.appendChild(rm);
      rm.addEventListener('click', function () {
        if (!rm.dataset.sure) {
          rm.dataset.sure = '1'; rm.textContent = '한 번 더 누르면 지웁니다';
          setTimeout(function () { if (rm.isConnected && !rm.disabled) { delete rm.dataset.sure; rm.textContent = '지우기'; } }, 4000);
          return;
        }
        busy(rm, true);
        S.removeUse(fr.id).then(function () {
          delete usesOf(myId)[fr.id]; afterUse(); note('‘' + fr.name + '’' + eul(fr.name) + ' 써 본 기록을 지웠습니다.');
        }, function (e) { busy(rm, false); err.textContent = S.message(e); err.hidden = false; });
      });
    }
    var no = el('button', 'btn btn-ink', '그만두기'); no.type = 'button'; no.hidden = true; acts.appendChild(no);
    if (mine) {
      if (mine.kind === 'link') { url.value = mine.url; if (mine.text !== '다른 곳에 남긴 글') ta.value = mine.text; }
      else ta.value = mine.text;
    }
    f.appendChild(l1); f.appendChild(l2); f.appendChild(fs); f.appendChild(err); f.appendChild(acts);
    var start = ta.value + '|' + url.value;
    f.addEventListener('input', function () { f.dataset.dirty = ta.value + '|' + url.value !== start ? '1' : ''; no.hidden = !f.dataset.dirty; });
    no.addEventListener('click', function () { var st = arms.scrollTop; renderArms(); arms.scrollTop = st; });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = ta.value.trim(), link = url.value.trim();
      if (!text && !link) { err.textContent = S.message({ code: 'empty_use' }); err.hidden = false; ta.focus(); return; }
      if (link && !/^https?:\/\/\S+\.\S+/.test(link)) { err.textContent = S.message({ code: 'bad_url' }); err.hidden = false; url.focus(); return; }
      var open = f.querySelector('input[name="use-vis"]:checked').value === 'open';
      busy(ok, true); err.hidden = true;
      S.saveUse(fr.id, { body: text, url: link, open: open }).then(function (rv) {
        (usesBy[myId] = usesBy[myId] || {})[fr.id] = rv; afterUse();
        note(open ? '‘' + fr.name + '’' + eul(fr.name) + ' 써 본 기록을 남겼습니다.' : '‘' + fr.name + '’' + eul(fr.name) + ' 써 본 기록을 지은이에게만 남겼습니다.');
      }, function (er) { busy(ok, false); err.textContent = S.message(er); err.hidden = false; });
    });
    return f;
  }
  /* 기록이 바뀐 뒤: 프레임 쪽지와, 뒤에 열린 내 카드를 다시 그린다 */
  function afterUse() {
    var st = arms.scrollTop; renderArms(); arms.scrollTop = st;
    if (cardId && !card.hidden && !reviewOpen) { var n = U.node(cardId); if (n) renderCard(n); }
  }
  $('#arms-x').addEventListener('click', closeArms);

  /* ── 시연용 조작 ──────────────────────────────────── */
  var read = $('#demo-read'), readOut = $('#demo-read-out');
  read.addEventListener('input', function () {   /* 앞에서부터 그만큼의 쪽을 읽은 것으로 */
    var n = Math.round(read.value / 100 * Al.BOOK.pages), i;
    readOut.textContent = read.value + '%';
    myPages = []; for (i = 0; i < n; i++) myPages.push(i);
    S.saveRead(myPlace, myPages);
    setProgress(n / Al.BOOK.pages, false, part1Of(myPages) > Al.PART1_LAST);
  });
  $('#demo-replay').addEventListener('click', function () { S.reset(); location.reload(); });
  $('#demo-news').addEventListener('click', function () {
    var me = U.me(); if (!me) return;
    var a = U.connect({ id: 'news_' + Date.now().toString(36), name: '지우', parent: me.id, rel: 'friend', progress: 0.12 }, { instant: true });
    a.then(function (n) {
      return U.connect({ id: 'news2_' + Date.now().toString(36), name: '새벽', parent: n.id, rel: 'family', progress: 0 }, { instant: true }).then(function (m) {
        var ids = [n.id, m.id]; U.hideFresh(ids); closeCard(); seenNow(); return playNews(ids);
      });
    });
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || Al.reader.isOpen) return;
    var rf = card.querySelector('.review-form');
    if (!arms.hidden) {
      var af = arms.querySelector('.review-form');
      if (af && af.dataset.dirty) { note('쓰던 기록이 있습니다. 그만두려면 ‘그만두기’를 눌러 주십시오.'); return; }
      closeArms();
    }
    else if (!guide.hidden) closeGuide();
    else if (!pin.hidden) closePin(); else if (!room.hidden) closeRoom(); else if (!closed.hidden && guest) closeClosed(); else if (!sheet.hidden) closeInvite();
    else if (!card.hidden) {
      if (rf && rf.dataset.dirty) { note('쓰던 감상이 있습니다. 그만두려면 ‘그만두기’를 눌러 주십시오.'); return; }
      closeCard();
    }
  });
  window.addEventListener('resize', function () { if (!sheet.hidden) { var o = sheetOffset(); U.setOffset(o[0], o[1], 0); } });

  /* ── 폰의 뒤로 가기: 열린 것(책, 초대장 쓰기, 홈 화면에 두기, 행성 카드)을 닫는다 ──
     열 때 같은 주소(#k= 열쇠 그대로)로 기록을 하나 쌓고, 뒤로 가면 사이트를 떠나는 대신 그것을 닫는다.
     단추로 직접 닫으면 쌓아 둔 기록을 조용히 거둔다. 하나에서 다른 것으로 바로 넘어가면 기록을 바꿔 적는다 */
  var ovl = null, skipPop = false;
  try { if (history.state && history.state.ov) history.replaceState(null, '', location.href); } catch (e) { /* 기록을 못 고쳐도 된다 */ }
  function pushOv(name) {
    if (ovl === name) return;
    try {
      if (history.state && history.state.ov) history.replaceState({ ov: name }, '', location.href);
      else history.pushState({ ov: name }, '', location.href);
    } catch (e) { return; }
    ovl = name;
  }
  function dropOv(name) {
    if (ovl !== name) return;
    ovl = null;
    setTimeout(function () { if (!ovl && history.state && history.state.ov) { skipPop = true; history.back(); } }, 0);
  }
  window.addEventListener('popstate', function () {
    if (skipPop) { skipPop = false; return; }
    var n = ovl; ovl = null;
    if (n === 'reader') Al.reader.close();
    else if (n === 'invite') closeInvite();
    else if (n === 'pin') closePin();
    else if (n === 'room') closeRoom();
    else if (n === 'arms') closeArms();
    else if (n === 'guide') closeGuide();
    else if (n === 'closed') closeClosed();
    else if (n === 'card') closeCard();
  });
  /* 열리고 닫히는 것을 지켜보며 기록·막·표시를 맞춘다(먼저 등록한 것이 먼저 불린다) */
  var scrim = $('#scrim');
  function watch(node, name) {
    new MutationObserver(function () {
      if (name === 'closed' && !guest) return;   /* 문 앞에서 멈춘 화면은 닫을 수 없으니 기록을 쌓지 않는다 */
      if (name === 'arms' && node.hidden && !card.hidden) {
        /* 카드에서 연 프레임 쪽지를 닫으면 카드가 남는다. 뒤로 가기가 이번에는 카드를 닫게 기록을 되돌려 둔다 */
        if (ovl === 'arms') { try { history.replaceState({ ov: 'card' }, '', location.href); ovl = 'card'; } catch (e) { /* 무시 */ } }
        else pushOv('card');
      }
      else if (node.hidden) dropOv(name); else { pushOv(name); closeLegend(); }
      if (name === 'card') body.classList.toggle('has-card', !node.hidden);
      scrim.hidden = sheet.hidden && pin.hidden && room.hidden && arms.hidden && guide.hidden;
    }).observe(node, { attributes: true, attributeFilter: ['hidden'] });
  }
  watch(card, 'card'); watch(sheet, 'invite'); watch(pin, 'pin'); watch(room, 'room'); watch(arms, 'arms'); watch(guide, 'guide'); watch(closed, 'closed');
  scrim.addEventListener('click', function () { if (!arms.hidden) closeArms(); else if (!guide.hidden) closeGuide(); else if (!pin.hidden) closePin(); else if (!room.hidden) closeRoom(); else if (!sheet.hidden) closeInvite(); });

  /* 아래에서 올라온 종이(폰)는 손잡이를 끌어내리면 닫힌다 */
  function grip(node, close) {
    var g = el('div', 'grip'), y0 = null;
    g.setAttribute('aria-hidden', 'true'); node.insertBefore(g, node.firstChild);
    g.addEventListener('pointerdown', function (e) { y0 = e.clientY; try { g.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ } });
    g.addEventListener('pointermove', function (e) { if (y0 == null) return; var d = Math.max(0, e.clientY - y0); node.style.transform = d ? 'translateY(' + d + 'px)' : ''; });
    function end(e) {
      if (y0 == null) return; var d = e.clientY - y0; y0 = null; node.style.transform = '';
      if (d > 70) close();
    }
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', function () { y0 = null; node.style.transform = ''; });
  }
  grip(sheet, function () { closeInvite(); }); grip(pin, closePin); grip(room, closeRoom); grip(arms, closeArms); grip(guide, function () { closeGuide(); });

  /* 대화 상자 안에서만 Tab이 돈다 */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || Al.reader.isOpen) return;
    var box = [arms, guide, pin, room, sheet, door, closed].filter(function (n) { return !n.hidden; })[0]; if (!box) return;
    var f = Array.prototype.filter.call(box.querySelectorAll('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])'), function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (!box.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  });
  window.addEventListener('hashchange', function () { if (/[#&]k=/.test(location.hash)) location.reload(); });

  /* ── 시작 ─────────────────────────────────────────── */
  buildRels();
  S.start().then(function (r) {
    world = r.world || null;
    if (world && !world.guest) { myId = world.meId; amAuthor = world.isAuthor; }
    U.init($('#sky'), world ? world.people : []); syncDim();
    if (r.state === 'in') enterIn();
    else if (r.state === 'invited') showDoor();
    else if (r.state === 'guest') enterGuest(r);
    else showClosed(r.state);
  });
})();
