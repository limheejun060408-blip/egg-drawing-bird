/* 알을 그리는 새 · 우주 지도
   지은이는 가운데의 별('알'), 읽는 사람은 행성, 책이 건네진 길은 손으로 그은 선. */
(function () {
  'use strict';
  var Al = window.Al, P = Al.planets;
  var U = (Al.universe = {});

  var INK = '#14130f', CREAM = '243,236,214';
  var RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var cv, ctx, W = 0, H = 0, DPR = 1;
  var cam = { x: 0, y: 0, k: 1, ox: 0, oy: 0 };   // ox, oy: 쪽지가 화면 한쪽을 가릴 때 가운데를 비켜 잡는 양
  var nodes = [], byId = {}, pending = [], ghost = null;
  var meId = null, selectedId = null, hoverId = null, locked = false;
  var anims = [], camAnim = null, stars = [], running = false;
  var K_MIN = 0.32, K_MAX = 3.2, STAR_R = 30, EGG = 2.15;

  /* ── 작은 도구들 ──────────────────────────────────── */
  function hash(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function n1(seed, t) { var i = Math.floor(t), f = t - i, a = hash(seed + i), b = hash(seed + i + 1), u = f * f * (3 - 2 * f); return (a + (b - a) * u) * 2 - 1; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function easeOut(t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function tween(dur, fn, ease) {
    return new Promise(function (res) {
      if (RM) dur = Math.min(dur, 1);
      var a = { t0: null, dur: dur, fn: fn, ease: ease || easeOut, res: res, dead: false };
      anims.push(a);
      });
  }

  function sx(x) { return (x - cam.x) * cam.k + W / 2 + cam.ox; }
  function sy(y) { return (y - cam.y) * cam.k + H / 2 + cam.oy; }

  /* ── 알: 내 행성을 감싸는, 닫히지 않은 손그림 선 ──── */
  var eggPts = [], eggRho = new Float32Array(72);
  (function () {
    var M = 110, i, th, wob, x, y, b;
    for (i = 0; i <= M; i++) {
      th = 0.5 + (i / M) * 6.2832 * 0.935;
      wob = 1 + n1(41, th * 1.3) * 0.022;
      x = Math.cos(th) * (1 + 0.13 * Math.sin(th)) * wob;
      y = (Math.sin(th) * 1.15 - 0.06) * wob;
      eggPts.push(x, y);
    }
    for (i = 0; i < eggPts.length; i += 2) {
      b = Math.floor(((Math.atan2(eggPts[i + 1], eggPts[i]) + Math.PI) / 6.2832) * 72) % 72;
      eggRho[b] = Math.max(eggRho[b], Math.hypot(eggPts[i], eggPts[i + 1]));
    }
    for (i = 0; i < 72; i++) if (!eggRho[i]) eggRho[i] = eggRho[(i + 71) % 72] || 1.1;
  })();

  /* 선이 행성에 닿기 전에 멈추는 자리. 표지의 알처럼 선은 끝까지 닫히지 않는다 */
  function standoff(n, ang) {
    if (n.id === 'author') return STAR_R + 12;
    if (n.id === meId) return eggRho[Math.floor(((ang + Math.PI) / 6.2832) * 72) % 72] * n.r * EGG + 6;
    return n.r + (n.review ? n.r * 0.95 : 0) + 6;
  }

  /* 손으로 그은 듯 살짝 흔들리는 선 */
  function handPath(x0, y0, x1, y1, seed) {
    var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, N = Math.max(6, Math.ceil(len / 4));
    var nx = -dy / len, ny = dx / len, bow = (hash(seed) - 0.5) * len * 0.1, pts = new Float32Array((N + 1) * 2), i, t, env, off;
    for (i = 0; i <= N; i++) {
      t = i / N; env = Math.sin(Math.PI * t);
      off = bow * env + n1(seed * 3.3, t * len / 34) * 2.1 * Math.min(1, env * 3);
      pts[i * 2] = x0 + dx * t + nx * off; pts[i * 2 + 1] = y0 + dy * t + ny * off;
    }
    return pts;
  }
  function buildEdge(n) {
    var p = byId[n.parent]; if (!p) return;
    var a = Math.atan2(n.y - p.y, n.x - p.x), s0 = standoff(p, a), s1 = standoff(n, a + Math.PI);
    n.path = handPath(p.x + Math.cos(a) * s0, p.y + Math.sin(a) * s0, n.x - Math.cos(a) * s1, n.y - Math.sin(a) * s1, n.seed);
  }
  function strokePath(pts, frac, dx, dy) {
    var n = pts.length / 2, last = (n - 1) * clamp(frac, 0, 1), k = Math.floor(last), f = last - k, i;
    ctx.beginPath(); ctx.moveTo(pts[0] + dx, pts[1] + dy);
    for (i = 1; i <= k; i++) ctx.lineTo(pts[i * 2] + dx, pts[i * 2 + 1] + dy);
    if (k < n - 1 && f > 0) ctx.lineTo(pts[k * 2] + (pts[k * 2 + 2] - pts[k * 2]) * f + dx, pts[k * 2 + 1] + (pts[k * 2 + 3] - pts[k * 2 + 1]) * f + dy);
    ctx.stroke();
  }
  function pointOn(pts, frac) {
    var n = pts.length / 2, last = (n - 1) * clamp(frac, 0, 1), k = Math.min(n - 2, Math.floor(last)), f = last - k;
    return [pts[k * 2] + (pts[k * 2 + 2] - pts[k * 2]) * f, pts[k * 2 + 1] + (pts[k * 2 + 3] - pts[k * 2 + 1]) * f];
  }
  /* 연필 선: 굵은 한 줄 위에 살짝 비껴 옅은 한 줄을 겹친다 */
  function pencil(pts, frac, alpha, width) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(' + CREAM + ',' + alpha.toFixed(3) + ')'; ctx.lineWidth = width; strokePath(pts, frac, 0, 0);
    ctx.strokeStyle = 'rgba(' + CREAM + ',' + (alpha * 0.45).toFixed(3) + ')'; ctx.lineWidth = width * 0.6; strokePath(pts, frac, 0.5 / cam.k, 0.4 / cam.k);
  }

  /* ── 배치 ─────────────────────────────────────────── */
  function restLen(n) { return n.depth === 1 ? 152 : 114; }
  function layout() {
    var root = byId.author, rnd = Al.rng(7);
    (function count(n) { n.leaves = n.children.length ? n.children.reduce(function (s, c) { return s + count(c); }, 0) : 1; return n.leaves; })(root);
    (function place(n, a0, a1, depth) {
      n.depth = depth;
      var a = (a0 + a1) / 2, rad = depth === 0 ? 0 : 152 + (depth - 1) * 118, s = a0;
      n.x = Math.cos(a) * rad + (depth ? (rnd() - 0.5) * 16 : 0); n.y = Math.sin(a) * rad + (depth ? (rnd() - 0.5) * 16 : 0);
      n.children.forEach(function (c) { var span = (a1 - a0) * c.leaves / n.leaves; place(c, s, s + span, depth + 1); s += span; });
    })(root, -2.7, -2.7 + 6.2832, 0);
    var it, i, j, a, b, dx, dy, d2, d, f, p;
    for (it = 0; it < 260; it++) {
      for (i = 0; i < nodes.length; i++) { nodes[i].fx = 0; nodes[i].fy = 0; }
      for (i = 0; i < nodes.length; i++) for (j = i + 1; j < nodes.length; j++) {
        a = nodes[i]; b = nodes[j]; dx = b.x - a.x; dy = b.y - a.y; d2 = dx * dx + dy * dy + 0.01; d = Math.sqrt(d2);
        f = Math.min(6, 3400 / d2); dx = dx / d * f; dy = dy / d * f;
        a.fx -= dx; a.fy -= dy; b.fx += dx; b.fy += dy;
      }
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i]; p = byId[a.parent]; if (!p) continue;
        dx = a.x - p.x; dy = a.y - p.y; d = Math.hypot(dx, dy) || 1; f = (d - restLen(a)) * 0.07;
        dx = dx / d * f; dy = dy / d * f; a.fx -= dx; a.fy -= dy; p.fx += dx * 0.5; p.fy += dy * 0.5;
      }
      for (i = 0; i < nodes.length; i++) { a = nodes[i]; if (a.id === 'author') continue; a.x += a.fx * 0.6; a.y += a.fy * 0.6; }
    }
    nodes.forEach(buildEdge);
  }

  /* 새 행성이 놓일 빈자리를 건넨 사람 곁에서 찾는다. 다른 행성은 움직이지 않는다 */
  function findSpot(parent, extraR) {
    var L = 104 + (parent.id === meId ? parent.r * EGG * 0.5 : 0) + (extraR || 0), best = null, bestScore = -1e9, i, a, x, y, md, j, o, d, out, score;
    var others = nodes.concat(pending);
    if (ghost) others = others.concat([ghost]);
    out = parent.id === 'author' ? 0 : Math.atan2(parent.y, parent.x);
    for (i = 0; i < 48; i++) {
      a = (i / 48) * 6.2832; x = parent.x + Math.cos(a) * L; y = parent.y + Math.sin(a) * L; md = 1e9;
      for (j = 0; j < others.length; j++) { o = others[j]; if (o === parent) continue; d = Math.hypot(o.x - x, o.y - y); if (d < md) md = d; }
      score = Math.min(md, 130) + 26 * Math.cos(a - out);
      if (score > bestScore) { bestScore = score; best = { x: x, y: y }; }
    }
    return best;
  }

  function makeNode(spec) {
    var p = byId[spec.parent], n = {
      id: spec.id, name: spec.name, parent: spec.parent || null, rel: spec.rel || null,
      progress: spec.progress || 0, review: spec.review || null, children: [],
      x: 0, y: 0, depth: p ? p.depth + 1 : 0, appear: 1, draw: 1, egg: 0, flash: 0, path: null
    };
    n.seed = 0; for (var i = 0; i < n.id.length; i++) n.seed = (n.seed * 31 + n.id.charCodeAt(i)) % 9973;
    n.variant = n.seed % P.VARIANTS;
    n.r = 15;
    nodes.push(n); byId[n.id] = n;
    if (p) { p.children.push(n); sizeOf(p); }
    return n;
  }
  function sizeOf(n) { if (n.id !== 'author') n.r = Math.min(24, 15 + 2.6 * Math.sqrt(n.children.length)); }

  /* ── 카메라 ───────────────────────────────────────── */
  function stopCam() { if (camAnim) { camAnim.dead = true; camAnim = null; } }
  function camTo(x, y, k, dur, ease, ox, oy) {
    stopCam();
    var x0 = cam.x, y0 = cam.y, k0 = cam.k, ox0 = cam.ox, oy0 = cam.oy;
    if (ox == null) ox = cam.ox; if (oy == null) oy = cam.oy;
    if (!dur || RM) { cam.x = x; cam.y = y; cam.k = k; cam.ox = ox; cam.oy = oy; return Promise.resolve(); }
    var pr = tween(dur, function (t) {
      cam.x = x0 + (x - x0) * t; cam.y = y0 + (y - y0) * t; cam.k = Math.exp(Math.log(k0) + (Math.log(k) - Math.log(k0)) * t);
      cam.ox = ox0 + (ox - ox0) * t; cam.oy = oy0 + (oy - oy0) * t;
    }, ease || easeInOut);
    camAnim = anims[anims.length - 1];
    return pr;
  }
  function zoomAt(px, py, factor) {
    var k = clamp(cam.k * factor, K_MIN, K_MAX), wx = (px - W / 2 - cam.ox) / cam.k + cam.x, wy = (py - H / 2 - cam.oy) / cam.k + cam.y;
    cam.k = k; cam.x = wx - (px - W / 2 - cam.ox) / k; cam.y = wy - (py - H / 2 - cam.oy) / k;
  }
  /* 내 행성과 나를 건넨 사람이 한 화면에 들어오는 배율 */
  function homeK() {
    var me = byId[meId]; if (!me) return 1.15;
    if (me.id === 'author') {   /* 지은이는 우주 전체가 한눈에 들어오게 */
      var far = 160; nodes.concat(pending).forEach(function (n) { far = Math.max(far, Math.hypot(n.x - me.x, n.y - me.y) + 50); });
      return clamp((Math.min(W, H) * 0.46) / far, K_MIN, 1.15);
    }
    var p = byId[me.parent], d = p ? Math.hypot(me.x - p.x, me.y - p.y) : 130;
    return clamp((Math.min(W, H) * 0.36) / d, 0.9, 1.75);
  }

  /* ── 그리기 ───────────────────────────────────────── */
  function makeStars() {
    var rnd = Al.rng(99), i, layer;
    stars = [];
    for (i = 0; i < 300; i++) {
      layer = i < 170 ? 0 : i < 260 ? 1 : 2;
      stars.push({ x: rnd(), y: rnd(), s: layer === 0 ? 0.7 + rnd() * 0.5 : layer === 1 ? 1 + rnd() * 0.7 : 1.5 + rnd() * 0.9, a: 0.16 + rnd() * (layer === 2 ? 0.5 : 0.34), par: [0.03, 0.07, 0.14][layer], tw: rnd() < 0.16 ? 0.4 + rnd() * 1.2 : 0, ph: rnd() * 6.28, warm: rnd() < 0.12 });
    }
  }
  function drawSky(t) {
    ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
    var st = byId.author, px = sx(st.x), py = sy(st.y), rad = Math.max(380, 560 * cam.k), g = ctx.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(255,196,128,0.085)'); g.addColorStop(0.45, 'rgba(255,170,110,0.025)'); g.addColorStop(1, 'rgba(255,170,110,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    var T = 1000, i, s, bx, by, x, y, a;
    for (i = 0; i < stars.length; i++) {
      s = stars[i];
      bx = ((s.x * T - cam.x * s.par * 6) % T + T) % T; by = ((s.y * T - cam.y * s.par * 6) % T + T) % T;
      a = s.a * (s.tw && !RM ? 0.7 + 0.3 * Math.sin(t * s.tw + s.ph) : 1);
      ctx.fillStyle = s.warm ? 'rgba(255,214,170,' + a.toFixed(3) + ')' : 'rgba(' + CREAM + ',' + a.toFixed(3) + ')';
      for (x = bx - T; x < W; x += T) for (y = by - T; y < H; y += T) {
        if (x < -3 || y < -3) continue;
        if (s.s < 1.5) ctx.fillRect(x, y, s.s, s.s);
        else { ctx.beginPath(); ctx.arc(x, y, s.s * 0.5, 0, 6.2832); ctx.fill(); }
      }
    }
  }
  function drawStar(n, t) {
    var fl = RM ? 1 : 1 + 0.035 * Math.sin(t * 1.3) + 0.02 * Math.sin(t * 3.7 + 1), g;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, 190 * fl);
    g.addColorStop(0, 'rgba(255,186,110,0.21)'); g.addColorStop(0.3, 'rgba(255,160,90,0.06)'); g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, 190 * fl, 0, 6.2832); ctx.fill();
    g = ctx.createRadialGradient(n.x, n.y, STAR_R * 0.5, n.x, n.y, STAR_R * 2.5 * fl);
    g.addColorStop(0, 'rgba(255,220,160,0.6)'); g.addColorStop(0.42, 'rgba(255,186,110,0.19)'); g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, STAR_R * 2.5 * fl, 0, 6.2832); ctx.fill();
    ctx.restore();
    g = ctx.createRadialGradient(n.x - 5, n.y - 6, 0, n.x, n.y, STAR_R);
    g.addColorStop(0, '#fbeed6'); g.addColorStop(0.55, '#f5dcab'); g.addColorStop(0.9, '#eabb78'); g.addColorStop(1, '#d99d58');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, STAR_R, 0, 6.2832); ctx.fill();
  }
  function drawEgg(n) {
    var R = n.r * EGG, cnt = eggPts.length / 2, upto = Math.floor((cnt - 1) * n.egg), i;
    if (upto < 1) return;
    function trace(dx, dy) {
      ctx.beginPath(); ctx.moveTo(n.x + eggPts[0] * R + dx, n.y + eggPts[1] * R + dy);
      for (i = 1; i <= upto; i++) ctx.lineTo(n.x + eggPts[i * 2] * R + dx, n.y + eggPts[i * 2 + 1] * R + dy);
    }
    if (n.egg >= 1) { trace(0, 0); ctx.closePath(); ctx.fillStyle = 'rgba(223,230,242,0.055)'; ctx.fill(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    trace(0, 0); ctx.strokeStyle = 'rgba(' + CREAM + ',0.9)'; ctx.lineWidth = 1.5 / Math.pow(cam.k, 0.5); ctx.stroke();
    trace(0.5 / cam.k, 0.4 / cam.k); ctx.strokeStyle = 'rgba(' + CREAM + ',0.35)'; ctx.lineWidth = 0.9 / Math.pow(cam.k, 0.5); ctx.stroke();
  }
  function label(text, x, y, size, alpha, weight) {
    if (alpha <= 0.02) return;
    ctx.font = (weight || 400) + ' ' + size + 'px "MaruBuri", "Nanum Myeongjo", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(20,19,15,' + (0.82 * alpha).toFixed(3) + ')'; ctx.strokeText(text, x, y);
    ctx.fillStyle = 'rgba(' + CREAM + ',' + alpha.toFixed(3) + ')'; ctx.fillText(text, x, y);
  }

  function draw(t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawSky(t);
    var k = cam.k, star = byId.author, i, n, p, a, lw = 1.25 / Math.pow(k, 0.55);
    var mx = 80 / k, x0 = cam.x - (W / 2 + cam.ox) / k - mx, x1 = cam.x + (W / 2 - cam.ox) / k + mx, y0 = cam.y - (H / 2 + cam.oy) / k - mx, y1 = cam.y + (H / 2 - cam.oy) / k + mx;
    function seen(o) { return o.x > x0 && o.x < x1 && o.y > y0 && o.y < y1; }

    ctx.save();
    ctx.translate(W / 2 + cam.ox, H / 2 + cam.oy); ctx.scale(k, k); ctx.translate(-cam.x, -cam.y);

    /* 선 */
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; if (!n.path || n.draw <= 0) continue; p = byId[n.parent];
      if (!seen(n) && !seen(p)) continue;
      a = 0.2 + 0.42 * n.progress;
      if (n.id === selectedId || n.parent === selectedId || n.id === meId || n.parent === meId) a = Math.max(a, 0.62);
      pencil(n.path, n.draw, a, lw);
      if (n.draw < 1) {   /* 선을 긋는 끝: 부리의 산호색 한 점 */
        a = pointOn(n.path, n.draw);
        ctx.fillStyle = '#f08a73'; ctx.beginPath(); ctx.arc(a[0], a[1], 3.2 / Math.pow(k, 0.6), 0, 6.2832); ctx.fill();
      }
    }
    /* 아직 열리지 않은 초대와, 쓰는 중인 초대 */
    var gs = ghost ? pending.concat([ghost]) : pending, me = byId[meId];
    ctx.setLineDash([3 / k, 6 / k]);
    for (i = 0; i < gs.length; i++) {
      n = gs[i]; if (!me) break;
      if (!n.path) { a = Math.atan2(n.y - me.y, n.x - me.x); p = standoff(me, a); n.path = handPath(me.x + Math.cos(a) * p, me.y + Math.sin(a) * p, n.x - Math.cos(a) * 22, n.y - Math.sin(a) * 22, n.seed); }
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(' + CREAM + ',0.5)'; ctx.lineWidth = lw; strokePath(n.path, 1, 0, 0);
    }
    ctx.setLineDash([]);

    /* 별에서 바깥으로, 선을 타고 천천히 흐르는 빛 */
    if (!RM) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (i = 0; i < nodes.length; i++) {
        n = nodes[i]; if (!n.path || n.draw < 1 || n.progress <= 0 || !seen(n)) continue;
        var u = (t / 7.5 - n.depth * 0.21 + hash(n.seed) * 0.12) % 1; if (u < 0) u += 1;
        if (u > 0.72) continue; u /= 0.72;
        a = pointOn(n.path, u);
        var al = Math.sin(Math.PI * u) * (0.25 + 0.6 * n.progress);
        ctx.fillStyle = 'rgba(255,226,176,' + (al * 0.1).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(a[0], a[1], 3 / Math.pow(k, 0.5), 0, 6.2832); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,208,' + (al * 0.9).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(a[0], a[1], 1.15 / Math.pow(k, 0.5), 0, 6.2832); ctx.fill();
      }
      ctx.restore();
    }

    /* 행성 */
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; if (n.id === 'author' || n.appear <= 0 || !seen(n)) continue;
      var r = n.r * n.appear, ang = Math.atan2(star.y - n.y, star.x - n.x), br = Math.min(1, P.brightOf(n.progress) + n.flash * 0.6);
      P.halo(ctx, n.rel, n.x, n.y, r * (2.5 + 1.3 * n.progress), Math.min(1, 0.05 + 0.5 * n.progress * n.progress + n.flash * 0.7));
      if (n.review) P.ring(ctx, n.x, n.y, r, false, br);
      P.paint(ctx, n.rel, n.variant, n.x, n.y, r, ang, br);
      if (n.review) P.ring(ctx, n.x, n.y, r, true, br);
      if (n.id === selectedId || n.id === hoverId) {
        ctx.strokeStyle = 'rgba(' + CREAM + ',' + (n.id === selectedId ? 0.85 : 0.4) + ')'; ctx.lineWidth = 1 / k;
        ctx.beginPath(); ctx.arc(n.x, n.y, r + 4.5 / k + (n.review ? r * 0.95 : 0), 0, 6.2832); ctx.stroke();
      }
      if (n.id === meId) drawEgg(n);
    }
    for (i = 0; i < gs.length; i++) {
      n = gs[i];
      if (!n.plain) { ctx.globalAlpha = n === ghost ? 0.5 : 0.34; P.paint(ctx, n.rel, n.variant, n.x, n.y, 13, Math.atan2(star.y - n.y, star.x - n.x), 0.5); ctx.globalAlpha = 1; }
      ctx.setLineDash([2.5 / k, 4 / k]); ctx.strokeStyle = 'rgba(' + CREAM + ',' + (n.id === selectedId ? 0.95 : 0.6) + ')'; ctx.lineWidth = 1.1 / k;
      ctx.beginPath(); ctx.arc(n.x, n.y, 16.5, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
    }
    drawStar(star, t);
    ctx.restore();

    /* 이름 */
    var zoomA = clamp((k - 0.62) / 0.3, 0, 1);
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; if (n.appear < 0.95 || !seen(n)) continue;
      var strong = n.id === meId || n.id === selectedId || n.id === hoverId || n.id === 'author';
      a = strong ? 1 : zoomA * (0.62 + 0.38 * n.progress);
      var below = n.id === 'author' ? STAR_R : n.id === meId ? n.r * EGG * 1.12 : n.r + (n.review ? n.r * 0.5 : 0);
      label(n.name, sx(n.x), sy(n.y) + below * k + 7, n.id === meId || n.id === 'author' ? 14 : 12.5, a, strong ? 600 : 400);
    }
    for (i = 0; i < gs.length; i++) {
      n = gs[i];
      label(n.name ? n.name : '건넬 사람', sx(n.x), sy(n.y) + 17 * k + 7, 12.5, 0.85, 400);
      if (n !== ghost) label('아직 열지 않음', sx(n.x), sy(n.y) + 17 * k + 24, 11, 0.6, 400);
    }
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    var i, a, u;
    for (i = anims.length - 1; i >= 0; i--) {
      a = anims[i]; if (a.t0 == null) a.t0 = now;
      u = (now - a.t0) / a.dur;
      if (a.dead) { anims.splice(i, 1); a.res(); }
      else if (u >= 1) { a.fn(1); anims.splice(i, 1); a.res(); }
      else a.fn(a.ease(u));
    }
    draw(now / 1000);
    if (U.onFrame) U.onFrame();
  }
  function resize() {
    DPR = Math.min(2.5, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  }

  /* ── 손과 마우스 ──────────────────────────────────── */
  function hit(px, py) {
    var best = null, bd = 1e9, list = nodes.concat(pending), i, n, d, r;
    for (i = 0; i < list.length; i++) {
      n = list[i]; if (n.appear != null && n.appear < 0.9) continue;
      r = n.id === 'author' ? STAR_R : (n.r || 15);
      d = Math.hypot(sx(n.x) - px, sy(n.y) - py) - Math.max(r * cam.k, 15) - 7;
      if (d < 0 && d < bd) { bd = d; best = n; }
    }
    return best;
  }
  function bind() {
    var ptrs = new Map(), drag = null, pinch = null, moved = 0;
    function pinchInfo() { var a = Array.from(ptrs.values()); return { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 }; }
    cv.addEventListener('pointerdown', function (e) {
      if (locked) return;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); stopCam();
      if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; moved = 0; }
      else if (ptrs.size === 2) { pinch = pinchInfo(); drag = null; moved = 99; }
    });
    cv.addEventListener('pointermove', function (e) {
      if (locked) return;
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        var q = pinchInfo(); zoomAt(q.mx, q.my, q.d / pinch.d);
        cam.x -= (q.mx - pinch.mx) / cam.k; cam.y -= (q.my - pinch.my) / cam.k; pinch = q;
      } else if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved = Math.max(moved, Math.hypot(dx, dy));
        if (moved > 4) { cam.x = drag.cx - dx / cam.k; cam.y = drag.cy - dy / cam.k; cv.classList.add('is-dragging'); }
      } else if (e.pointerType === 'mouse') {
        var h = hit(e.clientX, e.clientY); hoverId = h ? h.id : null; cv.classList.toggle('is-over', !!h);
      }
    });
    function up(e) {
      var wasDrag = drag && ptrs.size === 1;
      ptrs.delete(e.pointerId); cv.classList.remove('is-dragging');
      if (ptrs.size < 2) pinch = null;
      if (wasDrag && moved < 6 && !locked) { var h = hit(e.clientX, e.clientY); U.select(h ? h.id : null, true); }
      if (ptrs.size === 0) drag = null;
      else if (ptrs.size === 1) { var p = Array.from(ptrs.values())[0]; drag = { x: p.x, y: p.y, cx: cam.x, cy: cam.y }; moved = 99; }
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', function () { hoverId = null; cv.classList.remove('is-over'); });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault(); if (locked) return; stopCam();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)));
    }, { passive: false });
    cv.addEventListener('keydown', function (e) {
      if (locked) return;
      var step = 70 / cam.k, used = true;
      if (e.key === 'ArrowLeft') cam.x -= step; else if (e.key === 'ArrowRight') cam.x += step;
      else if (e.key === 'ArrowUp') cam.y -= step; else if (e.key === 'ArrowDown') cam.y += step;
      else if (e.key === '+' || e.key === '=') U.zoomBy(1.3); else if (e.key === '-' || e.key === '_') U.zoomBy(1 / 1.3);
      else if (e.key === 'Home' || e.key === '0') U.home(); else used = false;
      if (used) { e.preventDefault(); stopCam(); }
    });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) running = false; else if (!running) { running = true; requestAnimationFrame(frame); }
    });
  }

  /* ── 바깥에서 쓰는 것들 ───────────────────────────── */
  /* people: 지은이를 뺀 이어진 사람들. 건넨 사람이 먼저 오도록 정렬되어 있어야 한다 */
  U.init = function (canvas, people) {
    cv = canvas; ctx = cv.getContext('2d'); resize(); makeStars();
    makeNode({ id: 'author', name: Al.AUTHOR.mapName });
    (people || []).forEach(function (p) { if (byId[p.parent]) makeNode(p); });
    nodes.forEach(sizeOf);
    layout(); bind();
    Al.REL_ORDER.forEach(function (t) { for (var v = 0; v < P.VARIANTS; v++) P.get(t, v); });
    running = true; requestAnimationFrame(frame);
    if (document.fonts && document.fonts.load) document.fonts.load('14px "MaruBuri"');
  };
  U.node = function (id) { return byId[id] || pending.filter(function (p) { return p.id === id; })[0] || null; };
  U.me = function () { return byId[meId] || null; };
  U.nodes = function () { return nodes; };
  U.isPending = function (id) { return pending.some(function (p) { return p.id === id; }); };
  U.setLocked = function (v) { locked = v; if (v) { hoverId = null; cv.classList.remove('is-over'); } };
  U.screenOf = function (id) { var n = U.node(id); return n ? { x: sx(n.x), y: sy(n.y), r: (n.id === 'author' ? STAR_R : n.id === meId ? n.r * EGG : (n.r || 16) * (n.review ? 1.9 : 1)) * cam.k } : null; };
  U.select = function (id, fromUser) { selectedId = id; if (U.onSelect) U.onSelect(id ? U.node(id) : null, !!fromUser); };
  U.zoomBy = function (f) {
    camTo(cam.x, cam.y, clamp(cam.k * f, K_MIN, K_MAX), 320, easeOut);
  };
  /* 내 자리로: 언제든 내 행성이 가운데 */
  U.home = function (dur, focus) { var me = byId[meId] || byId[focus] || byId.author; return camTo(me.x, me.y, homeK(), dur == null ? 900 : dur); };
  U.centerOn = function (id, o) { o = o || {}; var n = U.node(id); if (!n) return Promise.resolve(); return camTo(n.x, n.y, o.k || cam.k, o.dur == null ? 700 : o.dur, null, o.ox, o.oy); };
  U.setOffset = function (ox, oy, dur) { var me = byId[meId]; return camTo(me ? me.x : cam.x, me ? me.y : cam.y, cam.k, dur == null ? 600 : dur, null, ox, oy); };
  U.setProgress = function (id, v) { var n = byId[id]; if (n) n.progress = clamp(v, 0, 1); };
  U.setReview = function (id, review) { var n = byId[id]; if (!n) return; n.review = review; nodes.forEach(function (c) { if (c.id === id || c.parent === id) buildEdge(c); }); n.flash = 1; tween(1400, function (t) { n.flash = 1 - t; }); };

  /* 누군가 이어진다. 건넨 사람에게서 선이 그어지고, 그 끝에서 행성이 켜진다 */
  U.connect = function (spec, o) {
    o = o || {};
    var parent = byId[spec.parent], spot = o.at || findSpot(parent, 0);
    var n = makeNode(spec); n.x = spot.x; n.y = spot.y;
    if (spec.isMe) meId = n.id;
    if (parent.parent) buildEdge(parent);
    parent.children.forEach(buildEdge);
    pending.forEach(function (q) { q.path = null; });
    if (o.instant) { n.egg = spec.isMe ? 1 : 0; return Promise.resolve(n); }
    n.appear = 0; n.draw = 0; n.egg = 0;
    var mx = (parent.x + n.x) / 2, my = (parent.y + n.y) / 2, wasLocked = locked;
    locked = true;
    return camTo(mx, my, clamp((Math.min(W, H) * 0.42) / Math.hypot(parent.x - n.x, parent.y - n.y), 1, 1.9), 1000)
      .then(function () { return tween(1700, function (t) { n.draw = t; }, easeInOut); })
      .then(function () {
        n.draw = 1; n.flash = 1;
        tween(1600, function (t) { n.flash = 1 - t; });
        return tween(800, function (t) { n.appear = t; });
      })
      .then(function () {
        if (!spec.isMe) return null;
        tween(1500, function (t) { n.egg = t; }, easeInOut);
        return camTo(n.x, n.y, homeK(), 1300);
      })
      .then(function () { locked = wasLocked; return n; });
  };

  /* 초대장을 쓰는 동안 내 곁에 비치는 자리 */
  U.setGhost = function (g) {
    var me = byId[meId]; if (!me) return;
    if (!g) { ghost = null; return; }
    if (!ghost) { ghost = { id: '_ghost', seed: 777, variant: 0, path: null }; var s = findSpot(me, 0); ghost.x = s.x; ghost.y = s.y; }
    ghost.name = g.name; ghost.rel = g.rel || 'friend'; ghost.plain = !g.rel;
  };
  /* 이미 우주에 있는 행성을 '나'로 삼는다(다시 들어온 사람) */
  U.setMe = function (id) {
    var n = byId[id]; if (!n) return;
    meId = id; n.egg = 1;
    nodes.forEach(function (c) { if (c.id === id || c.parent === id) buildEdge(c); });
  };
  U.addPending = function (g) {
    var me = byId[meId], spot = ghost ? { x: ghost.x, y: ghost.y } : findSpot(me, 0);
    var p = { id: g.id || 'inv' + (pending.length + 1) + '_' + Date.now().toString(36), name: g.name, rel: g.rel, parent: meId, x: spot.x, y: spot.y, r: 16, seed: 500 + pending.length * 13, variant: 0, path: null, isPending: true };
    ghost = null; pending.push(p); return p;
  };
  U.removePending = function (id) { pending = pending.filter(function (p) { return p.id !== id; }); if (selectedId === id) U.select(null); };
  U.acceptPending = function (id) {
    var p = pending.filter(function (q) { return q.id === id; })[0]; if (!p) return Promise.resolve();
    pending = pending.filter(function (q) { return q.id !== id; }); if (selectedId === id) U.select(null);
    return U.connect({ id: 'r_' + p.id, name: p.name, parent: meId, rel: p.rel, progress: 0 }, { at: { x: p.x, y: p.y } })
      .then(function (n) { var me = byId[meId]; nodes.forEach(function (c) { if (c.id === me.id || c.parent === me.id) buildEdge(c); }); return n; });
  };
})();
