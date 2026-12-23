/* =====================================================================
   v6: курсор-перекрестие — ванильный перенос Crosshair из React Bits.
   Настройки как по ссылке: пунктир (dotted), прозрачность 0,65, без сглаживания,
   разрыв 15 px у курсора, без «пульса» по клику, режим наложения difference
   (белые линии на белом фоне становятся чёрными, на тёмных фото — светлыми),
   на весь экран. Остальное по умолчанию: координаты у краёв экрана и рамка-«прицел»
   вокруг ссылок и кнопок. Только для мыши (на сенсорных экранах не рисуется).
   Холст — <canvas class="crosshair"> (стили в index-v6.css).
   ===================================================================== */
(function () {
  'use strict';
  var canvas = document.querySelector('.crosshair');
  if (!canvas || !canvas.getContext) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) { canvas.remove(); return; }
  var ctx = canvas.getContext('2d');

  var S = {
    ink: { r: 255, g: 255, b: 255 },
    thickness: 1,
    opacity: 0.65,
    bracketOpacity: 0.42,
    tagOpacity: 0.9,       // подложки с цифрами плотнее — цифры контрастнее  // рамка-прицел вокруг ссылок — светлее
    gap: 15,
    showCoordinates: true,
    targetSelector: 'a, button, [data-crosshair-target]'
  };
  var PAD = 4;                                       // зазор между рамкой-прицелом и ссылкой, px
  var FONT = '800 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var st = {
    x: 0, y: 0, clientX: 0, clientY: 0, inside: false, seen: false, presence: 0,
    target: null, lock: { x: 0, y: 0, w: 0, h: 0, alpha: 0 }
  };
  var size = { w: 0, h: 0, dpr: 1 };
  var raf = 0, last = 0, resizePending = true;

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function rgba(a) { return 'rgba(' + S.ink.r + ',' + S.ink.g + ',' + S.ink.b + ',' + clamp(a, 0, 1) + ')'; }
  // размер холста — по его реальной рамке (без полосы прокрутки); раньше бралась ширина окна
  // вместе с полосой, холст сжимался и линии съезжали влево от курсора
  function applyResize() {
    var r = canvas.getBoundingClientRect();
    size.dpr = window.devicePixelRatio || 1;
    size.w = r.width;
    size.h = r.height;
    canvas.width = Math.max(1, Math.round(size.w * size.dpr));
    canvas.height = Math.max(1, Math.round(size.h * size.dpr));
  }

  function tag(text, x, y, align) {
    ctx.font = FONT;
    var width = ctx.measureText(text).width + 10, height = 16;
    var left = align === 'center' ? x - width / 2 : x;
    var top = align === 'middle' ? y - height / 2 : y;
    left = clamp(left, 4, size.w - width - 4);
    top = clamp(top, 4, size.h - height - 4);
    ctx.fillStyle = rgba(1);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(left, top, width, height, 3); else ctx.rect(left, top, width, height);
    ctx.fill();
    ctx.fillStyle = '#0a0a0a';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(text, left + width / 2, top + height / 2 + 0.5);
  }
  function segment(x1, y1, x2, y2, horizontal) {
    if ((horizontal ? x2 - x1 : y2 - y1) <= 0) return;
    ctx.strokeStyle = rgba(1);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  // рамка-прицел ровно по краям элемента: уголки лежат внутри его прямоугольника,
  // толщина — целое число пикселей экрана, координаты привязаны к пикселям (без «мыла»)
  function brackets(x, y, w, h) {
    var d = size.dpr;
    var lw = Math.max(1, Math.round(1.5 * d)) / d;
    var x0 = Math.round(x * d) / d + lw / 2, y0 = Math.round(y * d) / d + lw / 2;
    var x1 = Math.round((x + w) * d) / d - lw / 2, y1 = Math.round((y + h) * d) / d - lw / 2;
    x = x0; y = y0; w = x1 - x0; h = y1 - y0;
    var arm = Math.min(14, w / 3, h / 3);
    ctx.strokeStyle = rgba(1);
    ctx.lineWidth = lw;
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(x, y + arm); ctx.lineTo(x, y); ctx.lineTo(x + arm, y);
    ctx.moveTo(x + w - arm, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + arm);
    ctx.moveTo(x + w, y + h - arm); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - arm, y + h);
    ctx.moveTo(x + arm, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - arm);
    ctx.stroke();
  }

  function draw() {
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    if (st.presence > 0.001) {
      ctx.globalAlpha = st.presence * S.opacity * (1 - 0.6 * st.lock.alpha);
      ctx.lineWidth = S.thickness;
      ctx.lineCap = 'round';
      ctx.setLineDash([0, S.thickness * 4]);           // пунктир из круглых точек
      // центр — в точке курсора (крестик курсора, 2 px, стоит серединой на левом/верхнем краю пикселя-точки)
      var x = Math.round(st.x * size.dpr) / size.dpr, y = Math.round(st.y * size.dpr) / size.dpr;
      if (Math.round(S.thickness * size.dpr) % 2) { x -= 0.5 / size.dpr; y -= 0.5 / size.dpr; }
      segment(0, y, x - S.gap, y, true);
      segment(x + S.gap, y, size.w, y, true);
      segment(x, 0, x, y - S.gap, false);
      segment(x, y + S.gap, x, size.h, false);
      if (S.showCoordinates && st.lock.alpha < 0.999) {
        ctx.globalAlpha = st.presence * S.tagOpacity * (1 - st.lock.alpha);
        tag(String(Math.round(st.x)), st.x, 8, 'center');
        tag(String(Math.round(st.y)), 8, st.y, 'middle');
      }
    }
    var L = st.lock;
    if (L.alpha > 0.001) {
      ctx.globalAlpha = L.alpha * S.bracketOpacity;   // рамка светлее линий
      brackets(L.x, L.y, L.w, L.h);
      ctx.globalAlpha = L.alpha * S.tagOpacity;
      if (S.showCoordinates && st.target) {
        var box = st.target.getBoundingClientRect();
        tag(Math.round(box.width) + ' × ' + Math.round(box.height), L.x + L.w / 2, L.y + L.h + 8, 'center');
      }
    }
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    raf = 0;
    if (resizePending) { resizePending = false; applyResize(); }
    var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    st.x = st.clientX - rect0().left; st.y = st.clientY - rect0().top;   // без сглаживания (smoothing 0)
    var wanted = st.inside ? 1 : 0;
    st.presence += (wanted - st.presence) * (reduce ? 1 : 1 - Math.exp(-dt / (wanted ? 0.12 : 0.25)));
    if (Math.abs(wanted - st.presence) < 0.002) st.presence = wanted;

    var rect = canvas.getBoundingClientRect();
    var L = st.lock, locked = st.inside ? st.target : null, goal;
    if (locked) {
      var b = locked.getBoundingClientRect();
      // у ссылок шапки свои поля 4 px по бокам (как в макете) — рамка ложится ровно по ним
      var pad = locked.closest('.site-header') ? 0 : PAD;
      goal = { x: b.left - rect.left - pad, y: b.top - rect.top - pad, w: b.width + pad * 2, h: b.height + pad * 2 };
    } else {
      goal = { x: st.x - 10, y: st.y - 10, w: 20, h: 20 };
    }
    // к новой цели рамка подлетает; к той же (прокрутка, сдвиг) — сразу, без отставания
    var snap = reduce || (locked && locked === st.settledOn) ? 1 : 1 - Math.exp(-dt / 0.085);
    L.x += (goal.x - L.x) * snap; L.y += (goal.y - L.y) * snap;
    L.w += (goal.w - L.w) * snap; L.h += (goal.h - L.h) * snap;
    var shown = locked ? 1 : 0;
    L.alpha += (shown - L.alpha) * (reduce ? 1 : 1 - Math.exp(-dt / (shown ? 0.08 : 0.14)));
    if (Math.abs(shown - L.alpha) < 0.002) L.alpha = shown;
    st.settledOn = locked && Math.abs(goal.w - L.w) + Math.abs(goal.h - L.h) + Math.abs(goal.x - L.x) + Math.abs(goal.y - L.y) < 0.5 ? locked : null;

    draw();
    var settling = st.presence !== wanted || L.alpha !== shown ||
      (locked && Math.abs(goal.w - L.w) + Math.abs(goal.x - L.x) + Math.abs(goal.y - L.y) > 0.1);
    if (settling) raf = requestAnimationFrame(tick);
  }
  function wake() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function rect0() { return canvas.getBoundingClientRect(); }
  function pick(el) {
    if (!(el instanceof Element)) return null;
    // data-no-crosshair — без рамки-прицела (например, табы «Фото паспорта / Видео лица»): у них своё выделение
    try { var t = el.closest(S.targetSelector); return t && !t.closest('[data-no-crosshair]') ? t : null; } catch (e) { return null; }
  }
  function off(el) { return el instanceof Element && !!el.closest('[data-crosshair-off]'); }
  function enter() {
    if (!st.seen) {
      st.seen = true;
      st.x = st.clientX - rect0().left; st.y = st.clientY - rect0().top;
      st.lock.x = st.x - 10; st.lock.y = st.y - 10; st.lock.w = 20; st.lock.h = 20;
    }
    st.inside = true;
  }
  function leave() { st.inside = false; st.target = null; wake(); }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    st.clientX = e.clientX; st.clientY = e.clientY;
    // data-crosshair-off — над областью прицел гаснет целиком (линии и рамка), например меню разделов кейса
    if (off(e.target)) { leave(); return; }
    enter();
    st.target = pick(e.target);
    wake();
  }, { passive: true });
  document.addEventListener('pointerout', function (e) { if (!e.relatedTarget) leave(); });
  window.addEventListener('blur', leave);
  window.addEventListener('scroll', function () {
    if (!st.inside) return;
    var under = document.elementFromPoint(st.clientX, st.clientY);
    if (off(under)) { leave(); return; }
    st.target = pick(under);
    wake();
  }, { capture: true, passive: true });
  window.addEventListener('resize', function () { resizePending = true; wake(); });
  if ('ResizeObserver' in window) new ResizeObserver(function () { resizePending = true; wake(); }).observe(canvas);
  wake();
})();
