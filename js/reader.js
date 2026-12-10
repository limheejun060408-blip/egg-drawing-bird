/* 알을 그리는 새 · 책 화면
   폰: 원고를 화면에 맞게 다시 흘려 한 쪽씩 넘긴다.
   넓은 화면: 같은 원고를 책 두 쪽 펼침 모양으로 흘린다(세로로 긴 화면은 한 쪽씩).
     인쇄본 PDF를 그대로 보여 주는 길(PRINT)도 남겨 두었다. 지금 PDF는 양쪽 정렬 탓에 띄어쓰기가 벌어진 줄이 많아 꺼 둔다.
     (책 함수는 이제 인쇄본 주소를 내주지 않는다. PRINT를 다시 켜려면 책 함수가 book.pdf 주소도 함께 내주게 고쳐야 한다.)
   읽던 자리와 읽은 분량은 모두 인쇄본 쪽 번호(0부터)로 센다. 그래서 폰에서 읽다가 노트북에서 열어도 같은 자리가 펼쳐진다.
   초대 없이 들어온 사람에게는 프롤로그까지만 온다. 그 뒤에는 초대받아야 열린다는 쪽 하나가 놓인다. */
(function () {
  'use strict';
  var Al = window.Al, S = Al.source;
  var R = (Al.reader = { isOpen: false });

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fail(code) { var e = new Error(code); e.code = code; return e; }
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var EASE = 'cubic-bezier(.16, 1, .3, 1)';
  var SVG = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  var ICON = {
    back: SVG('M14.5 5.5L8 12l6.5 6.5'),
    next: SVG('M9.5 5.5L16 12l-6.5 6.5'),
    full: SVG('M4.5 9.5v-5h5M14.5 4.5h5v5M19.5 14.5v5h-5M9.5 19.5h-5v-5'),
    unfull: SVG('M9.5 4.5v5h-5M19.5 9.5h-5v-5M14.5 19.5v-5h5M4.5 14.5h5v5')
  };

  /* ── 상태 ─────────────────────────────────────────── */
  var opts = null, files = null, book = null, N = 0;
  var read = null, textPg = null;     // 읽은 쪽(인쇄본 쪽마다 0/1), 그 쪽에 글이 있는지
  var readCount = 0, part1 = false;   // 읽은 쪽 수, 1부의 쪽을 모두 읽었는지
  var progress = 0;       // 읽은 쪽 수 / N
  var place = 0;          // 지금 펼친 자리(인쇄본 쪽)
  var guest = false;      // 초대 없이 프롤로그까지만 보는 사람
  var marks = {};         // 갸웃한 자리: 블록 번호 → { k, pg, quote, note }
  var PART1 = Al.PART1_LAST;
  var mode = null;        // 'flow'(폰) | 'book'(넓은 화면, 다시 흘림) | 'spread' | 'single'(인쇄본)
  var PRINT = false;      // 넓은 화면에서 인쇄본 PDF를 그대로 보여 줄지
  var cur = 0;            // flow: 화면 쪽 번호, 그 밖: 펼침(또는 쪽) 번호
  var printOk = true, lastFocus = null, loading = null, opening = false;
  /* 글자 크기: 네 단계. 기기에 기억한다 */
  var FS = [0.88, 1, 1.14, 1.28], fsi = 1;
  try { var fsv = parseFloat(localStorage.getItem('al-fs')); if (FS.indexOf(fsv) >= 0) fsi = FS.indexOf(fsv); } catch (e) { /* 기본 크기 */ }

  /* ── 틀 ───────────────────────────────────────────── */
  var root, stage, head, where, foot, num, lineRead, lineAt, tocNav, tocList, tocFine, wait, waitText, waitBar, waitRetry, btnFull, btnToc, btnBack, btnPrev, btnNext, srText, btnSmall, btnBig;
  var btnMark, markNav, markLead, markList, markForm, markNote, markErr, markOk, markDel;
  function build() {
    if (root) return;
    root = el('div', 'reader'); root.hidden = true;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '「알을 그리는 새」 읽기');

    head = el('header', 'r-bar');
    btnBack = el('button', 'r-back'); btnBack.type = 'button'; btnBack.innerHTML = ICON.back + '<span>지도로</span>';
    where = el('p', 'r-where');
    var tools = el('div', 'r-tools');
    btnToc = el('button', 'r-tool', '차례'); btnToc.type = 'button'; btnToc.setAttribute('aria-expanded', 'false');
    btnFull = el('button', 'r-tool r-icon'); btnFull.type = 'button'; btnFull.setAttribute('aria-label', '전체 화면'); btnFull.innerHTML = ICON.full;
    btnSmall = el('button', 'r-tool r-fs', '가-'); btnSmall.type = 'button'; btnSmall.setAttribute('aria-label', '글자 작게');
    btnBig = el('button', 'r-tool r-fs', '가+'); btnBig.type = 'button'; btnBig.setAttribute('aria-label', '글자 크게');
    btnMark = el('button', 'r-tool', '갸웃'); btnMark.type = 'button'; btnMark.setAttribute('aria-expanded', 'false'); btnMark.setAttribute('aria-label', '고개를 갸웃한 자리 남기기');
    tools.appendChild(btnSmall); tools.appendChild(btnBig); tools.appendChild(btnMark); tools.appendChild(btnToc); tools.appendChild(btnFull);
    head.appendChild(btnBack); head.appendChild(where); head.appendChild(tools);

    stage = el('div', 'r-stage');
    btnPrev = el('button', 'r-turn r-prev'); btnPrev.type = 'button'; btnPrev.setAttribute('aria-label', '앞 쪽'); btnPrev.innerHTML = ICON.back;
    btnNext = el('button', 'r-turn r-next'); btnNext.type = 'button'; btnNext.setAttribute('aria-label', '다음 쪽'); btnNext.innerHTML = ICON.next;

    foot = el('footer', 'r-foot');
    num = el('span', 'r-num'); num.setAttribute('aria-live', 'polite');
    var line = el('span', 'r-line'); line.setAttribute('aria-hidden', 'true');
    lineRead = el('i'); lineAt = el('b'); line.appendChild(lineRead); line.appendChild(lineAt);
    foot.appendChild(num); foot.appendChild(line);

    tocNav = el('nav', 'r-toc slip'); tocNav.hidden = true; tocNav.setAttribute('aria-label', '차례');
    tocNav.appendChild(el('h2', null, '차례'));
    tocList = el('ol'); tocNav.appendChild(tocList);
    tocFine = el('p', 'fine'); tocNav.appendChild(tocFine);

    /* 갸웃한 자리: 읽다가 걸린 문단을 골라 지은이에게 남긴다 */
    markNav = el('section', 'r-mark slip'); markNav.hidden = true; markNav.setAttribute('aria-label', '고개를 갸웃한 자리');
    markNav.appendChild(el('h2', null, '고개를 갸웃한 자리'));
    markLead = el('p', 'lead'); markNav.appendChild(markLead);
    markForm = el('form', 'review-form'); markForm.noValidate = true;
    markList = el('div', 'r-mark-list'); markList.setAttribute('role', 'radiogroup'); markList.setAttribute('aria-label', '이 화면의 문단');
    var ml = el('label', 'field-label', '왜 걸렸는지 적어도 됩니다');
    markNote = document.createElement('textarea'); markNote.rows = 3; markNote.maxLength = 300; markNote.placeholder = '적지 않고 표시만 해도 됩니다.';
    ml.appendChild(markNote);
    markErr = el('p', 'err'); markErr.hidden = true; markErr.setAttribute('role', 'alert');
    var ma = el('div', 'card-acts'), markNo = el('button', 'btn btn-ink', '그만두기');
    markOk = el('button', 'btn btn-main btn-small', '남기기'); markOk.type = 'submit';
    markDel = el('button', 'btn btn-ink', '지우기'); markDel.type = 'button'; markNo.type = 'button';
    ma.appendChild(markOk); ma.appendChild(markDel); ma.appendChild(markNo);
    [markList, ml, markErr, ma].forEach(function (n) { markForm.appendChild(n); });
    markNav.appendChild(markForm);

    wait = el('div', 'r-wait'); wait.setAttribute('role', 'status');
    waitText = el('p', null, '책을 펴고 있습니다.');
    var wl = el('span', 'r-wait-line'); waitBar = el('i'); wl.appendChild(waitBar);
    waitRetry = el('button', 'btn btn-line', '다시 펴 보기'); waitRetry.type = 'button'; waitRetry.hidden = true;
    wait.appendChild(waitText); wait.appendChild(wl); wait.appendChild(waitRetry);

    srText = el('div', 'sr-only'); srText.setAttribute('aria-live', 'off');

    [head, stage, btnPrev, btnNext, foot, tocNav, markNav, wait, srText].forEach(function (n) { root.appendChild(n); });
    document.body.appendChild(root);

    btnBack.addEventListener('click', function () { R.close(); });
    btnPrev.addEventListener('click', function () { prev(); });
    btnNext.addEventListener('click', function () { next(); });
    btnToc.addEventListener('click', function () { toggleToc(); });
    btnMark.addEventListener('click', function () { if (markNav.hidden) openMark(); else closeMark(); });
    markList.addEventListener('change', syncMark);
    markNote.addEventListener('input', function () { markErr.hidden = true; });
    markNo.addEventListener('click', function () { closeMark(); btnMark.focus(); });
    markDel.addEventListener('click', dropMark);
    markForm.addEventListener('submit', function (e) { e.preventDefault(); keepMark(); });
    btnSmall.addEventListener('click', function () { setFs(fsi - 1); });
    btnBig.addEventListener('click', function () { setFs(fsi + 1); });
    syncFs();
    tocGrip();
    btnFull.addEventListener('click', function () { if (fullEl()) exitFull(); else goFull(); });
    waitRetry.addEventListener('click', function () { start(); });
    if (!fullApi()) btnFull.hidden = true;
    document.addEventListener('fullscreenchange', syncFull);
    document.addEventListener('webkitfullscreenchange', syncFull);
    bindInput();
  }

  /* ── 책 파일: 한 번 받으면 브라우저에 보관해 두고 다시 받지 않는다 ── */
  var CACHE = 'al-book';
  function cacheKey(path) { return 'https://book.invalid/' + encodeURIComponent(files.ver) + '/' + path; }
  function canCache() { try { return !!(window.caches && window.isSecureContext); } catch (e) { return false; } }
  function download(url, onBytes) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw fail('fetch');
      if (!onBytes || !r.body || !r.body.getReader) return r;
      var total = +r.headers.get('content-length') || 0, got = 0, rd = r.body.getReader(), parts = [];
      function pump() {
        return rd.read().then(function (s) {
          if (s.done) return;
          parts.push(s.value); got += s.value.length; onBytes(got, total);
          return pump();
        });
      }
      return pump().then(function () { return new Response(new Blob(parts), { headers: { 'Content-Type': r.headers.get('content-type') || '' } }); });
    }, function () { throw fail('network'); });
  }
  function getFile(path, as, onBytes) {
    var url = files.get(path);
    if (!url) return Promise.reject(fail('missing'));
    if (!canCache()) return download(url, onBytes).then(function (r) { return r[as](); });
    return caches.open(CACHE).then(function (c) {
      var k = cacheKey(path);
      return c.match(k).then(function (hit) {
        if (hit) return hit;
        return download(url, onBytes).then(function (r) {
          return c.put(k, r.clone()).then(function () { return r; }, function () { return r; });
        });
      });
    }, function () { return download(url, onBytes); }).then(function (r) { return r[as](); });
  }
  function dropOld() {
    if (!canCache()) return;
    var mark = '/' + encodeURIComponent(files.ver) + '/';
    caches.open(CACHE).then(function (c) {
      return c.keys().then(function (ks) { ks.forEach(function (q) { if (q.url.indexOf(mark) < 0) c.delete(q); }); });
    }).catch(function () { /* 보관하지 못해도 읽는 데는 지장이 없다 */ });
  }
  function load() {
    if (loading) return loading;
    /* 초대 없이 온 사람에게는 책 함수가 프롤로그까지만 추린 본문을 바로 담아 준다(f.book) */
    loading = S.book().then(function (f) { files = f; dropOld(); return f.book || getFile('book.json', 'json'); })
      .then(function (j) { book = j; N = j.pages; prepBlocks(); return j; });
    loading.catch(function () { loading = null; });
    return loading;
  }

  /* ── 읽은 분량 ─────────────────────────────────────
     머물러 읽은 쪽을 하나하나 센다. 한 화면에 머문 시간이 글의 양에 비해 너무 짧으면 읽은 것으로 치지 않는다(길어야 12초).
     차례는 따지지 않는다. 앞에서 한 쪽을 빨리 넘겼다고 그 뒤에 읽은 쪽까지 세지 않는 일은 없다.
     (예전에는 '차례로 이어 읽은 자리'만 셌는데, 한 화면을 빨리 넘기면 그 뒤로 아무리 읽어도 분량이 멈췄다.) */
  var dwellT = 0, saveT = 0, saved = { place: -1, count: -1 }, endNoted = false;
  function viewed(a, b, chars) {
    clearTimeout(dwellT);
    if (guest || !read) return;
    var need = clamp(chars * 20, 350, 12000);
    dwellT = setTimeout(function () {
      if (!R.isOpen || !read) return;
      var p, hit = false;
      for (p = Math.max(0, a); p <= b && p < N; p++) if (textPg[p] && !read[p]) { read[p] = 1; hit = true; }
      if (hit && recount()) { if (opts.onProgress) opts.onProgress(progress, part1); drawFoot(); scheduleSave(); markHint(); }
    }, need);
  }
  /* 화면과 인쇄본 쪽은 문단 단위로만 맞물려서, 읽고도 빠지는 쪽이 생긴다. 그런 쪽을 메운다 */
  function heal() {
    var p, q, run = [], prev = -1, first = -1;
    /* 글이 있는 쪽만 놓고 볼 때, 읽은 쪽 바로 앞에 남은 한두 쪽은 읽은 것으로 친다
       (문단이 새로 시작되지 않는 쪽, 제목 몇 글자뿐인 쪽이 여기에 든다) */
    for (p = 0; p < N; p++) {
      if (!textPg[p]) continue;
      if (first < 0) first = p;
      if (!read[p]) { run.push(p); continue; }
      if (run.length <= 2) for (q = 0; q < run.length; q++) read[run[q]] = 1;
      run = [];
    }
    /* 글이 없는 쪽(빈 쪽, 그림만 있는 쪽)은 바로 앞의 글 있는 쪽을 따라간다. 맨 앞의 표지는 첫 글 쪽을 따라간다 */
    for (p = 0; p < N; p++) {
      if (textPg[p]) { prev = p; continue; }
      q = prev < 0 ? first : prev;
      if (q >= 0 && read[q]) read[p] = 1;
    }
  }
  /* 읽은 쪽을 다시 센다. 달라진 것이 있으면 true */
  function recount() {
    heal();
    var c = 0, p, p1 = N > PART1;
    for (p = 0; p < N; p++) if (read[p]) c++;
    for (p = 0; p1 && p <= PART1; p++) if (!read[p]) p1 = false;
    var v = Math.max(progress, Math.min(1, c / N)), changed = c !== readCount || v !== progress || p1 !== part1;
    readCount = c; progress = v; part1 = p1;
    return changed;
  }
  function initRead() {
    var i, pc = book.pc || [], had = 0;
    read = new Uint8Array(N); textPg = [];
    for (i = 0; i < N; i++) textPg[i] = pc[i] > 0;
    (opts.pages || []).forEach(function (p) { if (p >= 0 && p < N && !read[p]) { read[p] = 1; had++; } });
    marks = {}; (opts.marks || []).forEach(function (m) { if (m && m.k != null) marks[m.k] = m; });
    readCount = had; part1 = !!opts.part1;
    saved = { place: place, count: had };
    if (guest) return;
    if (recount()) { if (opts.onProgress) opts.onProgress(progress, part1); scheduleSave(); }
  }
  function pagesRead() { var a = [], p; for (p = 0; p < N; p++) if (read[p]) a.push(p); return a; }
  function setPlace(pg) { if (pg == null || pg === place) return; place = pg; scheduleSave(); }
  function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(flushSave, 2500); }
  function flushSave() {
    clearTimeout(saveT);
    if (!opts || guest || !read || (place === saved.place && readCount <= saved.count)) return;
    saved = { place: place, count: readCount };
    if (opts.onSave) opts.onSave(place, pagesRead(), progress);
  }
  /* 갸웃을 남길 수 있다는 것을, 몇 쪽 읽은 뒤에 한 번만 알린다 */
  function markHint() {
    if (readCount < 6 || !Al.note) return;
    try { if (localStorage.getItem('al-mark-hint')) return; localStorage.setItem('al-mark-hint', '1'); } catch (e) { return; }
    Al.note(mode === 'flow'
      ? '읽다가 고개를 갸웃한 문단이 있으면, 화면 가운데를 누르고 ‘갸웃’을 눌러 표시해 둘 수 있습니다. 지은이에게만 보입니다.'
      : '읽다가 고개를 갸웃한 문단이 있으면 위의 ‘갸웃’을 눌러 표시해 둘 수 있습니다. 지은이에게만 보입니다.', 8000);
  }

  /* ── 열고 닫기 ─────────────────────────────────────── */
  R.open = function (o) {
    if (R.isOpen) return;
    build();
    opts = o || {};
    guest = !!opts.guest;
    progress = clamp(opts.progress || 0, 0, 1);
    place = Math.max(0, opts.place | 0);
    read = null; readCount = 0; part1 = !!opts.part1; endNoted = false;
    saved = { place: place, count: 0 };
    lastFocus = document.activeElement;
    root.hidden = false; R.isOpen = true; opening = true;
    document.body.classList.add('is-reading');
    root.classList.add('is-chrome');     // 폰: 처음에는 위 줄을 보여 주고, 쪽을 넘기면 숨긴다(가운데를 누르면 다시)
    root.classList.toggle('is-guest', guest); btnMark.hidden = guest;
    closePanels();
    var m = pickMode();
    root.dataset.mode = m;
    if (m !== 'flow') goFull();
    start();
    btnBack.focus({ preventScroll: true });
  };
  function start() {
    showWait('책을 펴고 있습니다.');
    load().then(function () {
      place = clamp(place, 0, N - 1);
      initRead();
      buildToc();
      return setMode(pickMode());
    }).then(hideWait, function (e) {
      showWait(e && e.code === 'no_book' ? '책 파일을 아직 올리지 않았습니다. 지은이가 올리면 이 자리에서 펼쳐집니다.'
        : e && e.code === 'demo' ? '시연용 화면에서는 책을 펴지 않습니다. 초대 주소로 들어오면 이 자리에서 펼쳐집니다.'
        : e && e.code === 'invalid_key' ? '이 주소로는 책을 펼 수 없습니다. 건넨 사람에게 주소를 다시 받아 주십시오.'
        : e && e.code === 'no_preview' ? '지금은 프롤로그를 펼 수 없습니다. 초대 주소를 받으면 책이 펼쳐집니다.'
        : '책을 펴지 못했습니다. 잠시 뒤 다시 펴 주십시오.', !(e && /^(demo|invalid_key|no_book|no_preview)$/.test(e.code)));
    });
  }
  R.close = function () {
    if (!R.isOpen) return;
    flushSave(); clearTimeout(dwellT);
    if (fullEl()) exitFull();
    closePanels();
    root.hidden = true; R.isOpen = false;
    document.body.classList.remove('is-reading');
    if (opts && opts.onClose) opts.onClose(progress, place);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  };
  function showWait(t, retry) {
    wait.hidden = false; waitText.textContent = t; waitRetry.hidden = !retry;
    waitBar.style.transform = 'scaleX(0)'; waitBar.parentNode.hidden = !!retry || /않습니다|없습니다/.test(t);
  }
  function hideWait() { wait.hidden = true; opening = false; }
  function bytesWait(got, total) { if (total) waitBar.style.transform = 'scaleX(' + (got / total).toFixed(3) + ')'; }

  /* ── 보는 방식 ─────────────────────────────────────── */
  function pickMode() {
    var w = window.innerWidth, h = window.innerHeight;
    if (Math.min(w, h) < 560) return 'flow';
    if (!PRINT || !printOk) return 'book';
    return w / h >= 1.12 ? 'spread' : 'single';
  }
  function setMode(m) {
    mode = m; root.dataset.mode = m;
    stage.textContent = ''; srText.textContent = '';
    if (m === 'flow' || m === 'book') return enterFlow();
    if (!pdfDoc) showWait('인쇄본을 펴고 있습니다.');
    return ensurePdf().then(enterPrint, function () {
      printOk = false; mode = 'book'; root.dataset.mode = 'book';
      return enterFlow();
    }).then(hideWait);
  }
  function flowy() { return mode === 'flow' || mode === 'book'; }
  function next() { closeMark(); if (flowy()) goFlow(cur + 1); else showUnit(cur + 1); }
  function prev() { closeMark(); if (flowy()) goFlow(cur - 1); else showUnit(cur - 1); }
  function jumpTo(pg) { if (flowy()) goFlow(flowPageOf(pg), true); else showUnit(unitOf(pg), 'jump'); }

  /* ── 인쇄본 ───────────────────────────────────────── */
  var pdfjsP = null, pdfDoc = null, PAGE_AR = 436.56 / 612, sheet = null, slotL = null, slotR = null, pageW = 0, canv = {}, queue = Promise.resolve();
  function ensurePdf() {
    if (pdfDoc) return Promise.resolve(pdfDoc);
    if (!pdfjsP) {
      var base = new URL('vendor/pdfjs/', document.baseURI).href;
      pdfjsP = new Function('u', 'return import(u)')(base + 'pdf.min.js').then(function (m) {
        m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
        return m;
      });
      pdfjsP.catch(function () { pdfjsP = null; });
    }
    return Promise.all([pdfjsP, getFile('book.pdf', 'arrayBuffer', bytesWait)]).then(function (r) {
      return r[0].getDocument({ data: new Uint8Array(r[1]), isEvalSupported: false }).promise;
    }).then(function (d) {
      pdfDoc = d;
      return d.getPage(1).then(function (p) { var v = p.getViewport({ scale: 1 }); PAGE_AR = v.width / v.height; return d; });
    });
  }
  /* 펼침 순서: 앞표지(닫힌 책) → 본문 → 뒷표지. 표지는 인쇄본 쪽이 아니라 그림이라 음수로 적는다 */
  var FRONT = -1, BACK = -2;
  function inner() { return mode === 'spread' ? Math.ceil((N - 1) / 2) + 1 : N; }
  function units() { return inner() + 2; }
  /* 1쪽은 오른쪽에 홀로, 그다음부터 짝수 쪽이 왼쪽, 홀수 쪽이 오른쪽 */
  function pagesOf(u) {
    if (u <= 0) return [FRONT];
    if (u >= inner() + 1) return [BACK];
    var i = u - 1;
    if (mode === 'single') return [i];
    return i === 0 ? [null, 0] : [2 * i - 1, 2 * i < N ? 2 * i : null];
  }
  function unitOf(pg) { pg = clamp(pg, 0, N - 1); return 1 + (mode === 'single' ? pg : (pg === 0 ? 0 : Math.ceil(pg / 2))); }
  function realOf(p) { return p === FRONT ? 0 : p === BACK ? N - 1 : p; }
  function enterPrint() {
    sheet = el('div', 'r-sheet');
    slotL = el('div', 'r-page r-left'); slotR = el('div', 'r-page r-right');
    if (mode === 'spread') sheet.appendChild(slotL);
    sheet.appendChild(slotR);
    stage.appendChild(sheet);
    sizePrint();
    cur = -1;
    showUnit(place <= 0 ? 0 : unitOf(place), 'open');   // 처음 펴는 사람은 앞표지부터
  }
  function sizePrint() {
    var n = mode === 'spread' ? 2 : 1, padX = mode === 'spread' ? 72 : 56, padY = 20;
    var sw = stage.clientWidth - padX * 2, sh = stage.clientHeight - padY * 2;
    var w = Math.floor(Math.min(sh * PAGE_AR, sw / n));
    if (w !== pageW) { pageW = w; canv = {}; }
    sheet.style.height = Math.round(w / PAGE_AR) + 'px';
  }
  function showUnit(u, how) {
    u = clamp(u, 0, units() - 1);
    if (u === cur && how !== 'redraw') return;
    var from = cur, dir = u > cur ? 'next' : 'prev';
    cur = u;
    var pgs = pagesOf(u), closed = pgs.length === 1 && (pgs[0] === FRONT || pgs[0] === BACK);
    /* 표지는 닫힌 책: 한 쪽만 가운데에 */
    sheet.style.width = (pageW * (mode === 'spread' && !closed ? 2 : 1)) + 'px';
    sheet.classList.toggle('is-closed', closed);
    if (mode === 'spread') {
      slotL.hidden = closed;
      if (closed) fillSlot(slotR, pgs[0]); else { fillSlot(slotL, pgs[0]); fillSlot(slotR, pgs[1]); }
    } else fillSlot(slotR, pgs[0]);
    if (how !== 'redraw') turnMotion(from === 0 && u === 1 && mode === 'spread' ? 'open' : (how || dir));
    var real = pgs.filter(function (x) { return x != null; }).map(realOf);
    setPlace(pgs[0] === FRONT ? 0 : real[0]);
    viewed(real[0], real[real.length - 1], closed ? 0 : real.reduce(function (s, p) { return s + (book.pc[p] || 0); }, 0));
    drawFoot(); drawWhere(real[0]); speak(real[0], real[real.length - 1], closed ? pgs[0] : null);
    btnPrev.disabled = u === 0; btnNext.disabled = u === units() - 1;
    setTimeout(function () { if (mode !== 'flow' && cur === u) { pagesOf(u + 1).concat(pagesOf(u - 1 < 0 ? 0 : u - 1)).forEach(function (p) { if (p != null && p >= 0) render(p); }); trim(); } }, 60);
  }
  function coverSlot(slot, pg) {
    var side = pg === FRONT ? 'front' : 'back', c = book.cover && book.cover[side];
    slot.classList.add('is-cover');
    if (!c) { slot.classList.add('is-blank'); return; }
    var im = el('img'); im.alt = ''; im.style.width = '100%'; im.style.height = '100%'; im.style.display = 'block';
    slot.appendChild(im);
    imgUrl('img/' + c.src).then(function (u) { if (slot.dataset.pg === String(pg)) im.src = u; });
  }
  function imgUrl(path) {
    return imgUrls[path] ? Promise.resolve(imgUrls[path]) : getFile(path, 'blob').then(function (bl) { return (imgUrls[path] = URL.createObjectURL(bl)); });
  }
  function fillSlot(slot, pg) {
    slot.textContent = '';
    slot.classList.toggle('is-blank', pg == null);
    slot.classList.remove('is-cover', 'is-loading');
    slot.dataset.pg = pg == null ? '' : String(pg);
    if (pg == null) return;
    if (pg < 0) { coverSlot(slot, pg); return; }
    var hit = canv[pg];
    if (hit && hit.el) { slot.appendChild(hit.el); return; }
    slot.classList.add('is-loading');
    render(pg).then(function (cv) {
      if (slot.dataset.pg !== String(pg)) return;
      slot.textContent = ''; slot.appendChild(cv); slot.classList.remove('is-loading');
    }, function () { slot.classList.remove('is-loading'); });
  }
  function render(pg) {
    if (pg < 0 || pg >= N) return Promise.reject(fail('range'));
    var hit = canv[pg];
    if (hit) return hit.p;
    var w = pageW, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var job = queue.then(function () {
      if (w !== pageW) throw fail('stale');
      return pdfDoc.getPage(pg + 1).then(function (page) {
        var v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: w / v1.width * dpr });
        var cv = document.createElement('canvas');
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        cv.style.width = w + 'px'; cv.style.height = Math.round(w / PAGE_AR) + 'px';
        cv.setAttribute('aria-hidden', 'true');
        return page.render({ canvas: cv, canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () { return cv; });
      });
    });
    queue = job.catch(function () { /* 다음 쪽은 계속 그린다 */ });
    var entry = { p: job, el: null };
    canv[pg] = entry;
    job.then(function (cv) { entry.el = cv; }, function () { if (canv[pg] === entry) delete canv[pg]; });
    return job;
  }
  function trim() {
    var keep = {}; [cur - 1, cur, cur + 1].forEach(function (u) { if (u >= 0 && u < units()) pagesOf(u).forEach(function (p) { if (p != null && p >= 0) keep[p] = true; }); });
    Object.keys(canv).forEach(function (k) { if (!keep[k] && canv[k].el) { canv[k].el.width = 0; delete canv[k]; } });
  }
  function turnMotion(how) {
    if (reduce || !sheet || !sheet.animate || how === 'jump') return;
    if (how === 'open') {
      if (mode === 'spread' && !slotL.hidden) slotL.animate([{ transform: 'perspective(2200px) rotateY(-82deg)', opacity: 0 }, { transform: 'perspective(2200px) rotateY(0deg)', opacity: 1 }], { duration: 1100, easing: EASE });
      slotR.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: EASE });
      return;
    }
    var d = how === 'next' ? 1 : -1;
    sheet.animate([{ opacity: 0.4, transform: 'translateX(' + (16 * d) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: EASE });
  }

  /* ── 다시 흘린 본문 ───────────────────────────────── */
  var cols = null, flowEls = [], blockLen = [], bFirst = [], bLast = [], cFirst = [], pFirst = [], pLast = [], fPages = 0, fW = 0, fN = 1, imgUrls = {};
  var paper = null, paperL = null, paperR = null, win = null;   // win: 글이 보이는 창(밖으로 다음 쪽이 비치지 않게)   // 넓은 화면: 글 뒤에 깔리는 책 두 쪽
  function clean(h) { return String(h || '').replace(/<(?!\/?(b|i)>|br>)[^>]*>/g, ''); }
  function prepBlocks() {
    /* 프롤로그까지만 온 책: 끝에, 그 뒤는 초대받아야 열린다는 쪽을 하나 놓는다 */
    if (book.preview && !book.blocks.some(function (b) { return b.t === 'gate'; })) book.blocks.push({ t: 'gate', pg: book.preview });
    blockLen = book.blocks.map(function (b) { return b.h && typeof b.h === 'string' ? b.h.replace(/<[^>]+>/g, '').length : 0; });
    cols = null; flowEls = []; canv = {};
  }
  function gateEl() {
    var e = el('div', 'r-gate'), box = el('div'), acts = el('div', 'r-gate-acts');
    var go = el('button', 'btn btn-main', '받은 초대 주소로 들어가기'), back = el('button', 'btn btn-ink', '지도로 돌아가기');
    go.type = back.type = 'button';
    box.appendChild(el('h2', null, '여기까지가 프롤로그입니다.'));
    box.appendChild(el('p', null, '다음 쪽부터는 초대받은 사람에게 열립니다.'));
    box.appendChild(el('p', null, '이 책을 읽은 사람이 당신의 이름을 불러 초대장을 쓰면, 그 사람의 행성에서 당신에게 선이 이어지고 책이 끝까지 펼쳐집니다.'));
    go.addEventListener('click', function () { var o = opts; R.close(); if (o && o.onGate) o.onGate(); });
    back.addEventListener('click', function () { R.close(); });
    acts.appendChild(go); acts.appendChild(back); box.appendChild(acts); e.appendChild(box);
    return e;
  }
  function blockEl(b) {
    var e;
    switch (b.t) {
      case 'p': e = el('p', 'r-p'); e.innerHTML = clean(b.h); break;
      case 'core': e = el('p', 'r-core'); e.innerHTML = clean(b.h); break;
      case 'dict': e = el('p', 'r-dict'); e.innerHTML = clean(b.h); break;
      case 'epi': e = el('div', 'r-epi'); var q = el('p'); q.innerHTML = clean(b.h); e.appendChild(q); break;
      case 'sec': e = el('h2', 'r-sec'); e.innerHTML = clean(b.h); break;
      case 'ch': e = el('h3', 'r-ch'); e.innerHTML = clean(b.h); break;
      case 'part': case 'jang':
        e = el('div', 'r-' + b.t); var box = el('div');
        box.appendChild(el('small', null, b.label)); var t = el('h2'); t.innerHTML = clean(b.h); box.appendChild(t);
        e.appendChild(box); break;
      case 'img': case 'fig': case 'cover': case 'back':
        e = el('figure', b.t === 'back' ? 'r-backcover' : 'r-' + b.t); var im = el('img'); im.decoding = 'async';
        im.alt = b.t === 'cover' ? '앞표지. 「알을 그리는 새」, 임희준 지음.' : b.t === 'back' ? '뒤표지.' : '';
        im.width = b.w; im.height = b.ht; im.style.aspectRatio = b.w + ' / ' + b.ht;
        e.appendChild(im); break;
      case 'gate': e = gateEl(); break;
      default: e = el('div');
    }
    return e;
  }
  function enterFlow() {
    if (!cols) {
      cols = el('div', 'r-cols'); win = el('div', 'r-win'); win.appendChild(cols);
      flowEls = book.blocks.map(function (b, k) { var e = blockEl(b); e.dataset.k = k; cols.appendChild(e); return e; });
    }
    paintMarks();
    if (mode === 'book') {
      if (!paper) {
        paper = el('div', 'r-sheet r-paper'); paper.setAttribute('aria-hidden', 'true');
        paperL = el('div', 'r-page r-left'); paperR = el('div', 'r-page r-right');
        paper.appendChild(paperL); paper.appendChild(paperR);
      }
      stage.appendChild(paper);
    }
    stage.appendChild(win);
    return fontsReady().then(function () {
      layoutFlow();
      cur = -1;
      goFlow(flowPageOf(place), true);
    });
  }
  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var t = new Promise(function (ok) { setTimeout(ok, 2500); });
    return Promise.race([Promise.all([document.fonts.load('400 17px MaruBuri'), document.fonts.load('600 17px MaruBuri')]), t]).catch(function () { /* 기본 글꼴로 */ });
  }
  /* 글을 여러 단으로 흘린다. 한 단이 한 쪽이고, 한 화면에 fN쪽(폰 1, 넓은 화면 2)이 보인다 */
  function layoutFlow() {
    var W = stage.clientWidth, H = stage.clientHeight, n = 1, colW, colH, G, left, top, P, fs = '';
    if (mode === 'book') {
      n = W / H >= 1.12 ? 2 : 1;
      var padX = n === 2 ? 72 : 56, padY = 20;
      var pw = Math.floor(Math.min((H - 2 * padY) * 0.7, (W - 2 * padX) / n)), ph = Math.round(pw / 0.7);
      var mx = Math.round(pw * 0.095), mt = Math.round(pw * 0.11), mb = Math.round(pw * 0.13);
      var sx = Math.round((W - n * pw) / 2), sy = Math.round((H - ph) / 2);
      paper.style.width = n * pw + 'px'; paper.style.height = ph + 'px';
      paper.classList.toggle('is-one', n === 1); paperL.hidden = n === 1;
      colW = pw - 2 * mx; G = 2 * mx; P = pw; left = sx + mx; top = sy + mt; colH = ph - mt - mb;
      fs = (Math.max(15, Math.min(19, colW / 27)) * FS[fsi]).toFixed(1) + 'px';   // 한 줄에 스물일고여덟 자(기본 크기에서)
    } else {
      fs = (17 * FS[fsi]).toFixed(1) + 'px';
      var m = W >= 480 ? 34 : 24;
      colW = W - 2 * m; G = 2 * m; P = W; left = m; top = 54; colH = Math.max(200, H - top - 50);
    }
    fN = n; fW = n * P;
    cols.style.fontSize = fs;
    var tw = n * colW + (n - 1) * G;
    if (mode === 'book') {   /* 창을 글자리에 딱 맞춘다 */
      win.style.cssText = 'left:' + left + 'px;top:' + top + 'px;width:' + tw + 'px;height:' + colH + 'px';
      left = 0; top = 0;
    } else win.style.cssText = 'left:0;top:0;right:0;bottom:0';
    cols.style.left = left + 'px'; cols.style.top = top + 'px';
    cols.style.width = tw + 'px'; cols.style.height = colH + 'px';
    cols.style.columnWidth = colW + 'px'; cols.style.columnGap = G + 'px';
    cols.style.setProperty('--col-h', colH + 'px');
    cols.style.transition = 'none'; cols.style.transform = 'none';
    Array.prototype.slice.call(cols.querySelectorAll('.r-gap')).forEach(function (g) { g.remove(); });
    var maxP = 0;
    function measure() {
      var base = cols.getBoundingClientRect().left; maxP = 0;
      bFirst = []; bLast = []; cFirst = [];
      flowEls.forEach(function (e, k) {
        var r = e.getBoundingClientRect();
        var c0 = Math.max(0, Math.floor((r.left - base + 2) / P)), c1 = Math.max(c0, Math.floor((r.right - base - 2) / P));
        var a = Math.floor(c0 / n), b = Math.floor(c1 / n);
        cFirst[k] = c0; bFirst[k] = a; bLast[k] = b; if (b > maxP) maxP = b;
      });
    }
    measure();
    if (n === 2) {   /* 두 쪽 펼침: 앞표지는 오른쪽에 홀로, 뒤표지는 왼쪽에 홀로(닫힌 책처럼) */
      book.blocks.forEach(function (b, k) {   // 하나 끼울 때마다 뒤가 한 단씩 밀리므로 다시 잰다
        if ((b.t === 'cover' && cFirst[k] % 2 === 0) || (b.t === 'back' && cFirst[k] % 2 === 1)) {
          cols.insertBefore(el('div', 'r-gap'), flowEls[k]); measure();
        }
      });
    }
    fPages = maxP + 1;
    pFirst = []; pLast = [];
    for (var k = 0; k < flowEls.length; k++) {
      for (var p = bFirst[k]; p <= bLast[k]; p++) { if (pFirst[p] == null) pFirst[p] = k; pLast[p] = k; }
    }
    for (var q = 0; q < fPages; q++) { if (pFirst[q] == null) { pFirst[q] = pLast[q] = q ? pLast[q - 1] : 0; } }
  }
  function flowPageOf(pg) {
    for (var k = 0; k < book.blocks.length; k++) if (book.blocks[k].pg >= pg) return bFirst[k];
    return fPages - 1;
  }
  function goFlow(p, instant) {
    p = clamp(p, 0, fPages - 1);
    if (p === cur) return;
    var dir = p > cur ? 1 : -1;
    cur = p;
    if (!instant) {
      if (mode === 'flow' && root.classList.contains('is-chrome')) chromeHint();
      root.classList.remove('is-chrome');
    }
    /* 본문 전체(수백 쪽 너비)를 미끄러뜨리면 폰이 버거워한다. 자리는 단번에 옮기고, 화면 크기의 창만 살짝 움직인다 */
    cols.style.transform = 'translateX(' + (-p * fW) + 'px)';
    if (!instant && !reduce && stage.animate) stage.animate([{ opacity: 0.25, transform: 'translateX(' + (14 * dir) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
    var k0 = pFirst[p], k1 = pLast[p], B = book.blocks;
    var chars = 0; for (var k = k0; k <= k1; k++) chars += blockLen[k];
    setPlace(B[k0].pg);
    viewed(B[k0].pg, B[k1].pg, Math.min(chars, 900));
    if (!guest && p === fPages - 1 && progress >= 0.9 && progress < 1 && !endNoted && Al.note) {
      endNoted = true; Al.note('아직 머물러 읽지 않은 쪽이 있습니다. 차례에서 점이 찍히지 않은 곳을 펴 보십시오.', 7000);
    }
    var tone = '', tones = ['', '']; for (var j = k0; j <= k1; j++) {
      var tj = B[j].t === 'part' ? 'navy' : B[j].t === 'jang' ? 'cream' : (B[j].t === 'cover' || B[j].t === 'back') && mode === 'book' ? 'bare' : '';
      if (!tj) continue;
      if (tj === 'bare') { tones = ['bare', 'bare']; break; }
      tone = tj; tones[fN === 2 ? clamp(cFirst[j] - p * 2, 0, 1) : 1] = tj;
    }
    if (mode === 'book') {   /* 넓은 화면은 화면 전체가 아니라 그 쪽 종이만 물든다. 표지는 종이 없이 책 한 권으로 */
      root.dataset.tone = '';
      paperL.dataset.tone = tones[0]; paperR.dataset.tone = tones[1];
    } else root.dataset.tone = tone;
    drawFoot(); drawWhere(B[k0].t === 'gate' ? -1 : B[k0].pg); loadImgs(p);
    btnPrev.disabled = p === 0; btnNext.disabled = p === fPages - 1;
    flowEls.forEach(function (e, k) {
      var on = k >= k0 && k <= k1; if (on) e.removeAttribute('aria-hidden'); else e.setAttribute('aria-hidden', 'true');
      /* 화면 밖에 있는 문턱 쪽의 단추에 Tab이 닿으면 본문이 통째로 밀린다 */
      if (B[k].t === 'gate') Array.prototype.forEach.call(e.querySelectorAll('button'), function (b) { b.tabIndex = on ? 0 : -1; });
    });
  }
  function loadImgs(p) {
    for (var q = Math.max(0, p - 1); q <= Math.min(fPages - 1, p + 2); q++) {
      for (var k = pFirst[q]; k <= pLast[q]; k++) {
        var b = book.blocks[k];
        if (!/^(img|fig|cover|back)$/.test(b.t)) continue;
        (function (k, b) {
          var im = flowEls[k].firstChild;
          if (im.src || im.dataset.busy) return;
          im.dataset.busy = '1';
          imgUrl('img/' + b.src).then(function (u) { im.src = u; }, function () { delete im.dataset.busy; });
        })(k, b);
      }
    }
  }

  function chromeHint() {
    try { if (localStorage.getItem('al-chrome-hint')) return; localStorage.setItem('al-chrome-hint', '1'); } catch (e) { return; }
    if (Al.note) Al.note('화면 가운데를 누르면 메뉴가 다시 나타납니다.', 3600);
  }
  function syncFs() { btnSmall.disabled = fsi <= 0; btnBig.disabled = fsi >= FS.length - 1; }
  function setFs(i) {
    i = clamp(i, 0, FS.length - 1); if (i === fsi) return;
    fsi = i; syncFs();
    try { localStorage.setItem('al-fs', String(FS[fsi])); } catch (e) { /* 이번만 바뀐다 */ }
    relayout();
  }
  /* 폰에서 아래에서 올라온 차례는 손잡이를 끌어내리면 닫힌다 */
  function tocGrip() {
    var g = el('div', 'grip'), y0 = null;
    g.setAttribute('aria-hidden', 'true'); tocNav.insertBefore(g, tocNav.firstChild);
    g.addEventListener('pointerdown', function (e) { y0 = e.clientY; try { g.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ } });
    g.addEventListener('pointermove', function (e) { if (y0 == null) return; var d = Math.max(0, e.clientY - y0); tocNav.style.transform = d ? 'translateY(' + d + 'px)' : ''; });
    g.addEventListener('pointerup', function (e) { if (y0 == null) return; var d = e.clientY - y0; y0 = null; tocNav.style.transform = ''; if (d > 70) { closeToc(); btnToc.focus(); } });
    g.addEventListener('pointercancel', function () { y0 = null; tocNav.style.transform = ''; });
  }

  /* ── 차례 ─────────────────────────────────────────── */
  var tocRows = [];   // 차례의 줄마다: { li, b, sr, a, z } (a~z: 그 줄이 맡은 인쇄본 쪽)
  function buildToc() {
    var cut = guest ? book.preview || 0 : 0, T = book.toc;
    tocList.textContent = ''; tocRows = [];
    T.forEach(function (t, i) {
      var li = el('li', 'lv' + t.lv), b = el('button', null, t.x), sr = el('span', 'sr-only'), locked = cut > 0 && t.pg >= cut, z = N - 1, j;
      b.type = 'button';
      for (j = i + 1; j < T.length; j++) if (T[j].lv <= t.lv) { z = T[j].pg - 1; break; }   // 다음 같은 층(또는 더 큰 묶음)의 앞 쪽까지
      if (locked) { li.classList.add('is-locked'); sr.textContent = ', 초대받은 사람에게 열립니다'; }
      b.appendChild(sr);
      b.addEventListener('click', function () { closeToc(); jumpTo(locked ? cut : t.pg); });
      li.appendChild(b); tocList.appendChild(li);
      tocRows.push({ li: li, b: b, sr: sr, a: t.pg, z: z, locked: locked });
    });
    tocFine.textContent = guest
      ? '프롤로그까지 펼쳐 볼 수 있습니다. 그 뒤는 초대받은 사람에게 열립니다.'
      : '머물러 읽은 쪽을 읽은 분량에 넣습니다. 차례와 상관없이, 읽은 만큼 당신의 행성이 밝아집니다. 점이 찍힌 곳은 다 읽은 곳입니다.';
  }
  function tocAt(pg, maxLv) {
    var hit = null; book.toc.forEach(function (t) { if (t.pg <= pg && t.lv <= maxLv) hit = t; }); return hit;
  }
  function toggleToc() { if (tocNav.hidden) openToc(); else closeToc(); }
  function openToc() {
    var now = book.toc.indexOf(tocAt(place, 2));
    closeMark();
    tocRows.forEach(function (r, i) {
      if (i === now) r.b.setAttribute('aria-current', 'true'); else r.b.removeAttribute('aria-current');
      if (r.locked || guest || !read) return;
      var done = true, p; for (p = r.a; p <= r.z; p++) if (!read[p]) { done = false; break; }
      r.li.classList.toggle('is-read', done); r.sr.textContent = done ? ', 다 읽음' : '';
    });
    tocNav.hidden = false; btnToc.setAttribute('aria-expanded', 'true'); root.classList.add('is-toc');
    var c = tocList.querySelector('[aria-current]') || tocList.querySelector('button');
    if (c) { c.focus({ preventScroll: true }); c.scrollIntoView({ block: 'center' }); }
  }
  function closeToc() {
    if (!tocNav || tocNav.hidden) return;
    tocNav.hidden = true; btnToc.setAttribute('aria-expanded', 'false'); root.classList.remove('is-toc');
  }

  /* ── 고개를 갸웃한 자리 ───────────────────────────────
     읽다가 걸린 문단을 골라 지은이에게 남긴다(쪽지는 적어도 되고 안 적어도 된다). 남긴 사람과 지은이만 본다.
     문단은 블록 번호와 첫머리 글로 기억한다. 책을 고쳐 번호가 밀리면 첫머리가 맞지 않는 표시는 그리지 않는다. */
  var relayoutLater = false;
  function textOf(k) { return flowEls[k] ? flowEls[k].textContent.replace(/\s+/g, ' ').trim() : ''; }
  function markOn(k) { var m = marks[k]; return !!(m && m.quote && textOf(k).indexOf(m.quote) === 0); }
  function paintMarks() { flowEls.forEach(function (e, k) { e.classList.toggle('is-mark', markOn(k)); }); }
  function chosenMark() { var r = markList.querySelector('input:checked'); return r ? +r.value : null; }
  function syncMark() {
    var k = chosenMark(), on = k != null && markOn(k);
    markNote.value = on && marks[k].note ? marks[k].note : '';
    markDel.hidden = !on; markOk.textContent = on ? '고쳐 남기기' : '남기기'; markErr.hidden = true;
  }
  function openMark() {
    if (guest || !book || !flowy() || !wait.hidden) return;
    var ks = [], k, pre = null;
    for (k = pFirst[cur]; k <= pLast[cur]; k++) if (/^(p|core|dict)$/.test(book.blocks[k].t) && blockLen[k] > 0) ks.push(k);
    closeToc();
    markList.textContent = '';
    ks.forEach(function (k) {
      var l = el('label', 'radio'), r = document.createElement('input'), t = textOf(k);
      r.type = 'radio'; r.name = 'r-mark'; r.value = k;
      /* 앞 화면에서 이어진 문단은 이 화면에 보이는 끝머리로, 나머지는 첫머리로 알아보게 한다 */
      l.appendChild(r); l.appendChild(el('span', null, t.length <= 30 ? t : bFirst[k] < cur ? '…' + t.slice(-28) : t.slice(0, 29) + '…'));
      if (markOn(k)) { l.classList.add('is-on'); l.appendChild(el('span', 'sr-only', ', 표시해 둠')); if (pre == null) pre = r; }
      markList.appendChild(l);
    });
    markLead.textContent = ks.length ? '읽다가 고개를 갸웃한 문단을 골라 주십시오. 지은이에게만 보입니다.' : '이 화면에는 표시할 문단이 없습니다. 글이 있는 쪽에서 다시 눌러 주십시오.';
    markForm.hidden = !ks.length;
    if (!pre && ks.length === 1) pre = markList.querySelector('input');
    if (pre) pre.checked = true;
    syncMark(); busyMark(false);
    markNav.hidden = false; btnMark.setAttribute('aria-expanded', 'true'); root.classList.add('is-toc');
    var f = pre || markList.querySelector('input') || btnMark;
    f.focus({ preventScroll: true });
  }
  function closeMark() {
    if (!markNav || markNav.hidden) return;
    markNav.hidden = true; btnMark.setAttribute('aria-expanded', 'false'); root.classList.remove('is-toc');
    if (relayoutLater) { relayoutLater = false; relayout(); }
  }
  function closePanels() { closeToc(); closeMark(); }
  function panelOpen() { return !!(tocNav && markNav && (!tocNav.hidden || !markNav.hidden)); }
  function busyMark(on) { markOk.disabled = markDel.disabled = on; markOk.setAttribute('aria-busy', on ? 'true' : 'false'); }
  function failMark(e) { busyMark(false); markErr.textContent = S.message(e); markErr.hidden = false; }
  function keepMark() {
    var k = chosenMark(), note = markNote.value.trim(), m;
    if (k == null) { markErr.textContent = '표시할 문단을 하나 골라 주십시오.'; markErr.hidden = false; return; }
    if (!opts.onMark) return;
    m = { k: k, pg: book.blocks[k].pg, quote: textOf(k).slice(0, 60), note: note || null, ver: files.ver };
    busyMark(true);
    opts.onMark(m).then(function () {
      marks[k] = m; paintMarks(); closeMark(); btnMark.focus({ preventScroll: true });
      if (Al.note) Al.note('고개를 갸웃한 자리를 지은이에게 남겼습니다.');
    }, failMark);
  }
  function dropMark() {
    var k = chosenMark(); if (k == null || !opts.onUnmark) return;
    busyMark(true);
    opts.onUnmark(k).then(function () {
      delete marks[k]; paintMarks(); closeMark(); btnMark.focus({ preventScroll: true });
      if (Al.note) Al.note('표시를 지웠습니다.');
    }, failMark);
  }

  /* ── 아래 줄과 위 머리 ────────────────────────────── */
  function drawFoot() {
    var label;
    if (flowy()) label = (cur + 1) + ' / ' + fPages;
    else {
      var pgs = pagesOf(cur).filter(function (x) { return x != null; });
      label = pgs[0] === FRONT ? '앞표지' : pgs[0] === BACK ? '뒤표지' : pgs.map(function (p) { return p + 1; }).join('–') + '쪽 / ' + N;
    }
    num.textContent = label;
    lineRead.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
    lineAt.style.left = (N > 1 ? (place / (N - 1)) * 100 : 0).toFixed(2) + '%';
    foot.title = guest ? '' : Math.round(progress * 100) + '% 읽음';
  }
  function drawWhere(pg) { var t = tocAt(pg, 1); where.textContent = t ? t.x : '알을 그리는 새'; }
  /* 화면 읽기 프로그램을 위해: 인쇄본 쪽은 그림이라, 그 쪽의 글을 따로 둔다 */
  function speak(a, b, cover) {
    if (flowy()) return;
    srText.textContent = '';
    if (cover != null) { srText.appendChild(el('p', null, cover === FRONT ? '앞표지. 「알을 그리는 새」, 임희준 지음.' : '뒤표지.')); return; }
    book.blocks.forEach(function (x) {
      if (x.pg < a || x.pg > b || !x.h || typeof x.h !== 'string') return;
      var p = el('p'); p.textContent = (x.label ? x.label + ' ' : '') + x.h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, ''); srText.appendChild(p);
    });
  }

  /* ── 전체 화면 ────────────────────────────────────── */
  function fullApi() { var d = document.documentElement; return !!(d.requestFullscreen || d.webkitRequestFullscreen); }
  function fullEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function goFull() {
    var d = document.documentElement;
    try {
      var p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen && d.webkitRequestFullscreen();
      if (p && p.catch) p.catch(function () { /* 거절되면 그대로 읽는다 */ });
    } catch (e) { /* 지원하지 않음 */ }
  }
  function exitFull() {
    try { var p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen && document.webkitExitFullscreen(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* 무시 */ }
  }
  function syncFull() {
    if (!btnFull) return;
    var on = !!fullEl();
    btnFull.innerHTML = on ? ICON.unfull : ICON.full;
    btnFull.setAttribute('aria-label', on ? '전체 화면 끝내기' : '전체 화면');
  }

  /* ── 손과 글쇠 ────────────────────────────────────── */
  function bindInput() {
    var sx = 0, sy = 0, st = 0, down = false;
    stage.addEventListener('pointerdown', function (e) { if (e.button) return; down = true; sx = e.clientX; sy = e.clientY; st = Date.now(); });
    stage.addEventListener('pointercancel', function () { down = false; });
    stage.addEventListener('pointerup', function (e) {
      if (!down) return; down = false;
      if (!book || !wait.hidden) return;
      if (panelOpen()) { closePanels(); return; }   // 차례나 갸웃 쪽지가 열려 있으면, 본문을 건드리는 손짓은 그것을 닫기만 한다
      var dx = e.clientX - sx, dy = e.clientY - sy, W = stage.clientWidth;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) { if (dx < 0) next(); else prev(); return; }
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10 || Date.now() - st > 600) return;
      if (e.target && e.target.closest && e.target.closest('.r-gate button')) return;   // 문턱 쪽의 단추는 단추가 맡는다
      var r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / W;
      if (mode === 'flow') {
        if (x < 0.3) prev(); else if (x > 0.7) next(); else root.classList.toggle('is-chrome');
      } else if (mode === 'book' ? paper : sheet) {
        var s = (mode === 'book' ? paper : sheet).getBoundingClientRect();
        if (e.clientX < s.left + s.width / 2) prev(); else next();
      }
    });
    var acc = 0, lock = 0;
    stage.addEventListener('wheel', function (e) {
      if (mode === 'flow' || !book || panelOpen()) return;
      e.preventDefault();
      if (Date.now() < lock) return;
      acc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(acc) > 50) { if (acc > 0) next(); else prev(); acc = 0; lock = Date.now() + 380; }
    }, { passive: false });
    document.addEventListener('keydown', function (e) {
      if (!R.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!tocNav.hidden) { closeToc(); btnToc.focus(); } else if (!markNav.hidden) { closeMark(); btnMark.focus(); } else R.close();
        return;
      }
      if (e.key === 'Tab') { trap(e); return; }
      if (!book || !wait.hidden || panelOpen() || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target && e.target.closest && e.target.closest('.r-gate button') && e.key === ' ') return;   // 단추 위의 사이띄개는 단추를 누른다
      if (/^(ArrowRight|PageDown)$/.test(e.key) || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); next(); }
      else if (/^(ArrowLeft|PageUp)$/.test(e.key) || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); prev(); }
      else if (e.key === 'Home') { e.preventDefault(); jumpTo(0); }
    });
    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(relayout, 180); });
    document.addEventListener('visibilitychange', function () { if (document.hidden && R.isOpen) flushSave(); });
    window.addEventListener('pagehide', function () { if (R.isOpen) flushSave(); });
  }
  function trap(e) {
    var f = Array.prototype.filter.call(root.querySelectorAll('button, [href], input, textarea'), function (n) { return !n.disabled && n.tabIndex >= 0 && n.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  }
  function relayout() {
    if (!R.isOpen || !book || !wait.hidden) return;
    /* 쪽지를 적는 동안(폰 자판이 오르내리며 화면 크기가 바뀐다)에는 본문을 다시 짜지 않고, 닫을 때 한 번에 짠다 */
    if (markNav && !markNav.hidden) { relayoutLater = true; return; }
    var m = pickMode();
    if (m !== mode) { setMode(m); return; }
    if (flowy()) { layoutFlow(); cur = -1; goFlow(flowPageOf(place), true); }
    else { sizePrint(); showUnit(unitOf(place), 'redraw'); }
  }
})();
