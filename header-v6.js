/* v6: шапка прозрачная на старте; при прокрутке вниз под ней постепенно
   проявляется белая подложка (за первые 160 px), при возврате наверх — исчезает. */
(function () {
  'use strict';
  var header = document.querySelector('.site-header');
  if (!header) return;
  var RANGE = 160, last = -1, ticking = false;
  function update() {
    ticking = false;
    var v = Math.min(1, Math.max(0, (window.scrollY || 0) / RANGE));
    v = v * v * (3 - 2 * v);                                // мягкие начало и конец
    var s = v.toFixed(3);
    if (s !== last) { last = s; header.style.setProperty('--hdr-bg', s); }
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();
