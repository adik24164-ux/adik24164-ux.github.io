/* ==========================================================================
   Живой портрет-пуантель (index-v2.html)

   Каждая точка рисунка bas-relief-stipple.svg — частица (WebGL, ~75 000 шт.).
   Данные: assets/hero/bas-relief-points.js → window.__STIPPLE__
           (делает execution/stipple_to_particles.py: x, y, плотность, глубина).

   Поведение:
   - при загрузке точки собираются из облака, снизу вверх;
   - в покое портрет «дышит»: точки чуть плывут и дрожат;
   - вокруг курсора точки расступаются и закручиваются, чем быстрее мышь — тем сильнее;
   - клик / тап по портрету — волна от точки касания;
   - быстрый скролл рассыпает облако, за полсекунды оно собирается обратно;
   - портрет слегка поворачивается к курсору (параллакс по глубине).
   Без WebGL или при ошибке остаётся обычная SVG-картинка.
   При prefers-reduced-motion — статичный портрет без анимации.
   ========================================================================== */
(function () {
  'use strict';

  var box = document.querySelector('[data-stipple]');
  var data = window.__STIPPLE__;
  if (!box || !data) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canvas = document.createElement('canvas');
  canvas.className = 'stipple-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  var gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return;

  // Насколько холст больше рамки портрета с каждой стороны: точкам есть куда разлетаться.
  var BLEED = 0.22;

  /* ---------- шейдеры ---------- */
  var VS = [
    'attribute vec2 aPos; attribute vec3 aAttr;',           // aAttr: плотность, глубина, случайное число
    'uniform vec2 uRes; uniform vec2 uOrigin; uniform float uScale; uniform float uImgH;',
    'uniform float uTime, uAssemble, uEnergy, uDir, uDot, uIdle, uPtrR;',
    'uniform vec3 uPtr; uniform vec3 uRip; uniform vec2 uTilt;',
    'varying float vAlpha; varying float vRad; varying float vSize;',
    'float hash(float n){ return fract(sin(n) * 43758.5453); }',
    'void main(){',
    '  float tone = aAttr.x, depth = aAttr.y - 0.5, s = aAttr.z;',
    '  float h1 = hash(s * 12.9898), h2 = hash(s * 78.233 + 1.0), h3 = hash(s * 37.719 + 2.0);',
    '  vec2 rnd = vec2(h1, h2) - 0.5;',
    '  vec2 p = uOrigin + aPos * uScale;',
    '  vec2 home = p;',
    // дыхание: медленный поток + мелкая дрожь, сильнее на светлых (редких) участках.
    // В покое не больше ~0.5 px: шаг между точками около 1.5 px, иначе портрет «плывёт».
    '  float amp = uIdle * (0.5 + 0.5 * (1.0 - tone)) * (1.0 + 5.0 * uEnergy);',
    '  vec2 flow = vec2(sin(home.y * 0.021 + uTime * 0.9 + h1 * 2.0), cos(home.x * 0.019 + uTime * 1.1 + h2 * 2.0));',
    '  vec2 jit = vec2(sin(uTime * (1.4 + 2.0 * h1) + h1 * 40.0), cos(uTime * (1.2 + 2.0 * h2) + h2 * 40.0));',
    '  float breath = sin(home.y * 0.012 - uTime * 1.2 + h3 * 0.6);',
    '  p += flow * 0.32 * amp + jit * 0.18 * amp + vec2(0.0, breath * 0.22 * amp);',
    '  if (h3 < 0.03) p += vec2(sin(uTime * 0.7 + h1 * 30.0), cos(uTime * 0.6 + h2 * 30.0)) * 4.0 * uIdle;', // свободные точки
    // лёгкий поворот к курсору: ближние (выпуклые) точки сдвигаются сильнее
    '  p += uTilt * depth * vec2(26.0, 16.0);',
    // курсор: точки расступаются и закручиваются
    '  vec2 d = p - uPtr.xy; float r = length(d) + 1e-3;',
    '  float f = exp(-(r * r) / (uPtrR * uPtrR)) * uPtr.z;',
    '  p += (d / r) * f * uPtrR * 0.34 * (0.5 + h1) + vec2(-d.y, d.x) / r * f * uPtrR * 0.12;',
    // волна от клика
    '  vec2 dr = p - uRip.xy; float rr = length(dr) + 1e-3;',
    '  float w = exp(-pow((rr - uRip.z * 520.0) / 34.0, 2.0)) * exp(-uRip.z * 2.4);',
    '  p += (dr / rr) * w * 20.0;',
    // скролл: лёгкие точки отстают, облако разрыхляется
    '  p.y += uDir * uEnergy * 34.0 * h1 * h1;',
    '  p += rnd * uEnergy * 22.0 * (0.25 + h3);',
    // сборка из облака, снизу вверх
    '  float delay = (1.0 - aPos.y / uImgH) * 0.55 + h1 * 0.3;',
    '  float t = clamp(uAssemble * 1.85 - delay, 0.0, 1.0);',
    '  float e = 1.0 - exp2(-10.0 * t);',
    '  vec2 off = normalize(rnd + 1e-3) * (110.0 + 300.0 * h2) + vec2(0.0, 70.0);',
    '  float sw = (1.0 - e) * 2.2; off = mat2(cos(sw), sin(sw), -sin(sw), cos(sw)) * off;',
    '  p += off * (1.0 - e);',
    '  vAlpha = smoothstep(0.0, 0.15, t);',
    // диаметр точки в пикселях устройства; спрайт на 2 px больше — под сглаживание края
    '  float dd = uDot * (0.9 + 0.2 * h2) * (1.0 + 0.35 * f) * (1.0 + 1.6 * (1.0 - e));',
    '  vRad = dd * 0.5; vSize = dd + 2.0; gl_PointSize = vSize;',
    '  vec2 clip = p / uRes * 2.0 - 1.0;',
    '  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'varying float vAlpha; varying float vRad; varying float vSize;',
    'void main(){',
    // покрытие пикселя кругом: даже точка в 1 px даёт ту же плотность тона, что и SVG
    '  float dist = length(gl_PointCoord - 0.5) * vSize;',
    '  float a = clamp(vRad - dist + 0.5, 0.0, 1.0) * vAlpha;',
    '  if (a <= 0.0) discard;',
    '  gl_FragColor = vec4(vec3(0.118, 0.114, 0.110) * a, a);',      // #1E1D1C, как в SVG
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
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) {
    if (window.console) console.warn('Портрет: WebGL недоступен, остаётся картинка.', err);
    return;
  }
  ['uRes', 'uOrigin', 'uScale', 'uImgH', 'uTime', 'uAssemble', 'uEnergy', 'uDir', 'uDot', 'uIdle', 'uPtrR', 'uPtr', 'uRip', 'uTilt']
    .forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });

  /* ---------- данные ---------- */
  var bin = atob(data.data), n = data.n, bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  var dv = new DataView(bytes.buffer);
  var pos = new Float32Array(n * 2), attr = new Float32Array(n * 3);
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
  delete window.__STIPPLE__;

  gl.useProgram(prog);
  [[pos, 0, 2], [attr, 1, 3]].forEach(function (a) {
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, a[0], gl.STATIC_DRAW);
    gl.enableVertexAttribArray(a[1]); gl.vertexAttribPointer(a[1], a[2], gl.FLOAT, false, 0, 0);
  });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  box.appendChild(canvas);

  /* ---------- состояние ---------- */
  var st = {
    assemble: reduced ? 1 : 0, t0: 0,
    ptrX: -1e4, ptrY: -1e4, ptrOn: 0, ptrGain: 0,
    ripX: 0, ripY: 0, ripT: 99,
    energy: 0, dir: 1, lastScroll: window.scrollY,
    tiltX: 0, tiltY: 0, tiltToX: 0, tiltToY: 0
  };
  var geo = { w: 1, h: 1, left: 0, top: 0, scale: 1, ox: 0, oy: 0, dpr: 1 };
  var visible = true, running = false, prev = 0;

  function measure() {
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    // картинка вписана в рамку портрета (object-fit: contain), рамка — в центре холста
    var bw = r.width / (1 + 2 * BLEED), bh = r.height / (1 + 2 * BLEED);
    var scale = Math.min(bw / data.w, bh / data.h);
    geo = {
      w: r.width, h: r.height, left: r.left, top: r.top, dpr: dpr, scale: scale,
      ox: (r.width - data.w * scale) / 2, oy: (r.height - data.h * scale) / 2
    };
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
    gl.uniform1f(U.uEnergy, st.energy);
    gl.uniform1f(U.uDir, st.dir);
    gl.uniform1f(U.uIdle, reduced ? 0 : 1);
    // точка в SVG — круг диаметром 0.9 единицы
    gl.uniform1f(U.uDot, Math.max(1.0, 0.9 * geo.scale * geo.dpr));
    gl.uniform1f(U.uPtrR, Math.max(60, 92 * geo.scale / 1.288));
    gl.uniform3f(U.uPtr, st.ptrX - geo.left, st.ptrY - geo.top, st.ptrGain);
    gl.uniform3f(U.uRip, st.ripX - geo.left, st.ripY - geo.top, st.ripT);
    gl.uniform2f(U.uTilt, st.tiltX, st.tiltY);
    gl.drawArrays(gl.POINTS, 0, n);
  }

  function tick(now) {
    if (!visible || document.hidden) { running = false; return; }
    var dt = Math.min(0.05, (now - prev) / 1000 || 0); prev = now;
    if (st.assemble < 1) { if (!st.t0) st.t0 = now; st.assemble = Math.min(1, (now - st.t0) / 2400); }
    // курсор: сила растёт быстро, спадает медленно; без движения держится на четверти
    st.ptrGain += (st.ptrOn - st.ptrGain) * Math.min(1, dt * (st.ptrOn > st.ptrGain ? 9 : 2.2));
    if (st.ptrOn > 0.25) st.ptrOn = Math.max(0.25, st.ptrOn - dt * 1.5);
    st.tiltX += (st.tiltToX - st.tiltX) * Math.min(1, dt * 3);
    st.tiltY += (st.tiltToY - st.tiltY) * Math.min(1, dt * 3);
    st.ripT += dt;
    // скролл: скорость разрыхляет облако, оно успокаивается примерно за полсекунды
    var sy = window.scrollY, dy = sy - st.lastScroll, v = Math.abs(dy) / Math.max(dt, 0.001);
    st.lastScroll = sy;
    if (dy) st.dir = dy > 0 ? 1 : -1;
    st.energy = Math.max(st.energy * Math.pow(0.012, dt), reduced ? 0 : Math.min(1, v / 3000));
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
      var sp = Math.hypot(e.movementX || 0, e.movementY || 0);
      st.ptrOn = Math.min(1, 0.25 + sp / 40);
      st.tiltToX = (e.clientX / window.innerWidth - 0.5) * 2;
      st.tiltToY = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
    document.addEventListener('pointerleave', function () { st.ptrOn = 0; st.tiltToX = 0; st.tiltToY = 0; });
    window.addEventListener('pointerdown', function (e) {
      if (!inCanvas(e.clientX, e.clientY) || e.target.closest('a, button, input')) return;
      st.ripX = e.clientX; st.ripY = e.clientY; st.ripT = 0;
      if (e.pointerType !== 'mouse') { st.ptrX = e.clientX; st.ptrY = e.clientY; st.ptrOn = 1; }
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
    if (reduced) return;          // статичный портрет: один кадр, дальше только при ресайзе
    start();
  });
})();
