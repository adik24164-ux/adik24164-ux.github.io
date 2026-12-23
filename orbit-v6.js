/* =====================================================================
   v6: фото плывут по эллипсу вокруг облака-пуантели (index-v6.html).
   Ванильный перенос движка Orbit Images из React Bits (preset «orbit», наклон 0):
   – 10 фото равномерно по длине эллипса 560 × 190, полный круг за 40 с;
   – глубина 0,6: внизу эллипса (спереди) фото крупнее (×1,18), вверху мельче (×0,73)
     и темнее; задние — под облаком, передние — над ним (z-index);
   – наведение замедляет ход до 0,3; фото можно тянуть мышью/пальцем, после отпускания
     орбита докручивается по инерции; клик по фото плавно выводит его вперёд;
   – при первом появлении фото «разъезжаются» из переднего центра и проявляются.
   Вращение стоит, пока блок не виден. При «уменьшить движение» — без движения.
   ===================================================================== */
(function () {
  'use strict';
  var orbit = document.querySelector('.orbit');
  if (!orbit) return;
  var items = [].slice.call(orbit.querySelectorAll('.orbit__item'));
  var N = items.length;
  if (!N) return;

  var RX = 560, RY = 190, ITEM = 150;           // единицы макета (--u)
  var DURATION = 40, DEPTH = 0.6, HOVER_SPEED = 0.3;
  var FRONT_GROW = 0.3, BACK_SHRINK = 0.45, BACK_DIM = 0.5;
  var INTRO_SPREAD = 1.3, INTRO_FADE = 0.45, DRAG_THRESHOLD = 5;
  var SAMPLES = 720;

  var query = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduced = query.matches;

  /* эллипс по длине дуги: таблица точек с равным шагом вдоль линии.
     Старт слева, дальше вниз (вперёд), вправо, вверх (назад) — как путь SVG в компоненте. */
  var lut = new Float32Array(SAMPLES * 2);
  (function buildLut() {
    var M = 4096, acc = [0], px = -RX, py = 0, a, x, y, i;
    for (i = 1; i <= M; i++) {
      a = i / M * Math.PI * 2;
      x = -RX * Math.cos(a); y = RY * Math.sin(a);
      acc.push(acc[i - 1] + Math.hypot(x - px, y - py));
      px = x; py = y;
    }
    var L = acc[M], j = 0;
    for (i = 0; i < SAMPLES; i++) {
      var target = i / SAMPLES * L;
      while (acc[j + 1] < target) j++;
      var f = (target - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]);
      a = (j + f) / M * Math.PI * 2;
      lut[i * 2] = -RX * Math.cos(a);
      lut[i * 2 + 1] = RY * Math.sin(a);
    }
  })();
  var FRONT = 0.25;                             // доля пути в самой нижней точке

  function sample(u) {
    var f = (((u % 1) + 1) % 1) * SAMPLES;
    var i0 = Math.floor(f) % SAMPLES, i1 = (i0 + 1) % SAMPLES, t = f - Math.floor(f);
    return [lut[i0 * 2] + (lut[i1 * 2] - lut[i0 * 2]) * t, lut[i0 * 2 + 1] + (lut[i1 * 2 + 1] - lut[i0 * 2 + 1]) * t];
  }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function wrapSigned(v) { return v - Math.round(v); }
  function easeOutQuint(t) { return 1 - Math.pow(1 - t, 5); }

  var st = {
    unit: 1, lap: 0, manual: 0, glide: 0, speed: reduced ? 0 : 1,
    hovered: false, hoverIndex: -1, drag: null, seek: null, suppressUntil: 0,
    introStart: -1, introDone: false, visible: !('IntersectionObserver' in window),
    raf: 0, last: 0
  };
  var cache = items.map(function () { return { t: '', z: '', d: '', o: '', k: '' }; });

  function measure() { st.unit = (items[0].offsetWidth || ITEM) / ITEM; }
  function progress() { return st.lap + st.manual; }
  function offsetOf(i) { return i / N; }

  function render(now) {
    var p = progress();
    var running = st.introStart >= 0;
    var el = running ? (now - st.introStart) / 1000 : 0;
    var spread = running ? easeOutQuint(clamp(el / INTRO_SPREAD, 0, 1)) : 1;
    var appear = running ? clamp(el / INTRO_FADE, 0, 1) : (st.introDone ? 1 : 0);
    for (var i = 0; i < N; i++) {
      var u = p + offsetOf(i);
      if (running) u = FRONT + wrapSigned(u - FRONT) * spread;
      var pt = sample(u);
      var d = clamp(pt[1] / RY, -1, 1);          // −1 сзади … 1 спереди
      var w = (d + 1) / 2;
      var scale = 1 + DEPTH * (FRONT_GROW * w - BACK_SHRINK * (1 - w));
      var dim = DEPTH * BACK_DIM * (1 - w);
      var op = 1;
      if (running) { scale *= 0.7 + 0.3 * appear; op = appear * appear * (3 - 2 * appear); }
      else if (!st.introDone) op = 0;
      var z = d <= 0 ? 10 + Math.round((d + 1) * 80) : 110 + Math.round(d * 80);
      if (i === st.hoverIndex) z += 200;
      var tr = 'translate3d(' + (pt[0] * st.unit).toFixed(2) + 'px,' + (pt[1] * st.unit).toFixed(2) + 'px,0) scale(' + scale.toFixed(4) + ')';
      var c = cache[i], s = items[i].style;
      if (c.t !== tr) { c.t = tr; s.transform = tr; }
      var zs = String(z); if (c.z !== zs) { c.z = zs; s.zIndex = zs; }
      var ds = dim.toFixed(3); if (c.d !== ds) { c.d = ds; s.setProperty('--dim', ds); }
      var os = op > 0.999 ? '1' : op.toFixed(3); if (c.o !== os) { c.o = os; s.opacity = os; }
      // масштаб — в CSS: скругление делится на него и на экране всегда 4 px, как у карточек
      var ks = scale.toFixed(3); if (c.k !== ks) { c.k = ks; s.setProperty('--s', ks); }
    }
  }

  function frame(now) {
    st.raf = 0;
    var dt = st.last ? clamp((now - st.last) / 1000, 0, 0.1) : 0;
    st.last = now;
    var busy = false;

    if (st.introStart === -1 && !st.introDone && st.visible) {
      if (reduced) st.introDone = true; else st.introStart = now;
    }
    if (st.introStart >= 0) {
      if ((now - st.introStart) / 1000 >= INTRO_SPREAD) { st.introStart = -2; st.introDone = true; }
      else busy = true;
    }
    var want = reduced ? 0 : (st.hovered ? HOVER_SPEED : 1);
    if (st.speed !== want) {
      st.speed += (want - st.speed) * (1 - Math.exp(-dt / 0.35));
      if (Math.abs(st.speed - want) < 0.002) st.speed = want;
      busy = true;
    }
    if (st.speed > 0) { st.lap += dt * st.speed / DURATION; busy = true; }
    if (st.drag && st.drag.active) busy = true;
    else if (st.seek) {
      st.seek.t = Math.min(1, st.seek.t + dt / st.seek.dur);
      var t = st.seek.t, e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      st.manual = st.seek.from + st.seek.delta * e;
      if (st.seek.t >= 1) st.seek = null;
      busy = true;
    } else if (st.glide) {
      st.manual += st.glide * dt;
      st.glide *= Math.exp(-dt / 0.7);
      if (Math.abs(st.glide) < 0.0004) st.glide = 0;
      busy = true;
    }
    render(now);
    st.lap -= Math.floor(st.lap);
    if (!st.drag && !st.seek) st.manual -= Math.floor(st.manual);
    if (busy && st.visible && !document.hidden) st.raf = requestAnimationFrame(frame);
  }
  function wake() {
    if (st.raf || !st.visible || document.hidden) return;
    st.last = 0;
    st.raf = requestAnimationFrame(frame);
  }

  /* ---------- перетаскивание: скорость — по касательной в переднем центре ---------- */
  function dragRate() {
    var a = sample(FRONT - 3 / SAMPLES), b = sample(FRONT + 3 / SAMPLES);
    return (b[0] - a[0]) / (6 / SAMPLES) * st.unit;   // px на один круг (знак — направление)
  }
  function itemIndex(target) {
    var el = target && target.closest ? target.closest('.orbit__item') : null;
    return el ? items.indexOf(el) : -1;
  }
  function bringToFront(i) {
    if (i < 0) return;
    var delta = wrapSigned(FRONT - (progress() + offsetOf(i)));
    st.glide = 0;
    st.seek = { from: st.manual, delta: delta, t: 0, dur: 0.45 + Math.abs(delta) * 1.4 };
    wake();
  }

  orbit.addEventListener('pointerenter', function () { st.hovered = true; wake(); });
  orbit.addEventListener('pointerleave', function () { st.hovered = false; st.hoverIndex = -1; wake(); });
  orbit.addEventListener('pointerover', function (e) {
    var i = itemIndex(e.target);
    if (i !== st.hoverIndex) { st.hoverIndex = i; render(performance.now()); }
  });
  orbit.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    st.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false, samples: [], rate: dragRate(), anchor: 0, manual: 0 };
  });
  orbit.addEventListener('pointermove', function (e) {
    var d = st.drag;
    if (!d || e.pointerId !== d.id) return;
    var along = e.clientX - d.x;
    if (!d.active) {
      if (Math.abs(along) < DRAG_THRESHOLD) return;
      if (Math.abs(e.clientY - d.y) > Math.abs(along)) { st.drag = null; return; }   // вертикально — это прокрутка
      d.active = true; d.anchor = along; d.manual = st.manual;
      st.seek = null; st.glide = 0;
      try { orbit.setPointerCapture(e.pointerId); } catch (err) {}
      orbit.classList.add('is-dragging');
    }
    if (d.rate) st.manual = d.manual + (along - d.anchor) / d.rate;
    var now = performance.now();
    d.samples.push([now, along]);
    while (d.samples.length > 2 && now - d.samples[0][0] > 100) d.samples.shift();
    if (!st.raf) render(now);
    wake();
  });
  function endDrag(e, cancelled) {
    var d = st.drag;
    if (!d || e.pointerId !== d.id) return;
    st.drag = null;
    if (!d.active) return;
    orbit.classList.remove('is-dragging');
    try { orbit.releasePointerCapture(e.pointerId); } catch (err) {}
    var now = performance.now();
    st.suppressUntil = now + 400;
    var s = d.samples;
    if (!cancelled && s.length > 1 && d.rate) {
      var a = s[0], b = s[s.length - 1];
      if (b[0] > a[0] && now - b[0] < 80) st.glide = clamp((b[1] - a[1]) / (b[0] - a[0]) * 1000 / d.rate, -3, 3);
    }
    wake();
  }
  orbit.addEventListener('pointerup', function (e) { endDrag(e, false); });
  orbit.addEventListener('pointercancel', function (e) { endDrag(e, true); });
  orbit.addEventListener('lostpointercapture', function (e) { endDrag(e, true); });
  orbit.addEventListener('click', function (e) {
    if (performance.now() < st.suppressUntil) { st.suppressUntil = 0; return; }
    bringToFront(itemIndex(e.target));
  });

  if (query.addEventListener) query.addEventListener('change', function () { reduced = query.matches; wake(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      st.visible = es[es.length - 1].isIntersecting;
      if (st.visible) wake();
    }, { threshold: 0.05 }).observe(orbit);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
  function relayout() { measure(); render(performance.now()); wake(); }
  if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(orbit);
  window.addEventListener('resize', relayout);

  measure();
  render(performance.now());
  wake();
})();
