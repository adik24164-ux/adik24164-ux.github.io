/* =====================================================================
   v6: появление контента при прокрутке.
   Барельеф и облако с каруселью появляются своими эффектами (stipple-fx-v6.js, orbit-v6.js);
   здесь — всё остальное: заголовки разделов, плитки, карточки опыта, заголовок в эллипсе, подвал.
   Элемент проявляется и поднимается на 24 px (0,8 с, мягкое торможение, как у карусели);
   соседи в одном ряду — друг за другом через 90 мс. Срабатывает один раз.
   Без JS и при «уменьшить движение» всё видно сразу.
   ===================================================================== */
(function () {
  'use strict';

  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // группы: элементы одной группы с общим родителем идут лесенкой
  var GROUPS = [
    '.section__title',
    '.tiles > .tile',
    '.tiles__row > .tile',
    '.exp__card',
    '.orbit__title',
    '.site-footer__row'
  ];
  var STEP = 90;   // мс между соседями

  var els = [];
  GROUPS.forEach(function (sel) {
    document.querySelectorAll(sel).forEach(function (el) {
      if (els.indexOf(el) !== -1) return;
      // номер среди соседей той же группы — для лесенки
      var sibs = [].filter.call(el.parentNode.children, function (s) { return s.matches(sel); });
      el.style.setProperty('--reveal-delay', (sibs.indexOf(el) * STEP) + 'ms');
      el.classList.add('reveal');
      els.push(el);
    });
  });

  document.documentElement.classList.add('has-reveal');

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-revealed');
      io.unobserve(e.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

  els.forEach(function (el) { io.observe(el); });
})();
