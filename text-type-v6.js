/* =====================================================================
   v6: печатающийся текст в заголовке героя — «PRODUCT» ⇄ «UX/UI» DESIGNER.
   По мотивам TextType из React Bits, но без скачков: слово не прибавляется и не
   убавляется по букве, а непрерывно открывается и закрывается «шторкой» с мягким краем.
   – окно слова плавно меняет ширину (rAF, мягкие разгон и торможение), поэтому
     центрированный заголовок и DESIGNER съезжают непрерывно, без рывков на каждую букву;
   – курсор «_» стоит сразу за окном и едет вместе с его краем, мигает только в паузах;
   – скорость как у набора: ~85 мс на букву, стирание ~60 мс на букву.
   Разметка: <span class="text-type" data-words="Product|UX/UI"> внутри h1.
   При «уменьшить движение» слова меняются целиком, без анимации.
   ===================================================================== */
(function () {
  'use strict';

  var OPT = {
    typePerChar: 85,       // мс на букву при наборе
    erasePerChar: 60,      // мс на букву при стирании
    pauseDuration: 2600,   // сколько слово стоит набранным
    firstPause: 3200,      // «PRODUCT» уже на месте при загрузке — сначала даём его прочитать
    gap: 220,              // пауза между стиранием и набором
    collapse: 320,         // слово стёрто: курсор и пробел схлопываются, DESIGNER встаёт по центру
    empty: 700             // сколько DESIGNER стоит один по центру
  };

  document.querySelectorAll('.text-type[data-words]').forEach(init);

  function init(root) {
    var words = root.getAttribute('data-words').split('|');
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // [окно слова (ширина анимируется, лишнее обрезается) > слово] [курсор «_» в потоке]
    var content = document.createElement('span');
    content.className = 'text-type__content';
    content.setAttribute('aria-hidden', 'true');
    var inner = document.createElement('span');
    inner.className = 'text-type__inner';
    content.appendChild(inner);
    var cursor = document.createElement('span');
    cursor.className = 'text-type__cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<span class="text-type__blink"></span>';
    // пробел до следующего слова переносим внутрь: им тоже можно плавно схлопнуть
    var gapEl = document.createElement('span');
    gapEl.className = 'text-type__gap';
    var next = root.nextSibling;
    if (next && next.nodeType === 3 && /^\s/.test(next.nodeValue)) next.nodeValue = next.nodeValue.replace(/^\s/, '');
    root.textContent = '';
    root.appendChild(content);
    root.appendChild(cursor);
    root.appendChild(gapEl);

    var index = 0, anim = 0, timer = 0;

    function full() { return inner.offsetWidth; }
    function setWidth(px) { content.style.width = px.toFixed(2) + 'px'; }
    function setWord(w) { inner.textContent = w; }
    function setTyping(on) { root.classList.toggle('is-typing', on); }

    // плавно меняет ширину окна от from до to за dur мс (мягкие края, середина — ровно)
    var EASE = {
      inOut: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
      // стирание: мягкий старт и без торможения в конце — курсор подхватывает движение без паузы
      in: function (t) { return t * t * (1.6 - 0.6 * t); }
    };
    function tween(from, to, dur, done, kind) {
      cancelAnimationFrame(anim);
      var t0 = 0, ease = EASE[kind || 'inOut'];
      (function step(now) {
        if (!t0) t0 = now;
        var t = Math.min(1, (now - t0) / dur);
        setWidth(from + (to - from) * ease(t));
        if (t < 1) anim = requestAnimationFrame(step);
        else { anim = 0; done(); }
      })(performance.now());
    }
    function wait(ms, fn) { clearTimeout(timer); timer = setTimeout(fn, ms); }

    function erase(done) {
      var n = Array.from(words[index]).length;
      setTyping(true);
      tween(full(), 0, n * OPT.erasePerChar, function () { setTyping(false); done(); }, 'in');
    }
    function type(done) {
      var n = Array.from(words[index]).length;
      setTyping(true);
      tween(0, full(), n * OPT.typePerChar, function () { setTyping(false); done(); });
    }

    function cycle() {
      wait(OPT.pauseDuration, function () {
        if (reduced) {
          index = (index + 1) % words.length;
          setWord(words[index]);
          setWidth(full());
          return cycle();
        }
        erase(function () {
          index = (index + 1) % words.length;
          setWord(words[index]);
          setWidth(0);
          // пусто: курсор и пробел плавно схлопываются — DESIGNER встаёт по центру;
          // перед набором так же плавно возвращаются
          root.classList.add('is-empty');       // сразу вслед за последней буквой, без паузы
          wait(OPT.collapse + OPT.empty, function () {
            root.classList.remove('is-empty');
            wait(OPT.collapse + OPT.gap, function () { type(cycle); });
          });
        });
      });
    }

    setWord(words[0]);
    setWidth(full());
    // шрифт Oswald догружается / меняется размер окна — подгоняем ширину, если сейчас не анимация
    function refit() { if (!anim && !root.classList.contains('is-typing') && content.style.width !== '0.00px') setWidth(full()); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
    window.addEventListener('resize', refit);

    // набор идёт, только пока заголовок виден
    var started = false;
    function go() { if (started) return; started = true; wait(OPT.firstPause - OPT.pauseDuration, cycle); }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { if (es[0].isIntersecting) go(); }).observe(root);
    } else go();
  }
})();
