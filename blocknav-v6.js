/* =====================================================================
   Навигация по блокам кейса в стиле Line Sidebar (React Bits): эффект близости курсора.
   Каждому пункту — переменная --effect (0…1): чем ближе курсор по вертикали (радиус 100 px,
   плавная кривая smoothstep), тем длиннее линия, темнее подпись и дальше она отъезжает от линии.
   Текущий раздел (класс is-current, его ставит case-edo.js при прокрутке) — всегда 1.
   Значения догоняют цель экспоненциально (постоянная 100 мс), один цикл requestAnimationFrame.
   При «уменьшить движение» — без сглаживания.
   ===================================================================== */
(function () {
  'use strict';

  var list = document.querySelector('.blocknav__list');
  if (!list) return;
  var items = [].slice.call(list.children);
  var RADIUS = 100;       // px — дальше курсор не влияет
  var TAU = 0.1;          // с — постоянная сглаживания
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var target = items.map(function () { return 0; });
  var value = items.map(function () { return 0; });
  var raf = 0, last = 0;

  function smooth(p) { return p * p * (3 - 2 * p); }

  function isCurrent(li) { var a = li.querySelector('.blocknav__item'); return !!a && a.classList.contains('is-current'); }

  function goal(i) { return Math.max(target[i], isCurrent(items[i]) ? 1 : 0); }

  function frame(now) {
    raf = 0;
    var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    last = now;
    var k = reduced ? 1 : 1 - Math.exp(-dt / TAU);
    var busy = false;
    items.forEach(function (li, i) {
      var g = goal(i);
      var v = value[i] + (g - value[i]) * k;
      if (Math.abs(g - v) < 0.0015) v = g; else busy = true;
      if (v !== value[i]) { value[i] = v; li.style.setProperty('--effect', v.toFixed(4)); }
    });
    if (busy) raf = requestAnimationFrame(frame); else last = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }

  list.addEventListener('pointermove', function (e) {
    var y = e.clientY;
    items.forEach(function (li, i) {
      var r = li.getBoundingClientRect();
      var d = Math.abs(y - (r.top + r.height / 2));
      target[i] = smooth(Math.max(0, 1 - d / RADIUS));
    });
    wake();
  });
  list.addEventListener('pointerleave', function () { target = target.map(function () { return 0; }); wake(); });

  // текущий раздел меняется при прокрутке — следим за классом is-current
  new MutationObserver(wake).observe(list, { subtree: true, attributes: true, attributeFilter: ['class'] });

  wake();
})();
