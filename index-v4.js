/* ==========================================================================
   Главная v4: светлые линии-продолжения указателя.
   Указатель — крестик (cursor-cross.svg); от него через всю страницу идут
   тонкие светлые линии, как линии сетки в макете. Только для мыши:
   на сенсорных экранах линий нет. Пока мышь не двигалась или ушла
   за окно — линии скрыты.
   Общая логика страницы (линейка, scramble, появление строк, цвет на
   сенсорных экранах) — в index-v3.js.
   ========================================================================== */
(function () {
  'use strict';

  var guides = document.querySelector('.guides');
  if (!guides || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  var v = guides.querySelector('.guides__v'), h = guides.querySelector('.guides__h');
  var x = 0, y = 0, queued = false;

  function paint() {
    queued = false;
    v.style.transform = 'translateX(' + x + 'px)';
    h.style.transform = 'translateY(' + y + 'px)';
  }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX; y = e.clientY;
    guides.classList.add('is-on');
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  }, { passive: true });

  document.documentElement.addEventListener('pointerleave', function () { guides.classList.remove('is-on'); });
  window.addEventListener('blur', function () { guides.classList.remove('is-on'); });
})();
