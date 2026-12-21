/* ==========================================================================
   v6 (index-v6.html): копия stipple-portrait-fx.js для нескольких объектов на странице
   (барельеф первого экрана + облако над каруселью). Оригинал не менялся.

   Живой портрет-пуантель с вариантами эффектов
   (index-v3.html — «Песок»; index-v3-fx.html — сравнение всех вариантов)

   Копия stipple-portrait.js с тремя дополнительными режимами. Режим берётся
   из адреса страницы ?fx=light | flow | sand, иначе из атрибута
   data-stipple-fx у блока портрета; без них — исходное поведение.

   light — «Свет»: курсор работает как лампа над барельефом. Рельеф берётся
           из плотности точек (густо = впадина/тень), сглаживается в карту
           высот, по ней считается наклон поверхности под каждой точкой.
           Освещённые склоны бледнеют, теневые — темнеют.
   flow  — «Течение»: точки плывут по вихревому полю (curl noise), как дым;
           курсор взбалтывает поток, отдельные точки уходят длинными «прядями».
   sand  — «Песок»: при скролле портрет осыпается снизу вверх, при возврате
           наверх собирается обратно (зависит от положения скролла, не от скорости).

   Общее со старым скриптом: сборка из облака при загрузке, поворот к курсору,
   волна от клика. Без WebGL остаётся SVG; при prefers-reduced-motion — статика.
   ========================================================================== */
(function () {
  'use strict';

  /* v6: несколько живых объектов на странице. Каждый блок с data-stipple="ключ" берёт свои
     точки из window.__STIPPLE_SET__[ключ] (файлы assets/home-v6/*-points.js), режим — из
     data-stipple-fx. Толщина точки — data.dot (по умолчанию 0,9, как у барельефа). */
  var SET = window.__STIPPLE_SET__ || {};
  document.querySelectorAll('[data-stipple]').forEach(function (b) {
    var d = SET[b.getAttribute('data-stipple')];
    if (d) initStipple(b, d);
  });

  function initStipple(box, data) {

  var MODES = { light: 1, flow: 2, sand: 3 };
  // режим: ?fx= в адресе (для страницы сравнения) или data-stipple-fx у портрета (боевая страница)
  var fxName = (new URLSearchParams(location.search).get('fx') || box.getAttribute('data-stipple-fx') || '').toLowerCase();
  var MODE = MODES[fxName] || 0;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canvas = document.createElement('canvas');
  canvas.className = 'stipple-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  var gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return;

  var BLEED = 0.22;

  /* ---------- шейдеры ---------- */
  var VS = [
    'attribute vec2 aPos; attribute vec3 aAttr; attribute vec2 aNorm;',
    'uniform vec2 uRes; uniform vec2 uOrigin; uniform float uScale; uniform float uImgH;',
    'uniform float uTime, uAssemble, uEnergy, uDir, uDot, uIdle, uPtrR, uMode, uSand;',
    'uniform vec3 uPtr; uniform vec3 uRip; uniform vec2 uTilt; uniform vec3 uLight;',
    'varying float vAlpha; varying float vRad; varying float vSize;',
    'float hash(float n){ return fract(sin(n) * 43758.5453); }',
    // value noise 3D — для вихревого поля
    'float h3d(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }',
    'float vnoise(vec3 p){',
    '  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = mix(mix(h3d(i), h3d(i + vec3(1,0,0)), f.x), mix(h3d(i + vec3(0,1,0)), h3d(i + vec3(1,1,0)), f.x), f.y);',
    '  float b = mix(mix(h3d(i + vec3(0,0,1)), h3d(i + vec3(1,0,1)), f.x), mix(h3d(i + vec3(0,1,1)), h3d(i + vec3(1,1,1)), f.x), f.y);',
    '  return mix(a, b, f.z);',
    '}',
    'float fbm(vec3 p){ return vnoise(p) * 0.65 + vnoise(p * 2.03 + 7.1) * 0.35; }',
    'vec2 curl(vec2 q, float t){',
    '  float e = 0.35;',
    '  float n1 = fbm(vec3(q.x, q.y + e, t)), n2 = fbm(vec3(q.x, q.y - e, t));',
    '  float n3 = fbm(vec3(q.x + e, q.y, t)), n4 = fbm(vec3(q.x - e, q.y, t));',
    '  return vec2(n1 - n2, n4 - n3) / (2.0 * e);',
    '}',
    'void main(){',
    '  float tone = aAttr.x, depth = aAttr.y - 0.5, s = aAttr.z;',
    '  float h1 = hash(s * 12.9898), h2 = hash(s * 78.233 + 1.0), h3 = hash(s * 37.719 + 2.0);',
    '  vec2 rnd = vec2(h1, h2) - 0.5;',
    '  vec2 p = uOrigin + aPos * uScale;',
    '  vec2 home = p;',
    '  float alphaK = 1.0, sizeK = 1.0;',
    '  float amp = uIdle * (0.5 + 0.5 * (1.0 - tone)) * (1.0 + 5.0 * uEnergy);',
    '  vec2 dP = p - uPtr.xy; float rP = length(dP) + 1e-3;',
    '  float fP = exp(-(rP * rP) / (uPtrR * uPtrR)) * uPtr.z;',
    '  if (uMode > 1.5 && uMode < 2.5) {',
    // ТЕЧЕНИЕ: вихревое поле; амплитуда больше на светлых участках, «пряди» — у 6 % точек
    '    vec2 q = aPos * 0.011;',
    '    vec2 c = curl(q, uTime * 0.12);',
    '    float a = (1.6 + 2.2 * (1.0 - tone)) * uIdle;',
    '    if (h3 < 0.06) a += (10.0 + 26.0 * h1) * (0.5 + 0.5 * sin(uTime * 0.35 + h2 * 6.283)) * uIdle;',
    '    p += c * a;',
    '    p += c * fP * uPtrR * 0.55 + vec2(-dP.y, dP.x) / rP * fP * uPtrR * 0.18;', // курсор взбалтывает
    '  } else {',
    // дыхание (как в исходном скрипте)
    '    vec2 flow = vec2(sin(home.y * 0.021 + uTime * 0.9 + h1 * 2.0), cos(home.x * 0.019 + uTime * 1.1 + h2 * 2.0));',
    '    vec2 jit = vec2(sin(uTime * (1.4 + 2.0 * h1) + h1 * 40.0), cos(uTime * (1.2 + 2.0 * h2) + h2 * 40.0));',
    '    float breath = sin(home.y * 0.012 - uTime * 1.2 + h3 * 0.6);',
    '    p += flow * 0.32 * amp + jit * 0.18 * amp + vec2(0.0, breath * 0.22 * amp);',
    '    if (h3 < 0.03) p += vec2(sin(uTime * 0.7 + h1 * 30.0), cos(uTime * 0.6 + h2 * 30.0)) * 4.0 * uIdle;',
    // курсор: точки расступаются (в «Свете» выключено — там курсор = лампа)
    '    p += (dP / rP) * fP * uPtrR * 0.34 * (0.5 + h1) + vec2(-dP.y, dP.x) / rP * fP * uPtrR * 0.12;',
    '  }',
    '  p += uTilt * depth * vec2(26.0, 16.0);',
    // СВЕТ: ламбертово освещение рельефа; лампа — у курсора на высоте uLight.z
    '  if (uMode > 0.5 && uMode < 1.5) {',
    '    vec3 N = normalize(vec3(-aNorm, 1.0));',
    '    vec3 L = normalize(vec3(uLight.xy - home, uLight.z));',
    '    float rel = dot(N, L) - L.z;',                  // относительно плоской поверхности
    '    float k = clamp(0.5 + rel * 4.2, 0.0, 1.0);',  // 1 — на свету, 0 — в тени
    '    float near = exp(-dot(uLight.xy - home, uLight.xy - home) / (uRes.y * uRes.y * 0.55));',
    '    k = mix(0.5, k, 0.45 + 0.55 * near);',
    '    alphaK = mix(1.0, 0.16, k * k);',
    '    sizeK = mix(1.28, 0.78, k);',
    '  }',
    // волна от клика
    '  vec2 dr = p - uRip.xy; float rr = length(dr) + 1e-3;',
    '  float w = exp(-pow((rr - uRip.z * 520.0) / 34.0, 2.0)) * exp(-uRip.z * 2.4);',
    '  p += (dr / rr) * w * 20.0;',
    // скролл: в «Песке» вместо разрыхления — осыпание по положению скролла
    '  if (uMode > 2.5) {',
    '    float dl = (aPos.y / uImgH) * -0.5 + 0.5 + h1 * 0.38;',   // низ сыплется раньше
    '    float t = clamp((uSand * 1.55 - dl) / 0.55, 0.0, 1.0);',
    '    float shake = (1.0 - smoothstep(0.0, 0.12, t)) * smoothstep(0.0, 0.02, t);',
    '    p += rnd * shake * 2.5;',
    '    p.y += t * t * (520.0 + 260.0 * h2);',
    '    p.x += (h2 - 0.5) * 70.0 * t + sin(t * 5.0 + h1 * 20.0) * 7.0 * t;',
    '    alphaK *= 1.0 - smoothstep(0.55, 1.0, t);',
    '  } else {',
    '    p.y += uDir * uEnergy * 34.0 * h1 * h1;',
    '    p += rnd * uEnergy * 22.0 * (0.25 + h3);',
    '  }',
    // сборка из облака, снизу вверх
    '  float delay = (1.0 - aPos.y / uImgH) * 0.55 + h1 * 0.3;',
    '  float ta = clamp(uAssemble * 1.85 - delay, 0.0, 1.0);',
    '  float e = 1.0 - exp2(-10.0 * ta);',
    '  vec2 off = normalize(rnd + 1e-3) * (110.0 + 300.0 * h2) + vec2(0.0, 70.0);',
    '  float sw = (1.0 - e) * 2.2; off = mat2(cos(sw), sin(sw), -sin(sw), cos(sw)) * off;',
    '  p += off * (1.0 - e);',
    '  vAlpha = smoothstep(0.0, 0.15, ta) * alphaK;',
    '  float dd = uDot * sizeK * (0.9 + 0.2 * h2) * (1.0 + 0.35 * fP) * (1.0 + 1.6 * (1.0 - e));',
    '  vRad = dd * 0.5; vSize = dd + 2.0; gl_PointSize = vSize;',
    '  vec2 clip = p / uRes * 2.0 - 1.0;',
    '  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'varying float vAlpha; varying float vRad; varying float vSize;',
    'void main(){',
    '  float dist = length(gl_PointCoord - 0.5) * vSize;',
    '  float a = clamp(vRad - dist + 0.5, 0.0, 1.0) * vAlpha;',
    '  if (a <= 0.0) discard;',
    '  gl_FragColor = vec4(vec3(0.118, 0.114, 0.110) * a, a);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  var prog, U = {};
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.bindAttribLocation(prog, 1, 'aAttr');
    gl.bindAttribLocation(prog, 2, 'aNorm');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) {
    if (window.console) console.warn('Портрет: WebGL недоступен, остаётся картинка.', err);
    return;
  }
  ['uRes', 'uOrigin', 'uScale', 'uImgH', 'uTime', 'uAssemble', 'uEnergy', 'uDir', 'uDot', 'uIdle', 'uPtrR',
   'uMode', 'uSand', 'uPtr', 'uRip', 'uTilt', 'uLight']
    .forEach(function (nm) { U[nm] = gl.getUniformLocation(prog, nm); });

  /* ---------- данные ---------- */
  var bin = atob(data.data), n = data.n, bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  var dv = new DataView(bytes.buffer);
  var pos = new Float32Array(n * 2), attr = new Float32Array(n * 3), norm = new Float32Array(n * 2);
  var seed = 1234567;
  for (var k = 0; k < n; k++) {
    var o = k * 6;
    pos[k * 2] = dv.getUint16(o, true) / 100;
    pos[k * 2 + 1] = dv.getUint16(o + 2, true) / 100;
    attr[k * 3] = bytes[o + 4] / 255;
    attr[k * 3 + 1] = bytes[o + 5] / 255;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    attr[k * 3 + 2] = seed / 4294967296 * 1000;
  }

  /* Карта высот для «Света»: плотность точек на сетке (густо = тёмное = ниже),
     сглаженная, плюс купол силуэта. Наклон (градиент) — в aNorm каждой точки. */
  if (MODE === 1) {
    var CELL = 3, GW = Math.ceil(data.w / CELL) + 2, GH = Math.ceil(data.h / CELL) + 2;
    var cnt = new Float32Array(GW * GH), dep = new Float32Array(GW * GH);
    for (k = 0; k < n; k++) {
      var gi = Math.floor(pos[k * 2 + 1] / CELL) * GW + Math.floor(pos[k * 2] / CELL);
      cnt[gi] += 1; dep[gi] += attr[k * 3 + 1];
    }
    var blur = function (a, passes) {           // разделяемый box-blur 5×5, несколько проходов
      var tmp = new Float32Array(a.length);
      for (var pss = 0; pss < passes; pss++) {
        for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++) {
          var sm = 0, c = 0;
          for (var dx = -2; dx <= 2; dx++) { var xx = x + dx; if (xx >= 0 && xx < GW) { sm += a[y * GW + xx]; c++; } }
          tmp[y * GW + x] = sm / c;
        }
        for (y = 0; y < GH; y++) for (x = 0; x < GW; x++) {
          sm = 0; c = 0;
          for (var dy = -2; dy <= 2; dy++) { var yy = y + dy; if (yy >= 0 && yy < GH) { sm += tmp[yy * GW + x]; c++; } }
          a[y * GW + x] = sm / c;
        }
      }
    };
    var dens = cnt.slice(); blur(dens, 2);
    var dome = new Float32Array(GW * GH);
    for (k = 0; k < dome.length; k++) dome[k] = cnt[k] > 0 ? dep[k] / cnt[k] : 0;
    blur(dome, 3);
    var maxD = 0; for (k = 0; k < dens.length; k++) if (dens[k] > maxD) maxD = dens[k];
    var hgt = new Float32Array(GW * GH);
    // высота в единицах картинки: светлое выпуклое, тёмное вдавленное + общий объём силуэта
    for (k = 0; k < hgt.length; k++) hgt[k] = (1 - dens[k] / (maxD || 1)) * 9 + dome[k] * 14;
    blur(hgt, 1);
    var at = function (x, y) { x = Math.max(0, Math.min(GW - 1, x)); y = Math.max(0, Math.min(GH - 1, y)); return hgt[y * GW + x]; };
    for (k = 0; k < n; k++) {
      var cx = pos[k * 2] / CELL, cy = pos[k * 2 + 1] / CELL;
      var x0 = Math.floor(cx), y0 = Math.floor(cy);
      norm[k * 2] = (at(x0 + 1, y0) - at(x0 - 1, y0)) / (2 * CELL);
      norm[k * 2 + 1] = (at(x0, y0 + 1) - at(x0, y0 - 1)) / (2 * CELL);
    }
  }

  gl.useProgram(prog);
  [[pos, 0, 2], [attr, 1, 3], [norm, 2, 2]].forEach(function (a) {
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, a[0], gl.STATIC_DRAW);
    gl.enableVertexAttribArray(a[1]); gl.vertexAttribPointer(a[1], a[2], gl.FLOAT, false, 0, 0);
  });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  box.appendChild(canvas);

  /* ---------- состояние ---------- */
  // ?ready — сразу собранный портрет, без анимации появления (удобно сравнивать варианты)
  var qs = new URLSearchParams(location.search);
  var skipAssemble = qs.has('ready');
  // ?sand=0.5 — зафиксировать степень осыпания (для проверки «Песка» без скролла)
  var forceSand = qs.has('sand') ? Math.max(0, Math.min(1, parseFloat(qs.get('sand')) || 0)) : null;
  var st = {
    assemble: reduced || skipAssemble ? 1 : 0, t0: 0,
    ptrX: -1e4, ptrY: -1e4, ptrOn: 0, ptrGain: 0,
    ripX: 0, ripY: 0, ripT: 99,
    energy: 0, dir: 1, lastScroll: window.scrollY,
    tiltX: 0, tiltY: 0, tiltToX: 0, tiltToY: 0,
    lightX: null, lightY: null, lightToX: null, lightToY: null,
    sand: 0
  };
  var geo = { w: 1, h: 1, left: 0, top: 0, scale: 1, ox: 0, oy: 0, dpr: 1 };
  var visible = true, running = false, prev = 0;
  function measure() {
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    var bw = r.width / (1 + 2 * BLEED), bh = r.height / (1 + 2 * BLEED);
    var scale = Math.min(bw / data.w, bh / data.h);
    geo = {
      w: r.width, h: r.height, left: r.left, top: r.top, dpr: dpr, scale: scale,
      ox: (r.width - data.w * scale) / 2, oy: (r.height - data.h * scale) / 2
    };
  }

  // лампа по умолчанию (курсор не над страницей): слева сверху от портрета
  function defaultLight() {
    return { x: geo.left + geo.ox + data.w * geo.scale * 0.05, y: geo.top + geo.oy + data.h * geo.scale * 0.08 };
  }

  function draw(now) {
    measure();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.uRes, geo.w, geo.h);
    gl.uniform2f(U.uOrigin, geo.ox, geo.oy);
    gl.uniform1f(U.uScale, geo.scale);
    gl.uniform1f(U.uImgH, data.h);
    gl.uniform1f(U.uTime, now / 1000);
    gl.uniform1f(U.uAssemble, st.assemble);
    gl.uniform1f(U.uEnergy, MODE === 3 ? 0 : st.energy);
    gl.uniform1f(U.uDir, st.dir);
    gl.uniform1f(U.uIdle, reduced ? 0 : 1);
    gl.uniform1f(U.uMode, MODE);
    gl.uniform1f(U.uSand, st.sand);
    gl.uniform1f(U.uDot, Math.max(1.0, (data.dot || 0.9) * geo.scale * geo.dpr));
    gl.uniform1f(U.uPtrR, Math.max(60, 92 * geo.scale / 1.288));
    gl.uniform3f(U.uPtr, st.ptrX - geo.left, st.ptrY - geo.top, MODE === 1 ? 0 : st.ptrGain);
    gl.uniform3f(U.uRip, st.ripX - geo.left, st.ripY - geo.top, st.ripT);
    gl.uniform2f(U.uTilt, st.tiltX, st.tiltY);
    if (st.lightX === null) { var dl = defaultLight(); st.lightX = dl.x; st.lightY = dl.y; }
    // высота лампы над рельефом ~ треть высоты портрета
    gl.uniform3f(U.uLight, st.lightX - geo.left, st.lightY - geo.top, data.h * geo.scale * 0.33);
    gl.drawArrays(gl.POINTS, 0, n);
  }

  function tick(now) {
    if (!visible || document.hidden) { running = false; return; }
    var dt = Math.min(0.05, (now - prev) / 1000 || 0); prev = now;
    if (st.assemble < 1) { if (!st.t0) st.t0 = now; st.assemble = Math.min(1, (now - st.t0) / 2400); }
    st.ptrGain += (st.ptrOn - st.ptrGain) * Math.min(1, dt * (st.ptrOn > st.ptrGain ? 9 : 2.2));
    if (st.ptrOn > 0.25) st.ptrOn = Math.max(0.25, st.ptrOn - dt * 1.5);
    st.tiltX += (st.tiltToX - st.tiltX) * Math.min(1, dt * 3);
    st.tiltY += (st.tiltToY - st.tiltY) * Math.min(1, dt * 3);
    st.ripT += dt;
    // лампа плавно догоняет курсор; без курсора возвращается на место по умолчанию
    var tgt = st.lightToX === null ? defaultLight() : { x: st.lightToX, y: st.lightToY };
    if (st.lightX !== null) {
      st.lightX += (tgt.x - st.lightX) * Math.min(1, dt * 6);
      st.lightY += (tgt.y - st.lightY) * Math.min(1, dt * 6);
    }
    var sy = window.scrollY, dy = sy - st.lastScroll, v = Math.abs(dy) / Math.max(dt, 0.001);
    st.lastScroll = sy;
    if (dy) st.dir = dy > 0 ? 1 : -1;
    st.energy = Math.max(st.energy * Math.pow(0.012, dt), reduced ? 0 : Math.min(1, v / 3000));
    // песок: прогресс по положению скролла (0 — наверху, 1 — портрет почти ушёл), с инерцией
    if (MODE === 3) {
      // v6: от положения самого объекта: осыпается, когда его верх уходит выше «линии старта»
      // (для барельефа — его место под шапкой, для объектов ниже — 15 % высоты окна)
      var rt = box.getBoundingClientRect().top;
      if (st.restTop === undefined) st.restTop = Math.min(rt + sy, window.innerHeight * 0.15);
      var target = forceSand !== null ? forceSand
        : Math.max(0, Math.min(1, (st.restTop - rt) / Math.max(1, box.offsetHeight * 0.75)));
      st.sand += (target - st.sand) * Math.min(1, dt * 5);
    }
    draw(now);
    requestAnimationFrame(tick);
  }

  function start() {
    if (running || !visible || document.hidden) return;
    running = true;
    requestAnimationFrame(function (t) { prev = t; tick(t); });
  }

  /* ---------- ввод ---------- */
  function inCanvas(x, y) {
    var r = canvas.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  if (!reduced) {
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      st.ptrX = e.clientX; st.ptrY = e.clientY;
      st.lightToX = e.clientX; st.lightToY = e.clientY;
      var sp = Math.hypot(e.movementX || 0, e.movementY || 0);
      st.ptrOn = Math.min(1, 0.25 + sp / 40);
      st.tiltToX = (e.clientX / window.innerWidth - 0.5) * 2;
      st.tiltToY = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
    document.addEventListener('pointerleave', function () {
      st.ptrOn = 0; st.tiltToX = 0; st.tiltToY = 0; st.lightToX = null; st.lightToY = null;
    });
    window.addEventListener('pointerdown', function (e) {
      if (!inCanvas(e.clientX, e.clientY) || e.target.closest('a, button, input')) return;
      st.ripX = e.clientX; st.ripY = e.clientY; st.ripT = 0;
      if (e.pointerType !== 'mouse') {
        st.ptrX = e.clientX; st.ptrY = e.clientY; st.ptrOn = 1;
        st.lightToX = e.clientX; st.lightToY = e.clientY;
      }
      start();
    }, { passive: true });
    window.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') st.ptrOn = 0; }, { passive: true });
  }

  window.addEventListener('resize', function () { if (!running) draw(performance.now()); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible) start();
    }, { rootMargin: '120px' }).observe(canvas);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) start(); });

  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); box.classList.remove('is-live'); });

  /* ---------- старт ---------- */
  requestAnimationFrame(function (t) {
    draw(t);
    box.classList.add('is-live');
    if (reduced) return;
    start();
  });
  }
})();
