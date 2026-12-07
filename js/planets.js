/* 알을 그리는 새 · 행성 그리기
   관계 다섯 가지를 다섯 종의 행성 표면으로 굽는다. 빛깔만이 아니라 무늬로도 구분되게 한다. */
(function () {
  'use strict';
  var Al = window.Al;
  var P = (Al.planets = {});

  var S = 208;            // 구워 두는 그림의 한 변(px)
  P.VARIANTS = 3;         // 같은 관계라도 행성마다 조금씩 다르게

  /* 그림이 구워지기 전 잠깐 쓰는 단색 */
  P.FLAT = { family: '#a8532f', friend: '#2b5d94', teacher: '#c99a55', student: '#9bd6cc', colleague: '#8f8c84' };
  /* 행성 둘레의 빛무리 색 */
  var HALO = { family: [236, 140, 98], friend: [126, 178, 250], teacher: [255, 214, 142], student: [166, 240, 226], colleague: [224, 220, 206] };
  var ATM = {
    family: [[238, 176, 146], 0.2], friend: [[150, 196, 255], 0.5], teacher: [[255, 232, 184], 0.18],
    student: [[214, 252, 244], 0.42], colleague: [[0, 0, 0], 0]
  };

  /* ── 잡음 ─────────────────────────────────────────── */
  function makeNoise(seed) {
    var rnd = Al.rng(seed), perm = new Uint8Array(512), i, j, t, src = [];
    for (i = 0; i < 256; i++) src[i] = i;
    for (i = 255; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); t = src[i]; src[i] = src[j]; src[j] = t; }
    for (i = 0; i < 512; i++) perm[i] = src[i & 255];
    function fade(v) { return v * v * v * (v * (v * 6 - 15) + 10); }
    function grad(h, x, y, z) {
      h &= 15;
      var u = h < 8 ? x : y, v = h < 4 ? y : (h === 12 || h === 14 ? x : z);
      return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
    }
    return function (x, y, z) {
      var X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      x -= X; y -= Y; z -= Z; X &= 255; Y &= 255; Z &= 255;
      var u = fade(x), v = fade(y), w = fade(z);
      var A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
      var B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
      var l1 = grad(perm[AA], x, y, z), l2 = grad(perm[BA], x - 1, y, z);
      var l3 = grad(perm[AB], x, y - 1, z), l4 = grad(perm[BB], x - 1, y - 1, z);
      var l5 = grad(perm[AA + 1], x, y, z - 1), l6 = grad(perm[BA + 1], x - 1, y, z - 1);
      var l7 = grad(perm[AB + 1], x, y - 1, z - 1), l8 = grad(perm[BB + 1], x - 1, y - 1, z - 1);
      var a = l1 + u * (l2 - l1), b = l3 + u * (l4 - l3), c = l5 + u * (l6 - l5), d = l7 + u * (l8 - l7);
      var e = a + v * (b - a), f = c + v * (d - c);
      return e + w * (f - e);
    };
  }
  /* 겹겹이 쌓은 잡음. 0~1 근처 값을 낸다 */
  function fbmOf(noise) {
    return function (x, y, z, oct) {
      var a = 0.5, f = 1, s = 0, n = 0, i;
      for (i = 0; i < oct; i++) { s += a * noise(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2.03; }
      var v = 0.5 + 0.78 * (s / n);
      return v < 0 ? 0 : v > 1 ? 1 : v;
    };
  }
  function sm(a, b, x) { var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function set(o, c) { o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; }
  function to(o, c, t) { o[0] += (c[0] - o[0]) * t; o[1] += (c[1] - o[1]) * t; o[2] += (c[2] - o[2]) * t; }
  function mul(o, k) { o[0] *= k; o[1] *= k; o[2] *= k; }

  /* ── 다섯 종의 표면 ───────────────────────────────── */
  var SHADERS = {
    /* 가족: 붉은 바위. 어두운 현무암 얼룩과 흰 극관 */
    family: function (noise, rnd) {
      var f = fbmOf(noise), o1 = rnd() * 40, o2 = rnd() * 40;
      var RUST = [170, 82, 46], SAND = [216, 148, 94], DARK = [82, 46, 37], ICE = [242, 234, 224];
      return function (x, y, z, o) {
        var a = f(x * 2.1 + o1, y * 2.1, z * 2.1, 5);
        set(o, RUST); to(o, SAND, sm(0.36, 0.7, a));
        var d = f(x * 1.3 + o2, y * 1.3 + o2, z * 1.3, 4);
        to(o, DARK, sm(0.54, 0.68, d) * 0.82);
        var g = f(x * 9, y * 9, z * 9 + o1, 3);
        mul(o, 0.86 + g * 0.28);
        to(o, ICE, sm(0.8, 0.87, Math.abs(y) + (g - 0.5) * 0.1));
      };
    },
    /* 친구: 바다와 뭍과 구름 */
    friend: function (noise, rnd) {
      var f = fbmOf(noise), o1 = rnd() * 40, o2 = rnd() * 40, o3 = rnd() * 40;
      var DEEP = [9, 32, 78], SHOAL = [26, 88, 154], GREEN = [60, 104, 52], DESERT = [182, 154, 98];
      var ROCK = [112, 98, 82], TUNDRA = [152, 152, 134], ICE = [236, 242, 246], CLOUD = [250, 250, 248];
      return function (x, y, z, o) {
        var h = f(x * 1.7 + o1, y * 1.7, z * 1.7, 6), lat = Math.abs(y);
        var moist = f(x * 3 + o2, y * 3 + 5, z * 3 + 2, 3);
        set(o, DEEP); to(o, SHOAL, sm(0.3, 0.535, h));
        var land = sm(0.535, 0.565, h);
        if (land > 0) {
          var lc = [GREEN[0], GREEN[1], GREEN[2]];
          to(lc, DESERT, sm(0.45, 0.66, moist) * (1 - sm(0.45, 0.8, lat)));
          to(lc, ROCK, sm(0.68, 0.82, h));
          to(lc, TUNDRA, sm(0.6, 0.8, lat));
          to(o, lc, land);
        }
        to(o, ICE, sm(0.8, 0.86, lat + (moist - 0.5) * 0.14));
        var wx = f(x * 1.4 + o3, y * 1.4, z * 1.4, 3) - 0.5;
        var c = f(x * 2.5 + wx * 1.6 + o3, y * 3.6 + wx, z * 2.5 + 9, 5);
        to(o, CLOUD, sm(0.56, 0.74, c) * 0.9);
      };
    },
    /* 스승: 금빛 줄무늬의 가스 행성. 폭풍 하나 */
    teacher: function (noise, rnd) {
      var f = fbmOf(noise), o1 = rnd() * 40, i, vals = [];
      for (i = 0; i < 64; i++) vals.push(rnd());
      function band(b) {
        b = b * 1.0 + 32; var k = Math.floor(b), t = b - k; t = t * t * (3 - 2 * t);
        var a = vals[k & 63], c = vals[(k + 1) & 63];
        return a + (c - a) * t;
      }
      var RAMP = [[122, 80, 46], [186, 134, 74], [232, 208, 158], [206, 164, 104], [243, 228, 194]];
      var sa = rnd() * 6.283, sy = (rnd() < 0.5 ? -1 : 1) * (0.22 + rnd() * 0.2), sr = Math.sqrt(1 - sy * sy);
      var sx = Math.cos(sa) * sr, sz = Math.sin(sa) * sr, STORM = [178, 88, 60];
      return function (x, y, z, o) {
        var turb = f(x * 2.2 + o1, y * 2.2, z * 2.2, 4) - 0.5;
        var b = y * 4.4 + turb * 0.6;
        var v = band(b) * 0.72 + band(b * 3.1 + 9) * 0.28;
        var p = v * (RAMP.length - 1), k = Math.min(RAMP.length - 2, Math.floor(p));
        set(o, RAMP[k]); to(o, RAMP[k + 1], p - k);
        var streak = f(x * 3, y * 26, z * 3 + o1, 3) - 0.5;
        mul(o, 1 + streak * 0.2);
        var dx = (x - sx) / 0.24, dy = (y - sy) / 0.11, dz = (z - sz) / 0.24, d = dx * dx + dy * dy + dz * dz;
        if (d < 1.4) to(o, STORM, (1 - sm(0.55, 1.2, d)) * 0.8);
      };
    },
    /* 제자: 옅은 청록의 얼음 행성. 거의 매끈하고 옅은 띠만 */
    student: function (noise, rnd) {
      var f = fbmOf(noise), o1 = rnd() * 40, ph = rnd() * 6.283;
      var A = [132, 208, 198], B = [176, 232, 222], POLE = [212, 244, 236], WISP = [236, 252, 246];
      return function (x, y, z, o) {
        var w = f(x * 1.5 + o1, y * 1.5, z * 1.5, 3) - 0.5;
        var b = 0.5 + 0.5 * Math.sin((y * 3 + w * 0.5) * 3.1 + ph);
        set(o, A); to(o, B, b * 0.8);
        to(o, POLE, sm(0.5, 0.95, Math.abs(y)) * 0.55);
        var s = f(x * 2 + o1, y * 15, z * 2, 3);
        to(o, WISP, sm(0.62, 0.8, s) * 0.5);
      };
    },
    /* 동료: 잿빛 바위와 분화구 */
    colleague: function (noise, rnd) {
      var f = fbmOf(noise), o1 = rnd() * 40, cr = [], i;
      for (i = 0; i < 40; i++) {
        var u = rnd() * 2 - 1, a = rnd() * 6.283, s = Math.sqrt(1 - u * u);
        cr.push([Math.cos(a) * s, u, Math.sin(a) * s, 0.045 + Math.pow(rnd(), 2.4) * 0.19, rnd() < 0.22]);
      }
      var MARE = [84, 82, 78];
      return function (x, y, z, o) {
        var g = 150 + (f(x * 3 + o1, y * 3, z * 3, 5) - 0.5) * 70;
        o[0] = g; o[1] = g * 0.985; o[2] = g * 0.945;
        to(o, MARE, sm(0.55, 0.67, f(x * 1.2 + o1, y * 1.2 + 3, z * 1.2, 4)) * 0.85);
        var k = 1, j, c, dx, dy, dz, d2, r, t;
        for (j = 0; j < cr.length; j++) {
          c = cr[j]; r = c[3]; dx = x - c[0]; dy = y - c[1]; dz = z - c[2]; d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < r * r * 1.4) {
            t = Math.sqrt(d2) / r;
            if (t < 0.84) k *= (c[4] ? 1.1 : 0.8) + 0.08 * t;
            else k *= 1 + 0.26 * Math.max(0, 1 - Math.abs(t - 0.97) / 0.16);
          }
        }
        mul(o, k);
      };
    }
  };

  /* ── 굽기 ─────────────────────────────────────────── */
  function bake(type, variant) {
    var seed = (Al.REL_ORDER.indexOf(type) + 1) * 1009 + variant * 7919 + 17;
    var cv = document.createElement('canvas'); cv.width = cv.height = S;
    var ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
    var rnd = Al.rng(seed), noise = makeNoise(seed);
    var tilt = (rnd() - 0.5) * 0.8, spin = rnd() * 6.283;
    var ct = Math.cos(tilt), st = Math.sin(tilt), cs = Math.cos(spin), ss = Math.sin(spin);
    var shade = SHADERS[type](noise, rnd), atm = ATM[type], o = [0, 0, 0];
    var R = S / 2 - 1, px, py, u, v, d2, dist, a, z, x1, y1, x2, z2, limb, fr, i;
    for (py = 0; py < S; py++) {
      for (px = 0; px < S; px++) {
        u = (px + 0.5 - S / 2) / R; v = (py + 0.5 - S / 2) / R; d2 = u * u + v * v;
        dist = Math.sqrt(d2); a = (1 - dist) * R + 0.5;
        if (a <= 0) continue;
        if (a > 1) a = 1;
        z = Math.sqrt(Math.max(0, 1 - d2));
        x1 = u * ct - v * st; y1 = u * st + v * ct;
        x2 = x1 * cs + z * ss; z2 = -x1 * ss + z * cs;
        shade(x2, y1, z2, o);
        limb = 0.6 + 0.4 * Math.pow(z, 0.6);   /* 가장자리로 갈수록 어두워져 공처럼 둥글게 */
        mul(o, limb);
        if (atm[1] > 0) { fr = Math.pow(1 - z, 2.4) * atm[1]; to(o, atm[0], fr); }
        i = (py * S + px) * 4;
        d[i] = o[0] < 0 ? 0 : o[0] > 255 ? 255 : o[0];
        d[i + 1] = o[1] < 0 ? 0 : o[1] > 255 ? 255 : o[1];
        d[i + 2] = o[2] < 0 ? 0 : o[2] > 255 ? 255 : o[2];
        d[i + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  /* 빛. 별이 +x 쪽에 있고, lz만큼 보는 사람 쪽으로(음수면 행성 뒤쪽으로) 기울어 있다.
     별이 행성 뒤에 있으면 초승달처럼 가장자리만 빛나고, 앞에 있으면 거의 보름달이 된다.
     shade: 밤 쪽을 덮는 그늘. glow: 빛 쪽 가장자리의 대기 빛과 반짝임(더해서 그린다) */
  var LZ = [-0.75, -0.5, -0.25, 0, 0.2, 0.4, 0.6, 0.8, 0.94], LIGHTS = LZ.map(function (lz) {
    var M = 128, sh = document.createElement('canvas'), gl = document.createElement('canvas'); sh.width = sh.height = gl.width = gl.height = M;
    var si = sh.getContext('2d').createImageData(M, M), gi = gl.getContext('2d').createImageData(M, M), sd = si.data, gd = gi.data;
    var R = M / 2 - 1, lx = Math.sqrt(1 - lz * lz), hx = lx, hz = lz + 1, hl = Math.hypot(hx, hz), px, py, u, v, d2, a, z, lam, lit, rim, spec, i;
    hx /= hl; hz /= hl;
    for (py = 0; py < M; py++) for (px = 0; px < M; px++) {
      u = (px + 0.5 - M / 2) / R; v = (py + 0.5 - M / 2) / R; d2 = u * u + v * v;
      a = (1 - Math.sqrt(d2)) * R + 0.5; if (a <= 0) continue; if (a > 1) a = 1;
      z = Math.sqrt(Math.max(0, 1 - d2));
      lam = u * lx + z * lz;
      lit = clamp01(lam * 1.08 + 0.06); lit = 0.07 + 0.93 * Math.pow(lit, 0.8);
      i = (py * M + px) * 4;
      sd[i] = 10; sd[i + 1] = 9; sd[i + 2] = 8; sd[i + 3] = (1 - lit) * a * 255;
      rim = Math.pow(1 - z, 2.4) * sm(-0.05, 0.55, lam) * 0.6;
      spec = Math.pow(Math.max(0, u * hx + z * hz), 26) * 0.26;
      gd[i] = 255; gd[i + 1] = 238; gd[i + 2] = 212; gd[i + 3] = clamp01(rim + spec) * a * 255;
    }
    sh.getContext('2d').putImageData(si, 0, 0); gl.getContext('2d').putImageData(gi, 0, 0);
    return { shade: sh, glow: gl };
  });
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lightOf(lz) {
    var best = 0, bd = 9, i;
    for (i = 0; i < LZ.length; i++) if (Math.abs(LZ[i] - lz) < bd) { bd = Math.abs(LZ[i] - lz); best = i; }
    return LIGHTS[best];
  }

  var haloSprites = {};
  Al.REL_ORDER.forEach(function (type) {
    var n = 96, cv = document.createElement('canvas'); cv.width = cv.height = n;
    var ctx = cv.getContext('2d'), c = HALO[type], g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    var rgb = c[0] + ',' + c[1] + ',' + c[2];
    g.addColorStop(0, 'rgba(' + rgb + ',0.9)'); g.addColorStop(0.3, 'rgba(' + rgb + ',0.42)');
    g.addColorStop(0.62, 'rgba(' + rgb + ',0.1)'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, n, n);
    haloSprites[type] = cv;
  });

  /* 굽는 일은 화면을 붙들지 않도록 하나씩 틈틈이 한다 */
  var store = {}, queue = [], listeners = [], pumping = false;
  function pump() {
    var job = queue.shift();
    if (!job) { pumping = false; return; }
    store[job] = bake(job.split(':')[0], +job.split(':')[1]);
    listeners.forEach(function (fn) { fn(job); });
    setTimeout(pump, 0);
  }
  P.get = function (type, variant) {
    var key = type + ':' + (variant % P.VARIANTS), sp = store[key];
    if (sp) return sp;
    if (sp === undefined) {
      store[key] = null; queue.push(key);
      if (!pumping) { pumping = true; setTimeout(pump, 0); }
    }
    return null;
  };
  P.onBake = function (fn) { listeners.push(fn); };

  /* 읽은 분량 → 밝기 */
  P.brightOf = function (progress) { return 0.3 + 0.7 * Math.pow(Math.max(0, Math.min(1, progress)), 0.8); };

  /* 행성 하나. ang은 화면에서 빛이 오는 방향, lz는 빛이 보는 사람 쪽으로 기운 정도(-1~1) */
  P.paint = function (ctx, type, variant, x, y, r, ang, bright, lz) {
    var sp = P.get(type, variant), L = lightOf(lz == null ? 0.45 : lz), ga = ctx.globalAlpha;
    ctx.save(); ctx.translate(x, y);
    if (sp) ctx.drawImage(sp, -r, -r, 2 * r, 2 * r);
    else { ctx.fillStyle = P.FLAT[type]; ctx.beginPath(); ctx.arc(0, 0, r * 0.985, 0, 6.2832); ctx.fill(); }
    ctx.rotate(ang); ctx.drawImage(L.shade, -r, -r, 2 * r, 2 * r);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = ga * (0.35 + 0.65 * bright);
    ctx.drawImage(L.glow, -r, -r, 2 * r, 2 * r);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = ga; ctx.rotate(-ang);
    var dim = (1 - bright) * 0.74;
    if (dim > 0.01) { ctx.fillStyle = 'rgba(12,11,9,' + dim.toFixed(3) + ')'; ctx.beginPath(); ctx.arc(0, 0, r * 0.99, 0, 6.2832); ctx.fill(); }
    ctx.restore();
  };

  P.halo = function (ctx, type, x, y, r, alpha) {
    if (alpha <= 0.004) return;
    var prev = ctx.globalAlpha, op = ctx.globalCompositeOperation;
    ctx.globalAlpha = prev * alpha; ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(haloSprites[type], x - r, y - r, 2 * r, 2 * r);
    ctx.globalAlpha = prev; ctx.globalCompositeOperation = op;
  };

  /* 감상을 남긴 행성의 고리. front가 참이면 행성 앞을 지나는 아래쪽 절반 */
  var RING_BANDS = [[1.42, 0.07, 0.5], [1.58, 0.11, 0.85], [1.76, 0.05, 0.6], [1.9, 0.07, 0.4]];
  P.ring = function (ctx, x, y, r, front, alpha) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.34);
    var i, b;
    for (i = 0; i < RING_BANDS.length; i++) {
      b = RING_BANDS[i];
      ctx.beginPath();
      ctx.ellipse(0, 0, r * b[0], r * b[0] * 0.3, 0, front ? 0 : Math.PI, front ? Math.PI : 6.2832);
      ctx.lineWidth = r * b[1];
      ctx.strokeStyle = 'rgba(232,214,172,' + (b[2] * alpha).toFixed(3) + ')';
      ctx.stroke();
    }
    ctx.restore();
  };

  /* ── 가운데의 알 ──────────────────────────────────── */
  /* 아래가 둥글고 넓으며 위가 조금 좁은 달걀꼴. 반지름 1인 높이에 대한 점들 */
  var EGG_W = 0.77, EGG_K = 0.14, EGG_N = 64, eggOut = [], eggRho = new Float32Array(72);
  function eggAt(t) { return [Math.cos(t) * EGG_W * (1 + EGG_K * Math.sin(t)), Math.sin(t)]; }
  (function () {
    var i, p, b;
    for (i = 0; i < EGG_N; i++) { p = eggAt((i / EGG_N) * 6.2832); eggOut.push(p[0], p[1]); }
    for (i = 0; i < 1440; i++) {
      p = eggAt((i / 1440) * 6.2832); b = Math.floor(((Math.atan2(p[1], p[0]) + Math.PI) / 6.2832) * 72) % 72;
      eggRho[b] = Math.max(eggRho[b], Math.hypot(p[0], p[1]));
    }
  })();
  /* 가운데에서 ang 방향으로 알의 가장자리까지 거리(높이의 절반이 1) */
  P.eggReach = function (ang) { return eggRho[Math.floor(((ang + Math.PI) / 6.2832) * 72) % 72] || 0.9; };
  function eggPath(ctx, x, y, R) {
    ctx.beginPath(); ctx.moveTo(x + eggOut[0] * R, y + eggOut[1] * R);
    for (var i = 1; i < EGG_N; i++) ctx.lineTo(x + eggOut[i * 2] * R, y + eggOut[i * 2 + 1] * R);
    ctx.closePath();
  }
  /* 스스로 빛나는 알 하나. R은 높이의 절반. 왼쪽 위에서 보는 듯한 둥근 빛, 아래쪽은 조금 더 짙게 */
  P.egg = function (ctx, x, y, R) {
    var g = ctx.createRadialGradient(x - R * 0.24, y - R * 0.36, 0, x + R * 0.04, y + R * 0.08, R * 1.18);
    g.addColorStop(0, '#fff8ea'); g.addColorStop(0.32, '#f9e6bf'); g.addColorStop(0.66, '#efc483'); g.addColorStop(0.9, '#dd9f58'); g.addColorStop(1, '#c9853f');
    eggPath(ctx, x, y, R); ctx.fillStyle = g; ctx.fill();
    /* 껍데기의 매끈한 윤 */
    g = ctx.createRadialGradient(x - R * 0.26, y - R * 0.46, 0, x - R * 0.26, y - R * 0.46, R * 0.34);
    g.addColorStop(0, 'rgba(255,255,250,0.75)'); g.addColorStop(1, 'rgba(255,255,250,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x - R * 0.26, y - R * 0.46, R * 0.26, R * 0.34, -0.45, 0, 6.2832); ctx.fill();
    /* 아래쪽 가장자리에 도는 따뜻한 빛 */
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    g = ctx.createLinearGradient(x, y + R * 0.2, x + R * 0.3, y + R);
    g.addColorStop(0, 'rgba(255,170,90,0)'); g.addColorStop(1, 'rgba(255,170,90,0.28)');
    eggPath(ctx, x, y, R); ctx.lineWidth = Math.max(1, R * 0.08); ctx.strokeStyle = g; ctx.stroke();
    ctx.restore();
  };

  /* 범례나 쪽지에 넣는 작은 알 그림. 지도의 알과 같은 빛으로 그린다 */
  P.starThumb = function (cv, size) {
    var dpr = Math.min(3, window.devicePixelRatio || 1), c = size / 2, r = size * 0.26, g;
    cv.width = cv.height = Math.round(size * dpr);
    var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size, size);
    g = ctx.createRadialGradient(c, c, r * 0.5, c, c, c);
    g.addColorStop(0, 'rgba(255,214,150,0.55)'); g.addColorStop(0.45, 'rgba(255,186,110,0.18)'); g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, c, 0, 6.2832); ctx.fill();
    P.egg(ctx, c, c, r);
  };

  /* 범례나 쪽지에 넣는 작은 행성 그림 */
  var thumbs = [];
  function drawThumb(t) {
    var cv = t.cv, o = t.o, css = o.size || cv.clientWidth || 32, dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = cv.height = Math.round(css * dpr);
    var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, css, css);
    var r = o.ring ? css * 0.25 : css * 0.46, c = css / 2;
    var bright = o.bright == null ? 1 : o.bright;
    if (o.ring) P.ring(ctx, c, c, r, false, bright);
    P.paint(ctx, t.type, o.variant || 0, c, c, r, o.ang == null ? -2.3 : o.ang, bright);
    if (o.ring) P.ring(ctx, c, c, r, true, bright);
  }
  P.thumb = function (cv, type, o) {
    var t = { cv: cv, type: type, o: o || {} }, i;
    for (i = 0; i < thumbs.length; i++) if (thumbs[i].cv === cv) { thumbs[i] = t; drawThumb(t); return; }
    thumbs.push(t); drawThumb(t);
  };
  P.onBake(function (key) {
    thumbs = thumbs.filter(function (t) { return t.cv.isConnected; });
    thumbs.forEach(function (t) { if (key === t.type + ':' + ((t.o.variant || 0) % P.VARIANTS)) drawThumb(t); });
  });
})();
