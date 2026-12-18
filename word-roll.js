/* =====================================================================
   Word roll — смена первого слова заголовка «Product designer» ↔ «UX/UI designer».

   Перенос компонента designbookmark.com/motion/word-roll (чистый JS, без
   зависимостей). Пружины — те же, что в оригинале (shared/motion.js + roll.js):
     буква:   жёсткость 420, затухание 26 (1 — под слотом, 0 — на месте, -1 — над ним);
     ширина:  жёсткость 320, затухание 30 — «designer» плавно сдвигается за словом.
   Старое слово уезжает вверх по буквам (шаг 0,022 с), новое приезжает снизу
   (через 0,06 с, шаг 0,028 с). Слово меняется каждые 2,4 с.

   Разметка: <span class="roll" data-roll="Product;UX/UI">
               <span class="roll__slot"><span class="roll__word">Product</span></span>
               <span class="roll__lead">designer</span></span>
   При «уменьшить движение» слова сменяются без анимации.
   ===================================================================== */
(function () {
  var roll = document.querySelector('[data-roll]');
  if (!roll) return;
  var slot = roll.querySelector('.roll__slot');
  var WORDS = roll.getAttribute('data-roll').split(';');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- мини-движок пружин (как Motion в shared/motion.js) ---------- */
  function S(x, k, c) { return { x: x, v: 0, t: x, k: k, c: c }; }
  function step(s, dt) { var a = -s.k * (s.x - s.t) - s.c * s.v; s.v += a * dt; s.x += s.v * dt; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  // таймеры в «времени симуляции»: идут вместе с кадрами, на скрытой вкладке стоят
  var timers = [];
  function after(sec, fn) { var t = { t: sec, fn: fn }; timers.push(t); return t; }
  function cancel(t) { var i = timers.indexOf(t); if (i > -1) timers.splice(i, 1); }

  /* ---------- сам эффект ---------- */
  var width = S(0, 320, 30);
  var live = [], i = 0, timer = null;

  function make(word) {
    var el = document.createElement('span');
    el.className = 'roll__word';
    var letters = Array.from(word).map(function (ch) {
      var l = document.createElement('span');
      l.className = 'roll__ch';
      l.textContent = ch;
      el.appendChild(l);
      return { el: l, s: S(1, 420, 26) };
    });
    slot.appendChild(el);
    return { el: el, letters: letters, out: false };
  }

  function show(word, first) {
    live.forEach(function (w) {
      if (w.out) return;
      w.out = true;
      if (reduce) { w.el.remove(); return; }
      w.letters.forEach(function (l, k) { after(k * 0.022, function () { l.s.t = -1; }); });
      after(1, function () { w.el.remove(); live = live.filter(function (x) { return x !== w; }); });
    });
    if (reduce) live = live.filter(function (w) { return !w.out; });
    var w = make(word);
    w.letters.forEach(function (l, k) {
      if (first || reduce) { l.s.x = l.s.t = 0; }
      else after(0.06 + k * 0.028, function () { l.s.t = 0; });
    });
    live.push(w);
    width.t = w.el.offsetWidth;
    if (first || reduce) width.x = width.t;
  }

  function schedule() { if (timer) cancel(timer); timer = after(2.4, next); }
  function next() { i = (i + 1) % WORDS.length; show(WORDS[i]); schedule(); }

  // заменяем статичное слово из разметки на «живое»
  slot.textContent = '';
  roll.classList.add('is-live');
  show(WORDS[0], true);
  schedule();
  // первая ширина могла быть измерена в запасном шрифте — уточняем после загрузки Lato
  if (document.fonts) document.fonts.ready.then(function () {
    var w = live[live.length - 1];
    width.t = w.el.offsetWidth; width.x = width.t;
  });

  function render() {
    slot.style.width = width.x + 'px';
    live.forEach(function (w) {
      w.letters.forEach(function (l) {
        var y = l.s.x;
        l.el.style.transform = 'translateY(' + (y * 105) + '%)';
        l.el.style.opacity = clamp(1 - Math.abs(y) * 0.9, 0, 1);
      });
    });
  }

  var last = performance.now();
  function loop(now) {
    var dt = Math.min((now - last) / 1000, 1 / 30); last = now;
    for (var j = timers.length - 1; j >= 0; j--) {
      if ((timers[j].t -= dt) <= 0) timers.splice(j, 1)[0].fn();
    }
    for (var k = 0; k < 4; k++) {                 // 4 подшага — как в оригинале
      step(width, dt / 4);
      live.forEach(function (w) { w.letters.forEach(function (l) { step(l.s, dt / 4); }); });
    }
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
