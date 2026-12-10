/* 알을 그리는 새 · 우주 지도
   지은이는 가운데의 별('알'), 읽는 사람은 행성, 책이 건네진 길은 손으로 그은 선.
   행성마다 깊이(z)가 있어 입체로 돌려 볼 수 있고, 평면으로 눌러 볼 수도 있다. */
(function () {
  'use strict';
  var Al = window.Al, P = Al.planets;
  var U = (Al.universe = {});

  var INK = '#14130f', CREAM = '243,236,214';
  var RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var cv, ctx, W = 0, H = 0, DPR = 1;
  /* x, y, z: 카메라가 바라보는 점(대개 내 행성). k: 그 점에서의 배율. ox, oy: 쪽지가 화면 한쪽을 가릴 때 비켜 잡는 양.
     yaw, pitch: 그 점을 중심으로 돌아본 각도. zf: 깊이를 얼마나 펼칠지(0이면 평면) */
  var cam = { x: 0, y: 0, z: 0, k: 1, ox: 0, oy: 0, yaw: 0, pitch: 0, zf: 0 };
  var nodes = [], byId = {}, pending = [], ghost = null;
  var meId = null, selectedId = null, hoverId = null, locked = false;
  var anims = [], camAnim = null, viewAnim = null, stars = [], running = false, paused = false, raf = 0;
  var K_MIN = 0.32, K_MAX = 6, STAR_R = 30, EGG = 2.15;
  var FOCAL = 1400, NEAR = 40, PITCH0 = -0.5, PITCH_MAX = 1.42;
  var solid = true;           // 입체로 보는 중인가
  try { solid = localStorage.getItem('al-view') !== 'flat'; } catch (e) { /* 저장소가 막혀 있으면 입체 */ }
  var spin = null, idleAt = 0, lastNow = 0, held = 0;
  var zoom = null;   /* 확대·축소 단추: { g: 목표 배율의 로그, v: 속도 } */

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

  /* ── 투영: 세계의 한 점을 화면으로 ─────────────────── */
  var cY = 1, sY = 0, cP = 1, sP = 0, DIST = FOCAL;
  var PX = 0, PY = 0, PS = 1, PD = FOCAL, QX = 0, QY = 0;   /* QX, QY: 원근을 입히기 전 눈 기준 자리 */
  var EGG_H = STAR_R * 1.15;   /* 가운데 알의 높이의 절반 */
  function setupView() { cY = Math.cos(cam.yaw); sY = Math.sin(cam.yaw); cP = Math.cos(cam.pitch); sP = Math.sin(cam.pitch); DIST = FOCAL / cam.k; }
  /* PX, PY: 화면 자리. PS: 그 깊이에서 세계 한 칸이 몇 화소인지. PD: 눈에서의 거리. 눈 뒤로 넘어가면 거짓 */
  /* yaw는 원반(지도 바닥)을 제 축으로 돌리는 각, pitch는 원반을 앞으로 눕히는 각 */
  function proj(x, y, z) {
    var dx = x - cam.x, dy = y - cam.y, dz = (z - cam.z) * cam.zf;
    var X = dx * cY - dy * sY, Y1 = dx * sY + dy * cY;
    var Y = Y1 * cP - dz * sP, d = DIST + Y1 * sP + dz * cP;
    PD = d; QX = X; QY = Y; if (d < NEAR) d = NEAR;
    PS = FOCAL / d; PX = W / 2 + cam.ox + X * PS; PY = H / 2 + cam.oy + Y * PS;
    return PD >= NEAR;
  }
  function projNode(n) { n.vis = proj(n.x, n.y, n.z || 0); n.px = PX; n.py = PY; n.ps = PS; n.pd = PD; n.qx = QX; n.qy = QY; return n.vis; }
  /* 멀리 있는 것일수록 옅게. 평면에서는 모두 같은 거리라 그대로 */
  function fog(d) { return clamp(1 - (d - DIST) / (DIST * 1.5), 0.3, 1); }
  /* 화면에서 (a, b)만큼 옮기려면 세계에서 얼마나 옮겨야 하는지 */
  function shiftCam(a, b) {
    var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    cam.x += a * cy + b * cp * sy; cam.y += -a * sy + b * cp * cy;
    if (cam.zf > 0.05) cam.z += -b * sp / cam.zf;
  }
  /* 두 점을 잇는 선이 화면에서 옆으로 눕도록 원반을 돌리는 각. 지금 각도에서 가장 가까운 쪽 */
  function faceYaw(a, b) {
    var th = Math.atan2(b.y - a.y, b.x - a.x), best = cam.yaw, bd = 1e9, i, c;
    for (i = 0; i < 2; i++) {
      c = (i ? Math.PI : 0) - th; c += 6.2832 * Math.round((cam.yaw - c) / 6.2832);
      if (Math.abs(c - cam.yaw) < bd) { bd = Math.abs(c - cam.yaw); best = c; }
    }
    return best;
  }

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

  /* ── 깨진 알: 책을 끝까지 읽으면 내 알에 금이 가고 위쪽 껍데기가 들린다 ── */
  var shellLo = [], shellHi = [], crackPts = [];
  (function () {
    var CY = -0.12, v = (CY + 0.06) / 1.15, th1 = Math.asin(v), th2 = Math.PI - th1, M = 56, T = 6, i, th, f, k;
    function pt(th) { var wob = 1 + n1(41, th * 1.3) * 0.022; return [Math.cos(th) * (1 + 0.13 * Math.sin(th)) * wob, (Math.sin(th) * 1.15 - 0.06) * wob]; }
    var Rp = pt(th1), Lp = pt(th2);
    for (i = 0; i <= T * 2; i++) {   /* 오른쪽에서 왼쪽으로 지그재그 금 */
      f = i / (T * 2); k = i === 0 || i === T * 2 ? 0 : (i % 2 ? -0.1 : 0.055) * (0.8 + 0.4 * hash(i * 3.1));
      crackPts.push(Rp[0] + (Lp[0] - Rp[0]) * f, Rp[1] + (Lp[1] - Rp[1]) * f + k);
    }
    for (i = 0; i <= M; i++) { th = th1 + (th2 - th1) * i / M; shellLo.push.apply(shellLo, pt(th)); }        /* 아래 껍데기: 오른쪽 → 바닥 → 왼쪽 */
    for (i = crackPts.length - 2; i >= 0; i -= 2) shellLo.push(crackPts[i], crackPts[i + 1]);                    /* 금을 따라 다시 오른쪽으로 */
    for (i = 0; i <= M; i++) { th = th2 + (th1 + 6.2832 - th2) * i / M; shellHi.push.apply(shellHi, pt(th)); }  /* 위 껍데기: 왼쪽 → 꼭대기 → 오른쪽 */
    for (i = 0; i < crackPts.length; i += 2) shellHi.push(crackPts[i], crackPts[i + 1]);
  })();

  /* 선이 행성에 닿기 전에 멈추는 거리(화면 화소). 표지의 알처럼 선은 끝까지 닫히지 않는다 */
  function standoff(n, ang) {
    var s = n.ps;
    if (n.id === 'author') return P.eggReach(ang) * EGG_H * s + 10;
    if (n.id === meId) return eggRho[Math.floor(((ang + Math.PI) / 6.2832) * 72) % 72] * n.r * EGG * s + 5;
    if (n.isPending || n === ghost) return 20 * s;
    return (n.r + (n.review ? n.r * 0.95 : 0)) * s + 5;
  }

  /* 손으로 그은 듯 살짝 흔들리는 선. 두 행성의 한가운데를 잇고, 화면에서 행성 둘레만큼 잘라 그린다 */
  function handPath(a, b, seed) {
    var dx = b.x - a.x, dy = b.y - a.y, dz = (b.z || 0) - (a.z || 0), len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, lxy = Math.hypot(dx, dy) || 1;
    var N = Math.max(6, Math.ceil(len / 4)), nx = -dy / lxy, ny = dx / lxy, bow = (hash(seed) - 0.5) * len * 0.1, pts = new Float32Array((N + 1) * 3), i, t, env, off;
    for (i = 0; i <= N; i++) {
      t = i / N; env = Math.sin(Math.PI * t);
      off = bow * env + n1(seed * 3.3, t * len / 34) * 2.1 * Math.min(1, env * 3);
      pts[i * 3] = a.x + dx * t + nx * off; pts[i * 3 + 1] = a.y + dy * t + ny * off; pts[i * 3 + 2] = (a.z || 0) + dz * t;
    }
    return pts;
  }
  function buildEdge(n) { var p = byId[n.parent]; if (p) n.path = handPath(p, n, n.seed); }

  var SB = new Float32Array(8192), TB = new Float32Array(8192);
  /* 선을 화면에 옮기고 양 끝을 행성 둘레에서 자른다. 남은 점의 수를 돌려준다(TB에 담긴다) */
  function screenPath(path, A, B) {
    var m = Math.min(path.length / 3, SB.length / 2), i, j, c = 0, d0, d1, r0, r1, f, ang;
    for (i = 0; i < m; i++) { proj(path[i * 3], path[i * 3 + 1], path[i * 3 + 2]); SB[i * 2] = PX; SB[i * 2 + 1] = PY; }
    function out(o, k) { ang = Math.atan2(SB[k * 2 + 1] - o.py, SB[k * 2] - o.px); return Math.hypot(SB[k * 2] - o.px, SB[k * 2 + 1] - o.py) - standoff(o, ang); }
    for (i = 0; i < m && out(A, i) < 0; i++);
    for (j = m - 1; j >= 0 && out(B, j) < 0; j--);
    if (i > j) return 0;
    if (i > 0) {
      d0 = out(A, i - 1); d1 = out(A, i); f = d0 / (d0 - d1);
      TB[c++] = SB[i * 2 - 2] + (SB[i * 2] - SB[i * 2 - 2]) * f; TB[c++] = SB[i * 2 - 1] + (SB[i * 2 + 1] - SB[i * 2 - 1]) * f;
    }
    for (r0 = i; r0 <= j; r0++) { TB[c++] = SB[r0 * 2]; TB[c++] = SB[r0 * 2 + 1]; }
    if (j < m - 1) {
      d0 = out(B, j + 1); d1 = out(B, j); f = d0 / (d0 - d1);
      r1 = j + 1; TB[c++] = SB[r1 * 2] + (SB[j * 2] - SB[r1 * 2]) * f; TB[c++] = SB[r1 * 2 + 1] + (SB[j * 2 + 1] - SB[r1 * 2 + 1]) * f;
    }
    return c / 2;
  }
  function strokePath(pts, n, frac, dx, dy) {
    var last = (n - 1) * clamp(frac, 0, 1), k = Math.floor(last), f = last - k, i;
    ctx.beginPath(); ctx.moveTo(pts[0] + dx, pts[1] + dy);
    for (i = 1; i <= k; i++) ctx.lineTo(pts[i * 2] + dx, pts[i * 2 + 1] + dy);
    if (k < n - 1 && f > 0) ctx.lineTo(pts[k * 2] + (pts[k * 2 + 2] - pts[k * 2]) * f + dx, pts[k * 2 + 1] + (pts[k * 2 + 3] - pts[k * 2 + 1]) * f + dy);
    ctx.stroke();
  }
  function pointOn(pts, n, frac) {
    var last = (n - 1) * clamp(frac, 0, 1), k = Math.min(n - 2, Math.floor(last)), f = last - k;
    return [pts[k * 2] + (pts[k * 2 + 2] - pts[k * 2]) * f, pts[k * 2 + 1] + (pts[k * 2 + 3] - pts[k * 2 + 1]) * f];
  }
  /* 연필 선: 굵은 한 줄 위에 살짝 비껴 옅은 한 줄을 겹친다 */
  /* 양끝(행성 곁)은 옅게 시작해 옅게 끝난다. 다 그어진 선에만 */
  function fadeInk(pts, n, alpha, fade) {
    if (!fade || n < 3) return 'rgba(' + CREAM + ',' + alpha.toFixed(3) + ')';
    var x0 = pts[0], y0 = pts[1], x1 = pts[n * 2 - 2], y1 = pts[n * 2 - 1];
    if (Math.hypot(x1 - x0, y1 - y0) < 30) return 'rgba(' + CREAM + ',' + alpha.toFixed(3) + ')';
    var g = ctx.createLinearGradient(x0, y0, x1, y1), c = 'rgba(' + CREAM + ',', a = alpha.toFixed(3), e = (alpha * 0.25).toFixed(3);
    g.addColorStop(0, c + e + ')'); g.addColorStop(0.14, c + a + ')'); g.addColorStop(0.86, c + a + ')'); g.addColorStop(1, c + e + ')');
    return g;
  }
  function pencil(pts, n, frac, alpha, width) {
    var fade = frac >= 1;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = fadeInk(pts, n, alpha, fade); ctx.lineWidth = width; strokePath(pts, n, frac, 0, 0);
    ctx.strokeStyle = fadeInk(pts, n, alpha * 0.45, fade); ctx.lineWidth = width * 0.6; strokePath(pts, n, frac, 0.5, 0.4);
  }

  /* ── 배치 ─────────────────────────────────────────── */
  function restLen(n) { return n.depth === 1 ? 152 : 114; }
  /* 건넨 사람보다 조금 앞이나 뒤에 놓는다. 위에서 내려다보면 평면 지도와 같은 자리 */
  function zOff(seed, depth) { return (hash(seed * 1.37 + 5) - 0.5) * 2 * (depth <= 1 ? 160 : 115); }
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
    root.z = 0;
    (function deep(n) { n.children.forEach(function (c) { c.z = n.z + zOff(c.seed, c.depth); deep(c); }); })(root);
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
    best.z = (parent.z || 0) + (hash(parent.seed + others.length * 7.1) - 0.5) * 2 * 30;
    return best;
  }

  function makeNode(spec) {
    var p = byId[spec.parent], n = {
      id: spec.id, name: spec.name, parent: spec.parent || null, rel: spec.rel || null,
      progress: spec.progress || 0, review: spec.review || null, mark: spec.mark || null, children: [],
      x: 0, y: 0, z: 0, depth: p ? p.depth + 1 : 0, appear: 1, draw: 1, egg: 0, flash: 0, path: null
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
  function stopCam() { if (camAnim) { camAnim.dead = true; camAnim = null; } zoom = null; }
  function camTo(x, y, z, k, dur, ease, ox, oy) {
    stopCam();
    var x0 = cam.x, y0 = cam.y, z0 = cam.z, k0 = cam.k, ox0 = cam.ox, oy0 = cam.oy;
    if (ox == null) ox = cam.ox; if (oy == null) oy = cam.oy;
    if (!dur || RM) { cam.x = x; cam.y = y; cam.z = z; cam.k = k; cam.ox = ox; cam.oy = oy; return Promise.resolve(); }
    var pr = tween(dur, function (t) {
      cam.x = x0 + (x - x0) * t; cam.y = y0 + (y - y0) * t; cam.z = z0 + (z - z0) * t;
      cam.k = Math.exp(Math.log(k0) + (Math.log(k) - Math.log(k0)) * t);
      cam.ox = ox0 + (ox - ox0) * t; cam.oy = oy0 + (oy - oy0) * t;
    }, ease || easeInOut), mine = anims[anims.length - 1];
    camAnim = mine;
    return pr.then(function () { if (camAnim === mine) camAnim = null; });
  }
  /* 돌아보는 각도와 깊이를 바꾼다 */
  function viewTo(yaw, pitch, zf, dur) {
    if (viewAnim) { viewAnim.dead = true; viewAnim = null; }
    spin = null;
    var y0 = cam.yaw, p0 = cam.pitch, z0 = cam.zf;
    if (!dur || RM) { cam.yaw = yaw; cam.pitch = pitch; cam.zf = zf; return Promise.resolve(); }
    var pr = tween(dur, function (t) { cam.yaw = y0 + (yaw - y0) * t; cam.pitch = p0 + (pitch - p0) * t; cam.zf = z0 + (zf - z0) * t; }, easeInOut), mine = anims[anims.length - 1];
    viewAnim = mine;
    return pr.then(function () { if (viewAnim === mine) viewAnim = null; });
  }
  function zoomAt(px, py, factor) {
    var k = clamp(cam.k * factor, K_MIN, K_MAX), a = px - W / 2 - cam.ox, b = py - H / 2 - cam.oy;
    shiftCam(a / cam.k - a / k, b / cam.k - b / k); cam.k = k;
  }
  function dist3(a, b) { var dz = ((a.z || 0) - (b.z || 0)) * cam.zf; return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) + dz * dz); }
  /* c를 가운데 두고 우주 전체가 한눈에 들어오는 배율 */
  function fitK(c) {
    var far = 160; nodes.concat(pending).forEach(function (n) { far = Math.max(far, dist3(n, c) + 50); });
    return clamp((Math.min(W, H) * 0.46) / far, K_MIN, 1.15);
  }
  /* 내 행성과 나를 건넨 사람이 한 화면에 들어오는 배율 */
  function homeK() {
    var me = byId[meId]; if (!me) return 1.15;
    if (me.id === 'author') return fitK(me);   /* 지은이는 우주 전체가 한눈에 들어오게 */
    var p = byId[me.parent], d = p ? dist3(me, p) : 130;
    return clamp((Math.min(W, H) * 0.36) / d, 0.9, 1.75);
  }

  /* ── 그리기 ───────────────────────────────────────── */
  function makeStars() {
    var rnd = Al.rng(99), i, layer;
    stars = [];
    for (i = 0; i < 300; i++) {
      layer = i < 170 ? 0 : i < 260 ? 1 : 2;
      var c = rnd(), col = c < 0.1 ? '226,208,255' : c < 0.42 ? '255,244,220' : c < 0.74 ? '246,247,251' : c < 0.9 ? '207,224,255' : '245,216,158';
      stars.push({ x: rnd(), y: rnd(), s: layer === 0 ? 0.7 + rnd() * 0.5 : layer === 1 ? 1 + rnd() * 0.7 : 1.5 + rnd() * 0.9, a: 0.16 + rnd() * (layer === 2 ? 0.5 : 0.34), par: [0.03, 0.07, 0.14][layer], tw: rnd() < 0.16 ? 0.25 + rnd() * 0.7 : 0, ph: rnd() * 6.28, col: col });
    }
    if (!nebula) nebula = makeNebula();
  }
  /* 은하 훨씬 뒤에 깔린 보라 성운. 한 번만 구워 두고, 지도를 옮기거나 돌리거나 당겨도 화면에서 제자리에 있다 */
  var nebula = null;
  function makeNebula() {
    var N = 288, c = document.createElement('canvas'); c.width = c.height = N;
    var g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data, rnd = Al.rng(41), G = 64, grid = new Float32Array(G * G), i, j;
    for (i = 0; i < G * G; i++) grid[i] = rnd();
    function vn(x, y) {
      var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      var a = grid[((yi & 63) * G) + (xi & 63)], b = grid[((yi & 63) * G) + ((xi + 1) & 63)], c2 = grid[(((yi + 1) & 63) * G) + (xi & 63)], e = grid[(((yi + 1) & 63) * G) + ((xi + 1) & 63)];
      return a + (b - a) * u + (c2 - a) * v + (a - b - c2 + e) * u * v;
    }
    function fbm(x, y) { var t = 0, amp = 0.5, f = 1; for (var o = 0; o < 5; o++) { t += amp * vn(x * f, y * f); f *= 2.03; amp *= 0.5; } return t / 0.97; }
    function sm(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      var x = i / N * 4.2, y = j / N * 4.2;
      var wx = fbm(x + 3.1, y + 7.7), wy = fbm(x + 11.3, y + 1.9);          // 구름이 휘어 흐르도록 비튼다
      var dn = fbm(x + 1.6 * wx, y + 1.6 * wy);
      var band = Math.exp(-Math.pow((j / N - 0.5) - (i / N - 0.5) * 0.55, 2) / 0.07);   // 비스듬한 띠 하나
      var lane = sm(0.56, 0.72, fbm(x * 2.2 + 5, y * 2.2 + 9));               // 어두운 먼지 줄기
      var t = sm(0.34, 0.78, dn) * (0.35 + 0.65 * band) * (1 - 0.55 * lane);
      var k = (j * N + i) * 4, w = t * t;
      d[k] = 64 + 130 * w; d[k + 1] = 38 + 92 * w; d[k + 2] = 104 + 130 * w;
      d[k + 3] = 255 * 1.1 * (0.02 + 0.15 * t);   // 처음보다 10% 진하게
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  function drawNebula() {
    if (!nebula) return;
    var D = Math.max(W, H) * 1.7;
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(nebula, (W - D) / 2, (H - D) / 2, D, D);
    ctx.restore();
  }
  function drawSky(t, st) {
    ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
    drawNebula();
    /* 알이 비추는 넓은 빛. 2026-12-08 반지름을 30% 줄이고 10% 옅게 */
    var px = st.px, py = st.py, rad = Math.max(270, 390 * st.ps), g = ctx.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(255,196,128,0.077)'); g.addColorStop(0.45, 'rgba(255,170,110,0.022)'); g.addColorStop(1, 'rgba(255,170,110,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    /* 먼 별들은 걸음에도, 고개를 돌리는 데에도 조금씩 따라 움직인다 */
    var T = 1000, i, s, bx, by, x, y, a, rx = cam.yaw * 2600, ry = cam.pitch * 2600;
    for (i = 0; i < stars.length; i++) {
      s = stars[i];
      bx = ((s.x * T - (cam.x * 6 + rx) * s.par) % T + T) % T; by = ((s.y * T - (cam.y * 6 - ry) * s.par) % T + T) % T;
      a = s.a * (s.tw && !RM ? 0.68 + 0.32 * (0.62 * Math.sin(t * s.tw + s.ph) + 0.38 * Math.sin(t * s.tw * 2.37 + s.ph * 1.7)) : 1);
      ctx.fillStyle = 'rgba(' + s.col + ',' + a.toFixed(3) + ')';
      for (x = bx - T; x < W; x += T) for (y = by - T; y < H; y += T) {
        if (x < -3 || y < -3) continue;
        if (s.s < 1.5) ctx.fillRect(x, y, s.s, s.s);
        else { ctx.beginPath(); ctx.arc(x, y, s.s * 0.5, 0, 6.2832); ctx.fill(); }
      }
    }
    drawMeteors(t);
  }

  /* 별똥별: 몇 초에 한 번, 먼 하늘을 비스듬히 그으며 떨어진다 */
  var meteors = [], nextMeteor = 0;
  function drawMeteors(t) {
    if (RM) return;
    if (!nextMeteor || t - nextMeteor > 30) nextMeteor = t + 2.5 + Math.random() * 4;   /* 처음이거나 오래 숨어 있다 돌아왔을 때 */
    if (t >= nextMeteor) {
      var dir = Math.random() < 0.5 ? -1 : 1, a = 0.38 + Math.random() * 0.42, v = 540 + Math.random() * 420;
      meteors.push({ t0: t, x: W * (dir > 0 ? 0.05 + Math.random() * 0.6 : 0.35 + Math.random() * 0.6), y: H * Math.random() * 0.42,
        vx: dir * Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.65 + Math.random() * 0.45, len: 90 + Math.random() * 90, a: 0.55 + Math.random() * 0.35 });
      nextMeteor = t + 4 + Math.random() * 9;
    }
    for (var i = meteors.length - 1; i >= 0; i--) {
      var m = meteors[i], e = t - m.t0, u = e / m.life;
      if (u >= 1 || u < 0) { meteors.splice(i, 1); continue; }
      var hx = m.x + m.vx * e, hy = m.y + m.vy * e, sp = Math.hypot(m.vx, m.vy), tl = m.len * Math.min(1, u * 2.5);
      var tx = hx - m.vx / sp * tl, ty = hy - m.vy / sp * tl, al = m.a * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 0.7);
      var g = ctx.createLinearGradient(hx, hy, tx, ty);
      g.addColorStop(0, 'rgba(255,246,226,' + al.toFixed(3) + ')'); g.addColorStop(0.25, 'rgba(255,226,180,' + (al * 0.45).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,214,170,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = 'rgba(255,248,232,' + (al * 0.9).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(hx, hy, 1.3, 0, 6.2832); ctx.fill();
    }
  }
  function drawStar(n, t) {
    var fl = (RM ? 1 : 1 + 0.032 * Math.sin(t * 0.9) + 0.012 * Math.sin(t * 0.37 + 1)) * (1 + starFlash * 0.45), g, x = n.px, y = n.py, s = n.ps, R = STAR_R * s;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    /* 둘레의 빛: 2026-12-08 비추는 넓이를 줄이고(반지름 190→135, 2.5R→2.15R) 10% 옅게 */
    g = ctx.createRadialGradient(x, y, 0, x, y, 135 * fl * s);
    g.addColorStop(0, 'rgba(255,186,110,' + (0.19 + starFlash * 0.3).toFixed(3) + ')'); g.addColorStop(0.3, 'rgba(255,160,90,0.054)'); g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 135 * fl * s, 0, 6.2832); ctx.fill();
    g = ctx.createRadialGradient(x, y, R * 0.5, x, y, R * 2.15 * fl);
    g.addColorStop(0, 'rgba(255,220,160,0.54)'); g.addColorStop(0.42, 'rgba(255,186,110,0.17)'); g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R * 2.15 * fl, 0, 6.2832); ctx.fill();
    ctx.restore();
    P.egg(ctx, x, y, EGG_H * s);
  }
  function shellStroke(pts, upto, cx, cy, R, rot, lift, alpha, w, close) {
    var c = Math.cos(rot), sn = Math.sin(rot), i, x, y;
    function trace(dx, dy) {
      ctx.beginPath();
      for (i = 0; i <= upto; i++) {
        x = pts[i * 2] * R; y = pts[i * 2 + 1] * R;
        ctx[i ? 'lineTo' : 'moveTo'](cx + x * c - y * sn + lift[0] + dx, cy + x * sn + y * c + lift[1] + dy);
      }
      if (close) ctx.closePath();
    }
    if (close) { trace(0, 0); ctx.fillStyle = 'rgba(223,230,242,' + (0.055 * alpha).toFixed(3) + ')'; ctx.fill(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    trace(0, 0); ctx.strokeStyle = 'rgba(' + CREAM + ',' + (0.9 * alpha).toFixed(3) + ')'; ctx.lineWidth = 1.5 * w; ctx.stroke();
    trace(0.5, 0.4); ctx.strokeStyle = 'rgba(' + CREAM + ',' + (0.35 * alpha).toFixed(3) + ')'; ctx.lineWidth = 0.9 * w; ctx.stroke();
  }
  function drawShell(n) {
    var R = n.r * EGG * n.ps, w = Math.pow(n.ps, 0.5), h = n.hatched ? 1 : n.hatch, c = clamp(h / 0.5, 0, 1), l = clamp((h - 0.5) / 0.5, 0, 1);
    var shake = c > 0 && c < 1 && !RM ? Math.sin(performance.now() * 0.06) * 1.3 * Math.sin(Math.PI * c) : 0, cx = n.px + shake, cy = n.py;
    if (l <= 0) {   /* 아직 붙어 있는 알 위로 금이 번진다 */
      shellStroke(eggPts, eggPts.length / 2 - 1, cx, cy, R, 0, [0, 0], 1, w, false);
      shellStroke(crackPts, Math.max(1, Math.round((crackPts.length / 2 - 1) * c)), cx, cy, R, 0, [0, 0], 1, w * 0.9, false);
      return;
    }
    shellStroke(shellLo, shellLo.length / 2 - 1, cx, cy, R, 0, [0, 0], 1, w, true);
    if (l < 1) {   /* 위 껍데기가 들려 기울며 사라진다 */
      var e = easeOut(l);
      shellStroke(shellHi, shellHi.length / 2 - 1, cx, cy, R, 0.55 * e, [R * 0.32 * e, -R * 0.95 * e], 1 - l, w, true);
    }
  }
  function drawEgg(n) {
    if (n.hatched || n.hatch > 0) { drawShell(n); return; }
    var R = n.r * EGG * n.ps, cx = n.px, cy = n.py, cnt = eggPts.length / 2, upto = Math.floor((cnt - 1) * n.egg), i, w = Math.pow(n.ps, 0.5);
    if (upto < 1) return;
    function trace(dx, dy) {
      ctx.beginPath(); ctx.moveTo(cx + eggPts[0] * R + dx, cy + eggPts[1] * R + dy);
      for (i = 1; i <= upto; i++) ctx.lineTo(cx + eggPts[i * 2] * R + dx, cy + eggPts[i * 2 + 1] * R + dy);
    }
    if (n.egg >= 1) { trace(0, 0); ctx.closePath(); ctx.fillStyle = 'rgba(223,230,242,0.055)'; ctx.fill(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    trace(0, 0); ctx.strokeStyle = 'rgba(' + CREAM + ',0.9)'; ctx.lineWidth = 1.5 * w; ctx.stroke();
    trace(0.5, 0.4); ctx.strokeStyle = 'rgba(' + CREAM + ',0.35)'; ctx.lineWidth = 0.9 * w; ctx.stroke();
  }
  function fontOf(size, weight) { return (weight || 400) + ' ' + size + 'px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'; }
  function label(text, x, y, size, alpha, weight) {
    if (alpha <= 0.02) return;
    ctx.font = fontOf(size, weight);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(20,19,15,' + (0.82 * alpha).toFixed(3) + ')'; ctx.strokeText(text, x, y);
    ctx.fillStyle = 'rgba(' + CREAM + ',' + alpha.toFixed(3) + ')'; ctx.fillText(text, x, y);
  }
  function onScreen(n, m) { return n.vis && n.px > -m && n.px < W + m && n.py > -m && n.py < H + m; }

  /* 이름표 자리 정하기: 이름끼리 겹치면 덜 중요한 쪽이 비켜 준다(사라지지 않고 흐려진다).
     나·고른 행성·가리킨 행성·알이 먼저, 나머지는 가까운 것부터. 행성은 언제나 그린다 */
  var LW = {}, labs = [], taken = [], labT = 0;
  function textW(text, size, weight) {
    var k = weight + '|' + size + '|' + text, w = LW[k];
    if (w == null) { ctx.font = fontOf(size, weight); w = LW[k] = ctx.measureText(text).width; }
    return w;
  }
  var discs = [];   /* 화면에 그려지는 행성과 알: [x, y, 가로 반지름, 세로 반지름, 깊이]. 고리는 옆으로 넓다 */
  function clash(x0, y0, x1, y1, d) {
    var j, cx, cy;
    for (j = 0; j < taken.length; j += 4) if (x0 < taken[j + 2] && x1 > taken[j] && y0 < taken[j + 3] && y1 > taken[j + 1]) return true;
    /* 더 가까운 행성이 이름 위로 그려지면 가려진 이름은 비켜 준다 */
    for (j = 0; j < discs.length; j += 5) {
      if (discs[j + 4] >= d - 1) continue;
      cx = (Math.max(x0, Math.min(discs[j], x1)) - discs[j]) / discs[j + 2];
      cy = (Math.max(y0, Math.min(discs[j + 1], y1)) - discs[j + 1]) / discs[j + 3];
      if (cx * cx + cy * cy < 1) return true;
    }
    return false;
  }
  function planLabels(star, gs, me) {
    var now = performance.now(), dt = labT ? Math.min(64, now - labT) : 999, i, n, L, s, w, strong, below, x0, y0, x1, y1, ok, PAD = 4;
    labT = now; labs.length = 0; taken.length = 0; discs.length = 0;
    if (star.vis) discs.push(star.px, star.py, EGG_H * star.ps * 0.8, EGG_H * star.ps * 0.95, star.pd);
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; if (n.id === 'author' || !(n.appear > 0.5 && onScreen(n, 60))) continue;
      s = n.r * n.ps * (n.id === meId ? EGG * 0.8 : 1);
      discs.push(n.px, n.py, s * (n.review ? 1.85 : 1), s, n.pd);
    }
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; if (n.id === 'author') continue;
      if (!n.name || !(n.appear >= 0.95 && onScreen(n, 120))) { n.lv = 0; n.lb = 0; continue; }   /* 이름이 오지 않은 행성(둘러보는 사람의 화면)은 이름표가 없다 */
      s = n.ps; strong = n.id === meId || n.id === selectedId || n.id === hoverId;
      n.lb = strong ? 1 : clamp((s - 0.62) / 0.3, 0, 1) * (0.62 + 0.38 * n.progress) * fog(n.pd);
      below = n.id === meId ? n.r * EGG * 1.12 : n.r + (n.review ? n.r * 0.5 : 0);
      n.lsz = n.id === meId ? 14 : 12.5; n.lwt = strong ? 650 : 500; n.ly = n.py + below * s + 7;
      w = textW(n.name, n.lsz, n.lwt);
      if (branch) { if (branchNode(n) < 0) n.lb *= 1 - 0.66 * branch.k; }
      labs.push({ n: n, pr: n.id === meId ? 0 : n.id === selectedId ? 1 : n.id === hoverId ? 2 : branch && branchNode(n) >= 0 ? 3 : 4, d: n.pd * (n.lv > 0.5 ? 0.97 : 1), w: w, h: n.lsz * 1.3 });
    }
    for (i = 0; i < gs.length; i++) {
      n = gs[i]; if (!me || !n.vis) { n.lv = 0; continue; }
      n.lb = 1; n.ly = n.py + 17 * n.ps + 7;
      w = Math.max(textW(n.name || '건넬 사람', 12.5, 500), n === ghost ? 0 : textW('아직 열지 않음', 11, 500));
      labs.push({ n: n, pr: n === ghost ? 1.5 : n.id === selectedId ? 1 : 4, d: n.pd * (n.lv > 0.5 ? 0.97 : 1), w: w, h: n === ghost ? 16 : 33 });
    }
    labs.sort(function (a, b) { return a.pr - b.pr || a.d - b.d; });
    for (i = 0; i < labs.length; i++) {
      L = labs[i]; n = L.n;
      x0 = n.px - L.w / 2 - PAD; x1 = n.px + L.w / 2 + PAD; y0 = n.ly - PAD; y1 = n.ly + L.h + PAD;
      ok = L.pr < 3 || (n.lb > 0.05 && !clash(x0, y0, x1, y1, n.pd));
      if (ok && n.lb >= 0.12) taken.push(x0, y0, x1, y1);
      n.lv = n.lv == null || dt > 200 ? (ok ? 1 : 0) : n.lv + ((ok ? 1 : 0) - n.lv) * Math.min(1, dt / (ok ? 220 : 140));
      if (L.pr < 3) n.lv = Math.max(n.lv, ok ? 1 : 0);
    }
  }

  /* 한 장면: 먼 것부터 가까운 것 순서로 선과 행성을 겹쳐 그린다 */
  var items = [];
  function draw(t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    setupView();
    var star = byId.author, me = byId[meId], gs = ghost ? pending.concat([ghost]) : pending, i, n, p;
    for (i = 0; i < nodes.length; i++) projNode(nodes[i]);
    for (i = 0; i < gs.length; i++) projNode(gs[i]);
    drawSky(t, star);
    planLabels(star, gs, me);

    items.length = 0;
    for (i = 0; i < nodes.length; i++) {
      n = nodes[i]; p = byId[n.parent];
      if (n.path && n.draw > 0 && n.vis && p.vis && (onScreen(n, 300) || onScreen(p, 300))) items.push({ k: 1, n: n, d: (n.pd + p.pd) / 2 });
      if (n.id === 'author' ? n.vis : n.appear > 0 && onScreen(n, 120)) items.push({ k: n.id === 'author' ? 0 : 2, n: n, d: n.pd });
    }
    for (i = 0; i < gs.length; i++) {
      n = gs[i]; if (!me || !n.vis) continue;
      items.push({ k: 3, n: n, d: (n.pd + me.pd) / 2 + 0.5 });
      items.push({ k: 4, n: n, d: n.pd });
    }
    items.sort(function (a, b) { return b.d - a.d; });
    for (i = 0; i < items.length; i++) {
      n = items[i].n;
      if (items[i].k === 0) drawStar(n, t);
      else if (items[i].k === 1) drawEdge(n, t);
      else if (items[i].k === 2) drawPlanet(n, star);
      else if (items[i].k === 3) drawInviteLine(n, me);
      else drawInvite(n, star);
    }
    /* 이름은 맨 위에: 가까운 행성에 가려질 이름은 planLabels가 이미 비켜 두었다 */
    for (i = 0; i < labs.length; i++) {
      n = labs[i].n;
      if (n.isPending || n === ghost) {
        var lv = n.lv == null ? 1 : n.lv;
        label(n.name ? n.name : '건넬 사람', n.px, n.ly, 12.5, 0.85 * lv, 500);
        if (n !== ghost) label('아직 열지 않음', n.px, n.ly + 17, 11, 0.6 * lv, 500);
      } else label(n.name, n.px, n.ly, n.lsz, (n.lb || 0) * (n.lv || 0), n.lwt);
    }
    if (bird) drawBird(t);   /* 날아가는 새는 이름보다도 위 */
  }
  function drawEdge(n, t) {
    var p = byId[n.parent], cnt = screenPath(n.path, p, n); if (cnt < 2) return;
    var s = (n.ps + p.ps) / 2, f = fog(Math.max(n.pd, p.pd)), a = 0.2 + 0.42 * n.progress, q;
    if (n.id === selectedId || n.parent === selectedId || n.id === meId || n.parent === meId) a = Math.max(a, 0.62);
    var bu = branchEdge(n);
    if (bu === -1) a *= 1 - 0.68 * branch.k;
    else if (bu != null) a += (0.92 - a) * branch.k;
    pencil(TB, cnt, n.draw, a * f, 1.25 * Math.pow(s, 0.45) * (bu != null && bu >= 0 ? 1 + 0.5 * branch.k : 1));
    if (bu != null && bu > 0 && bu < 1) {   /* 건넨 사람에게서 받은 사람에게로 빛이 건너간다 */
      var bq = pointOn(TB, cnt, bu), bw = Math.pow(s, 0.5);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,214,160,' + (0.22 * branch.k).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(bq[0], bq[1], 9 * bw, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,244,222,' + (0.95 * branch.k).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(bq[0], bq[1], 2.4 * bw, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
    if (n.draw < 1) {   /* 선을 긋는 끝: 부리의 산호색 한 점 */
      q = pointOn(TB, cnt, n.draw);
      ctx.fillStyle = '#f08a73'; ctx.beginPath(); ctx.arc(q[0], q[1], 3.2 * Math.pow(s, 0.4), 0, 6.2832); ctx.fill();
    } else if (!RM && n.progress > 0) {   /* 별에서 바깥으로, 선을 타고 천천히 흐르는 빛 */
      var u = (t / 7.5 - n.depth * 0.21 + hash(n.seed) * 0.12) % 1; if (u < 0) u += 1;
      if (u > 0.72) return; u /= 0.72;
      q = pointOn(TB, cnt, u);
      var al = Math.sin(Math.PI * u) * (0.25 + 0.6 * n.progress) * f, w = Math.pow(s, 0.5);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(236,214,170,' + (al * 0.1).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(q[0], q[1], 3 * w, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(246,232,204,' + (al * 0.85).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(q[0], q[1], 1.15 * w, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
  }
  function drawPlanet(n, star) {
    var bl = branchNode(n), ga0 = ctx.globalAlpha;
    if (bl < 0) ctx.globalAlpha = ga0 * (1 - 0.66 * branch.k);
    drawPlanetBody(n, star, bl > 0 ? bl : 0);
    ctx.globalAlpha = ga0;
  }
  function drawPlanetBody(n, star, lit) {
    var s = n.ps, x = n.px, y = n.py, r = n.r * n.appear * s, f = fog(n.pd);
    /* 알이 있는 쪽에서 빛이 온다. 알이 행성 뒤에 있으면 가장자리만, 앞에 있으면 거의 온 얼굴이 밝다 */
    var lx = star.qx - n.qx, ly = star.qy - n.qy, lzd = star.pd - n.pd, ll = Math.sqrt(lx * lx + ly * ly + lzd * lzd) || 1;
    var fl = Math.min(1, n.flash + lit);
    var ang = Math.atan2(ly, lx), lz = clamp(0.28 - 0.72 * lzd / ll, -0.75, 0.94), br = Math.min(1, P.brightOf(n.progress) + fl * 0.6);
    P.halo(ctx, n.rel, x, y, r * (2.5 + 1.3 * n.progress + lit * 1.2), f * Math.min(1, 0.05 + 0.5 * n.progress * n.progress + fl * 0.7));
    if (n.review) P.ring(ctx, x, y, r, false, br);
    P.paint(ctx, n.rel, n.variant, x, y, r, ang, br, lz);
    if (n.mark === 'heart') drawHeart(x, y, r, ang, f);
    if (n.review) P.ring(ctx, x, y, r, true, br);
    if (n.id === selectedId || n.id === hoverId) {
      ctx.strokeStyle = 'rgba(' + CREAM + ',' + (n.id === selectedId ? 0.85 : 0.4) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, r + 4.5 + (n.review ? r * 0.95 : 0), 0, 6.2832); ctx.stroke();
    }
    if (n.id === meId) drawEgg(n);
  }
  /* 표시가 있는 행성: 끝까지 다가가야(거의 최대 확대) 빛 드는 쪽 표면에 아주 작은 하트가 비친다 */
  function drawHeart(x, y, r, ang, f) {
    var k = clamp((cam.k - 4.6) / 1.1, 0, 1) * clamp((r - 36) / 24, 0, 1); if (k <= 0) return;
    var h = r * 0.105, cx = x + Math.cos(ang) * r * 0.38, cy = y + Math.sin(ang) * r * 0.38 - h * 0.1;
    ctx.save(); ctx.globalAlpha *= k * f * 0.85;
    ctx.beginPath();
    ctx.moveTo(cx, cy + h * 0.62);
    ctx.bezierCurveTo(cx - h * 1.05, cy - h * 0.05, cx - h * 0.5, cy - h * 0.9, cx, cy - h * 0.32);
    ctx.bezierCurveTo(cx + h * 0.5, cy - h * 0.9, cx + h * 1.05, cy - h * 0.05, cx, cy + h * 0.62);
    ctx.shadowColor = 'rgba(255,214,214,.3)'; ctx.shadowBlur = h * 0.6;
    ctx.fillStyle = 'rgba(250,196,200,.72)'; ctx.fill();
    ctx.shadowBlur = 0; ctx.lineWidth = Math.max(0.6, h * 0.07); ctx.strokeStyle = 'rgba(255,238,236,.4)'; ctx.stroke();
    ctx.restore();
  }
  /* ── 알에서 나온 새 ────────────────────────────────
     손그림 갈매기 한 마리. 날갯짓을 하며 내 알에서 가운데 알까지 활처럼 날아간다. 부리 자리에 산호색 한 점 */
  var bird = null, starFlash = 0;
  function birdAt(u) {
    var a = bird.a, b = bird.b, c = bird.c, v = 1 - u;
    return [v * v * a.x + 2 * v * u * c.x + u * u * b.x, v * v * a.y + 2 * v * u * c.y + u * u * b.y, v * v * a.z + 2 * v * u * c.z + u * u * b.z];
  }
  function drawBird(t) {
    var u = bird.u, p, i, al = Math.min(1, u * 6) * (u > 0.86 ? (1 - u) / 0.14 : 1);
    if (al <= 0.01) return;
    /* 지나온 길: 옅은 점선 */
    ctx.setLineDash([2, 5]); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(' + CREAM + ',' + (0.32 * al).toFixed(3) + ')'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (i = 0; i <= 14; i++) { p = birdAt(Math.max(0, u - 0.22 + 0.22 * i / 14)); proj(p[0], p[1], p[2]); ctx[i ? 'lineTo' : 'moveTo'](PX, PY); }
    ctx.stroke(); ctx.setLineDash([]);
    p = birdAt(u); if (!proj(p[0], p[1], p[2])) return;
    var x = PX, y = PY, sz = Math.max(11, 21 * PS) * (0.6 + 0.4 * Math.min(1, u * 4)), fl = Math.sin(t * 11), w = Math.max(1.5, 1.9 * Math.pow(PS, 0.5));
    var tip = -fl * 0.42 * sz, ctl = -(0.42 + 0.28 * fl) * sz;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(' + CREAM + ',' + (0.95 * al).toFixed(3) + ')'; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x - sz, y + tip); ctx.quadraticCurveTo(x - sz * 0.45, y + ctl, x, y); ctx.quadraticCurveTo(x + sz * 0.45, y + ctl, x + sz, y + tip); ctx.stroke();
    ctx.strokeStyle = 'rgba(' + CREAM + ',' + (0.35 * al).toFixed(3) + ')'; ctx.lineWidth = w * 0.6;
    ctx.beginPath(); ctx.moveTo(x - sz + 0.6, y + tip + 0.5); ctx.quadraticCurveTo(x - sz * 0.45 + 0.5, y + ctl + 0.6, x + 0.5, y + 0.5); ctx.quadraticCurveTo(x + sz * 0.45 + 0.5, y + ctl + 0.6, x + sz + 0.5, y + tip + 0.5); ctx.stroke();
    ctx.fillStyle = 'rgba(240,138,115,' + al.toFixed(3) + ')'; ctx.beginPath(); ctx.arc(x, y + 1.2, Math.max(1.6, 2.2 * Math.pow(PS, 0.4)), 0, 6.2832); ctx.fill();
  }

  /* ── 한 사람에게서 뻗은 가지를 차례로 비춘다 ─────────── */
  var branch = null, BSTEP = 700;
  function branchNode(n) { if (!branch) return 0; var d = branch.dep[n.id]; if (d == null) return -1; var e = (performance.now() - branch.t0 - d * branch.step) / 900; return e < 0 || e > 1 ? 0 : Math.sin(Math.PI * e) * branch.k; }
  /* 선 n(건넨 사람 → n)이 가지 안이면 빛이 건너간 정도(0~1), 가지 밖이면 -1, 비추는 중이 아니면 null */
  function branchEdge(n) {
    if (!branch) return null; var d = branch.dep[n.id];
    if (d == null || n.id === branch.root) return -1;
    return clamp((performance.now() - branch.t0 - (d - 1) * branch.step) / branch.step, 0, 1);
  }

  /* 아직 열리지 않은 초대와, 쓰는 중인 초대 */
  function drawInviteLine(n, me) {
    if (!n.path) n.path = handPath(me, n, n.seed);
    var cnt = screenPath(n.path, me, n); if (cnt < 2) return;
    ctx.setLineDash([3, 6]); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(' + CREAM + ',' + (0.5 * fog(n.pd)).toFixed(3) + ')'; ctx.lineWidth = 1.25 * Math.pow(n.ps, 0.45);
    strokePath(TB, cnt, 1, 0, 0); ctx.setLineDash([]);
  }
  function drawInvite(n, star) {
    var s = n.ps, x = n.px, y = n.py;
    if (!n.plain) { ctx.globalAlpha = n === ghost ? 0.5 : 0.34; P.paint(ctx, n.rel, n.variant, x, y, 13 * s, Math.atan2(star.py - y, star.px - x), 0.5); ctx.globalAlpha = 1; }
    ctx.setLineDash([2.5, 4]); ctx.strokeStyle = 'rgba(' + CREAM + ',' + (n.id === selectedId ? 0.95 : 0.6) + ')'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.arc(x, y, 16.5 * s, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
  }

  /* 그리기를 켜고 끈다. 끌 때 예약해 둔 다음 장면도 거둬, 곧바로 다시 켜도 그리기가 두 겹으로 돌지 않는다 */
  function go() { if (running) return; running = true; lastNow = 0; raf = requestAnimationFrame(frame); }
  function halt() { running = false; cancelAnimationFrame(raf); }
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    var i, a, u, dt = lastNow ? Math.min(64, now - lastNow) : 16, f;
    lastNow = now;
    for (i = anims.length - 1; i >= 0; i--) {
      a = anims[i]; if (a.t0 == null) a.t0 = now;
      u = (now - a.t0) / a.dur;
      if (a.dead) { anims.splice(i, 1); a.res(); }
      else if (u >= 1) { a.fn(1); anims.splice(i, 1); a.res(); }
      else a.fn(a.ease(u));
    }
    if (spin) {   /* 손을 뗀 뒤에도 조금 더 돈다 */
      cam.yaw += spin.vy * dt; cam.pitch = clamp(cam.pitch + spin.vp * dt, -PITCH_MAX, PITCH_MAX);
      f = Math.exp(-dt / 300); spin.vy *= f; spin.vp *= f;
      if (Math.abs(spin.vy) + Math.abs(spin.vp) < 0.00002) spin = null;
    } else if (solid && !RM && !held && !camAnim && !viewAnim && !zoom && !selectedId && now - idleAt > 4000) {
      idleTurn(dt * 0.00003);   /* 가만히 두면 우주가 아주 천천히 돈다 */
    }
    if (zoom) stepZoom(dt);
    draw(now / 1000);
    if (U.onFrame) U.onFrame();
  }
  /* 가만히 둘 때 도는 중심. 내 행성을 보고 있으면 내 행성을 두고 돌아(가운데 알도 함께 떠간다),
     그 밖에는(초대장 화면, 지은이, 다른 곳을 보는 중) 화면에 보이는 가운데 알을 두고 돌아 알은 제자리에 있다 */
  function idleTurn(da) {
    var me = byId[meId], star = byId.author, onMe = me && me.id !== 'author' && Math.hypot(cam.x - me.x, cam.y - me.y) < 40;
    var anchor = !onMe && star && star.vis && star.px > 0 && star.px < W && star.py > 0 && star.py < H;
    cam.yaw += da;
    if (!anchor) return;
    var vx = star.x - cam.x, vy = star.y - cam.y, c = Math.cos(da), sn = Math.sin(da);
    cam.x = star.x - (vx * c + vy * sn); cam.y = star.y - (-vx * sn + vy * c);
  }
  /* 배율이 목표로 스프링처럼 따라간다(로그 눈금). 천천히 출발해 부드럽게 멈추고, 연달아 누르면 속도를 이어받는다 */
  function stepZoom(dt) {
    var W2 = 15, h, x = Math.log(cam.k), steps = Math.ceil(dt / 4), i;
    h = dt / 1000 / steps;
    for (i = 0; i < steps; i++) { zoom.v += (W2 * W2 * (zoom.g - x) - 2 * W2 * zoom.v) * h; x += zoom.v * h; }
    cam.k = Math.exp(x);
    if (Math.abs(zoom.g - x) < 0.0015 && Math.abs(zoom.v) < 0.01) { cam.k = Math.exp(zoom.g); zoom = null; }
  }
  function resize() {
    DPR = Math.min(2.5, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  }

  /* ── 손과 마우스 ──────────────────────────────────── */
  function hit(px, py) {
    setupView();
    var best = null, bd = 1e9, front = null, fd = 1e9, list = nodes.concat(pending), i, n, d, r;
    for (i = 0; i < list.length; i++) {
      n = list[i]; if (n.appear != null && n.appear < 0.9) continue;
      if (!proj(n.x, n.y, n.z || 0)) continue;
      r = (n.id === 'author' ? STAR_R : (n.r || 15)) * PS;
      d = Math.hypot(PX - px, PY - py);
      if (d < r && PD < fd) { fd = PD; front = n; }   /* 행성 몸에 바로 닿았으면 가장 앞의 것 */
      d = d - Math.max(r, 15) - 7;
      if (d < 0 && d < bd) { bd = d; best = n; }
    }
    return front || best;
  }
  function bind() {
    var ptrs = new Map(), drag = null, pinch = null, moved = 0, last = null;
    function pinchInfo() { var a = Array.from(ptrs.values()); return { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 }; }
    /* 입체에서는 끌면 돌아가고, 오른쪽 단추나 Shift를 누른 채 끌면 옮겨 간다. 평면에서는 끌면 옮겨 간다 */
    function startDrag(x, y, e) { drag = { x: x, y: y, cx: cam.x, cy: cam.y, cz: cam.z, yaw: cam.yaw, pitch: cam.pitch, turn: solid && !(e && (e.shiftKey || e.button === 2 || e.button === 1)) }; last = { x: x, y: y, t: performance.now(), vy: 0, vp: 0 }; }
    cv.addEventListener('pointerdown', function (e) {
      idleAt = performance.now();
      if (locked) return;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); held = ptrs.size; stopCam(); spin = null;
      if (ptrs.size === 1) { startDrag(e.clientX, e.clientY, e); moved = 0; }
      else if (ptrs.size === 2) { pinch = pinchInfo(); drag = null; moved = 99; }
    });
    cv.addEventListener('pointermove', function (e) {
      if (ptrs.size) idleAt = performance.now();
      if (locked) return;
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        var q = pinchInfo(); zoomAt(q.mx, q.my, q.d / pinch.d);
        shiftCam(-(q.mx - pinch.mx) / cam.k, -(q.my - pinch.my) / cam.k); pinch = q;
      } else if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved = Math.max(moved, Math.hypot(dx, dy));
        if (moved <= 4) return;
        cv.classList.add('is-dragging');
        if (drag.turn) {
          if (viewAnim) return;
          var now = performance.now(), ddt = Math.max(1, now - last.t), ny = drag.yaw + dx * 0.0062, np = clamp(drag.pitch + dy * 0.0062, -PITCH_MAX, PITCH_MAX);
          last.vy = last.vy * 0.6 + ((ny - cam.yaw) / ddt) * 0.4; last.vp = last.vp * 0.6 + ((np - cam.pitch) / ddt) * 0.4; last.t = now;
          cam.yaw = ny; cam.pitch = np;
        } else {
          cam.x = drag.cx; cam.y = drag.cy; cam.z = drag.cz; shiftCam(-dx / cam.k, -dy / cam.k);
        }
      } else if (e.pointerType === 'mouse') {
        var h = hit(e.clientX, e.clientY); hoverId = h ? h.id : null; cv.classList.toggle('is-over', !!h);
      }
    });
    function up(e) {
      var wasDrag = drag && ptrs.size === 1;
      ptrs.delete(e.pointerId); held = ptrs.size; cv.classList.remove('is-dragging');
      if (ptrs.size < 2) pinch = null;
      if (wasDrag && moved < 6 && !locked) { var h = hit(e.clientX, e.clientY); U.select(h ? h.id : null, true); }
      if (wasDrag && drag.turn && moved >= 6 && !RM && performance.now() - last.t < 90) spin = { vy: clamp(last.vy, -0.004, 0.004), vp: clamp(last.vp, -0.003, 0.003) };
      if (ptrs.size === 0) drag = null;
      else if (ptrs.size === 1) { var p = Array.from(ptrs.values())[0]; startDrag(p.x, p.y, null); drag.turn = false; moved = 99; }
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', function () { hoverId = null; cv.classList.remove('is-over'); });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault(); idleAt = performance.now(); if (locked) return; stopCam();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)));
    }, { passive: false });
    cv.addEventListener('keydown', function (e) {
      idleAt = performance.now();
      if (locked) return;
      var step = 70 / cam.k, used = true, k = e.key, move = !solid || e.shiftKey;
      if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
        var h = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, v = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
        spin = null;
        if (move) shiftCam(h * step, v * step);
        else if (!viewAnim) { cam.yaw += h * 0.2; cam.pitch = clamp(cam.pitch + v * 0.14, -PITCH_MAX, PITCH_MAX); }
      }
      else if (k === '+' || k === '=') U.zoomBy(1.3); else if (k === '-' || k === '_') U.zoomBy(1 / 1.3);
      else if (k === 'Home' || k === '0') U.home(); else used = false;
      if (used) { e.preventDefault(); if (k !== '+' && k !== '=' && k !== '-' && k !== '_') stopCam(); }
    });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) halt(); else if (!paused) go();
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
    if (solid) { cam.pitch = PITCH0; cam.zf = 1; }
    Al.REL_ORDER.forEach(function (t) { for (var v = 0; v < P.VARIANTS; v++) P.get(t, v); });
    go();
    loadNameFont();
  };
  /* 지도 위 이름 글자. 글꼴은 쓰인 글자만큼 나눠 받으므로, 이름이 바뀌면 그 글자들을 미리 받아 둔다 */
  function loadNameFont() {
    if (!document.fonts || !document.fonts.load) return;
    var text = nodes.concat(pending).map(function (n) { return n.name || ''; }).join('') + '건넬 사람아직 열지 않음';
    Promise.all([document.fonts.load('500 13px "Pretendard"', text), document.fonts.load('650 14px "Pretendard"', text)])
      .then(function () { LW = {}; }, function () { /* 글꼴이 늦어도 이름은 기본 글꼴로 보인다 */ });
  }
  U.node = function (id) { return byId[id] || pending.filter(function (p) { return p.id === id; })[0] || null; };
  U.me = function () { return byId[meId] || null; };
  U.nodes = function () { return nodes; };
  U.isPending = function (id) { return pending.some(function (p) { return p.id === id; }); };
  U.setLocked = function (v) { locked = v; if (v) { hoverId = null; cv.classList.remove('is-over'); } };
  U.screenOf = function (id) {
    var n = U.node(id); if (!n) return null;
    setupView(); if (!proj(n.x, n.y, n.z || 0)) return null;
    return { x: PX, y: PY, r: (n.id === 'author' ? EGG_H : n.id === meId ? n.r * EGG : (n.r || 16) * (n.review ? 1.9 : 1)) * PS };
  };
  U.select = function (id, fromUser) { selectedId = id; if (U.onSelect) U.onSelect(id ? U.node(id) : null, !!fromUser); };
  U.zoomBy = function (f) {
    var g = Math.log(clamp((zoom ? Math.exp(zoom.g) : cam.k) * f, K_MIN, K_MAX)), v = zoom ? zoom.v : 0;
    if (camAnim) { camAnim.dead = true; camAnim = null; }
    idleAt = performance.now(); spin = null;
    if (RM) { cam.k = Math.exp(g); zoom = null; return; }
    zoom = { g: g, v: v };
  };
  /* 내 자리로: 언제든 내 행성이 가운데 */
  U.home = function (dur, focus) {
    var me = byId[meId] || byId[focus] || byId.author, p = byId[me.parent];
    if (dur == null) dur = 900;
    if (solid) viewTo(p ? faceYaw(p, me) : cam.yaw, PITCH0, 1, dur);
    /* 내 행성이 없는 사람(초대 없이 둘러보는 사람)은 알을 가운데 두고 우주 전체를 본다 */
    return camTo(me.x, me.y, me.z, !byId[meId] && !focus ? fitK(me) : homeK(), dur);
  };
  /* 책을 읽는 동안에는 가려진 우주를 그리지 않는다(폰의 배터리와 발열). 책을 덮으면 다시 그린다 */
  U.pause = function () { paused = true; halt(); };
  U.resume = function () {
    paused = false;
    if (!document.hidden && cv) { idleAt = performance.now(); go(); }
  };
  U.centerOn = function (id, o) { o = o || {}; var n = U.node(id); if (!n) return Promise.resolve(); return camTo(n.x, n.y, n.z || 0, o.k || cam.k, o.dur == null ? 700 : o.dur, null, o.ox, o.oy); };
  U.setOffset = function (ox, oy, dur) { var me = byId[meId]; return camTo(me ? me.x : cam.x, me ? me.y : cam.y, me ? me.z : cam.z, cam.k, dur == null ? 600 : dur, null, ox, oy); };
  U.setProgress = function (id, v) { var n = byId[id]; if (n) n.progress = clamp(v, 0, 1); };
  U.setReview = function (id, review) { var n = byId[id]; if (!n) return; n.review = review; n.flash = 1; tween(1400, function (t) { n.flash = 1 - t; }); };

  /* 입체로 볼지, 평면으로 눌러 볼지 */
  U.isSolid = function () { return solid; };
  U.setSolid = function (on, dur) {
    solid = !!on; idleAt = performance.now();
    try { localStorage.setItem('al-view', solid ? 'solid' : 'flat'); } catch (e) { /* 저장 못 해도 지금 화면은 바뀐다 */ }
    if (dur == null) dur = 1100;
    var me = byId[meId] || byId.author, p = byId[me.parent], done;
    if (solid) done = viewTo(p ? faceYaw(p, me) : 0, PITCH0, 1, dur);
    else {
      cam.yaw -= 6.2832 * Math.round(cam.yaw / 6.2832);   /* 가장 가까운 쪽으로 돌아 정면을 본다 */
      done = viewTo(0, 0, 0, dur);
    }
    camTo(me.x, me.y, me.z, cam.k, dur);
    return done;
  };

  /* 누군가 이어진다. 건넨 사람에게서 선이 그어지고, 그 끝에서 행성이 켜진다 */
  U.connect = function (spec, o) {
    o = o || {};
    var parent = byId[spec.parent], spot = o.at || findSpot(parent, 0);
    var n = makeNode(spec); n.x = spot.x; n.y = spot.y; n.z = spot.z != null ? spot.z : parent.z + zOff(n.seed, n.depth) * 0.6;
    buildEdge(n);
    if (spec.isMe) meId = n.id;
    loadNameFont();
    pending.forEach(function (q) { q.path = null; });
    if (o.instant) { n.egg = spec.isMe ? 1 : 0; return Promise.resolve(n); }
    n.appear = 0; n.draw = 0; n.egg = 0;
    var wasLocked = locked;
    locked = true;
    if (solid) viewTo(faceYaw(parent, n), PITCH0 * 0.6, 1, 1000);   /* 선이 그어지는 동안에는 선이 옆으로 길게 보이도록 */
    return camTo((parent.x + n.x) / 2, (parent.y + n.y) / 2, (parent.z + n.z) / 2, clamp((Math.min(W, H) * 0.42) / dist3(parent, n), 1, 1.9), 1000)
      .then(function () { return tween(1700, function (t) { n.draw = t; }, easeInOut); })
      .then(function () {
        n.draw = 1; n.flash = 1;
        tween(1600, function (t) { n.flash = 1 - t; });
        return tween(800, function (t) { n.appear = t; });
      })
      .then(function () {
        if (!spec.isMe) return null;
        tween(1500, function (t) { n.egg = t; }, easeInOut);
        if (solid) viewTo(cam.yaw, PITCH0, 1, 1600);
        return camTo(n.x, n.y, n.z, homeK(), 1300);
      })
      .then(function () { locked = wasLocked; return n; });
  };

  /* 초대장을 쓰는 동안 내 곁에 비치는 자리 */
  U.setGhost = function (g) {
    var me = byId[meId]; if (!me) return;
    if (!g) { ghost = null; return; }
    if (!ghost) { ghost = { id: '_ghost', seed: 777, variant: 0, path: null }; var s = findSpot(me, 0); ghost.x = s.x; ghost.y = s.y; ghost.z = s.z; }
    ghost.name = g.name; ghost.rel = g.rel || 'friend'; ghost.plain = !g.rel; loadNameFont();
  };
  /* 이미 우주에 있는 행성을 '나'로 삼는다(다시 들어온 사람) */
  U.setMe = function (id) {
    var n = byId[id]; if (!n) return;
    meId = id; n.egg = 1;
  };
  U.addPending = function (g) {
    var me = byId[meId], spot = ghost ? { x: ghost.x, y: ghost.y, z: ghost.z } : findSpot(me, 0);
    var p = { id: g.id || 'inv' + (pending.length + 1) + '_' + Date.now().toString(36), name: g.name, rel: g.rel, parent: meId, x: spot.x, y: spot.y, z: spot.z, r: 16, seed: 500 + pending.length * 13, variant: 0, path: null, isPending: true };
    ghost = null; pending.push(p); loadNameFont(); return p;
  };
  U.removePending = function (id) { pending = pending.filter(function (p) { return p.id !== id; }); if (selectedId === id) U.select(null); };
  U.acceptPending = function (id) {
    var p = pending.filter(function (q) { return q.id === id; })[0]; if (!p) return Promise.resolve();
    pending = pending.filter(function (q) { return q.id !== id; }); if (selectedId === id) U.select(null);
    return U.connect({ id: 'r_' + p.id, name: p.name, parent: meId, rel: p.rel, progress: 0 }, { at: { x: p.x, y: p.y, z: p.z } });
  };

  /* id에게서 이어진 모든 사람(id 자신은 빼고) */
  U.descendants = function (id) {
    var out = [], n = byId[id];
    (function walk(m) { m.children.forEach(function (c) { out.push(c.id); walk(c); }); })(n || { children: [] });
    return out;
  };

  /* 책을 끝까지 읽었다: 내 알이 깨지고, 새가 나와 가운데 알로 날아간다 */
  U.setHatched = function () { var n = byId[meId]; if (n && n.id !== 'author') { n.hatched = true; n.hatch = 1; } };
  U.hatch = function () {
    var n = byId[meId], star = byId.author;
    if (!n || n.id === 'author' || n.hatched) return Promise.resolve(false);
    if (RM) { n.hatched = true; n.hatch = 1; return Promise.resolve(true); }
    var wasLocked = locked; locked = true; spin = null; n.hatch = 0;
    if (solid) viewTo(faceYaw(star, n), PITCH0 * 0.7, 1, 1100);
    return camTo(n.x, n.y, n.z, clamp(homeK() * 1.5, 1.4, 2.6), 1100)
      .then(function () { return tween(1500, function (t) { n.hatch = t * 0.5; }, easeInOut); })
      .then(function () { return tween(900, function (t) { n.hatch = 0.5 + t * 0.5; }); })
      .then(function () {
        n.hatched = true;
        var dx = star.x - n.x, dy = star.y - n.y, L = Math.hypot(dx, dy) || 1;
        bird = { u: 0, a: { x: n.x, y: n.y, z: n.z || 0 }, b: { x: star.x, y: star.y, z: star.z || 0 },
          c: { x: (n.x + star.x) / 2 - dy / L * L * 0.28, y: (n.y + star.y) / 2 + dx / L * L * 0.28, z: ((n.z || 0) + (star.z || 0)) / 2 + 90 } };
        var far = dist3(n, star) + 120;
        camTo((n.x + star.x) / 2, (n.y + star.y) / 2, ((n.z || 0) + (star.z || 0)) / 2, clamp((Math.min(W, H) * 0.44) / far, K_MIN, 1.6), 2000);
        return tween(Math.max(3000, Math.min(5200, far * 9)), function (t) { bird.u = t; }, function (t) { return t * t * (3 - 2 * t); });
      })
      .then(function () {
        bird = null; starFlash = 1;
        tween(1800, function (t) { starFlash = 1 - t; });
        return new Promise(function (res) { setTimeout(res, 900); });
      })
      .then(function () { locked = wasLocked; return U.home(1600); })
      .then(function () { return true; });
  };

  /* 가지 비추기. 이어진 사람 수를 돌려준다 */
  U.showBranch = function (id) {
    var root = byId[id]; if (!root) return Promise.resolve(0);
    var dep = {}, max = 0, cnt = 0, far = 140;
    (function walk(m, d) { dep[m.id] = d; if (d > max) max = d; m.children.forEach(function (c) { cnt++; far = Math.max(far, dist3(c, root) + 60); walk(c, d + 1); }); })(root, 0);
    if (!cnt) return Promise.resolve(0);
    var step = Math.min(BSTEP, 3600 / max), mine = { root: id, dep: dep, k: 0, step: step, t0: performance.now() + (RM ? 0 : 1000) };
    branch = mine; spin = null;
    camTo(root.x, root.y, root.z || 0, clamp((Math.min(W, H) * 0.44) / far, K_MIN, 1.4), RM ? 0 : 1000);
    tween(500, function (t) { if (branch === mine) mine.k = t; });
    return new Promise(function (res) { setTimeout(res, RM ? 2600 : 1000 + max * step + 900 + 2600); })
      .then(function () { return tween(900, function (t) { if (branch === mine) mine.k = 1 - t; }); })
      .then(function () { if (branch === mine) branch = null; return cnt; });
  };
  U.isShowingBranch = function () { return !!branch; };

  /* 내가 없는 사이 이어진 사람들: 먼저 숨겨 두고, 들어온 뒤 한 사람씩 선을 그어 보여 준다 */
  U.hideFresh = function (ids) { ids.forEach(function (id) { var n = byId[id]; if (n) { n.appear = 0; n.draw = 0; } }); };
  U.replayJoin = function (ids) {
    var list = ids.map(function (id) { return byId[id]; }).filter(Boolean).sort(function (a, b) { return a.depth - b.depth; });
    var shown = list.slice(0, 4), rest = list.slice(4), wasLocked = locked;
    rest.forEach(function (n) { n.draw = 1; tween(900, function (t) { n.appear = t; }); });
    if (!shown.length) return Promise.resolve();
    locked = true; spin = null;
    var chain = Promise.resolve();
    shown.forEach(function (n) {
      chain = chain.then(function () {
        var parent = byId[n.parent];
        if (RM) { n.draw = 1; n.appear = 1; return null; }
        if (solid) viewTo(faceYaw(parent, n), PITCH0 * 0.6, 1, 900);
        return camTo((parent.x + n.x) / 2, (parent.y + n.y) / 2, ((parent.z || 0) + (n.z || 0)) / 2, clamp((Math.min(W, H) * 0.42) / dist3(parent, n), 1, 1.9), 900)
          .then(function () { return tween(1500, function (t) { n.draw = t; }, easeInOut); })
          .then(function () { n.draw = 1; n.flash = 1; tween(1600, function (t) { n.flash = 1 - t; }); return tween(700, function (t) { n.appear = t; }); });
      });
    });
    return chain.then(function () { locked = wasLocked; if (solid) viewTo(cam.yaw, PITCH0, 1, 1200); return U.home(1300); });
  };
})();
