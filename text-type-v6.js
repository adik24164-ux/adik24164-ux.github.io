/* =====================================================================
   v6: печатающийся текст в заголовке героя — «PRODUCT» ⇄ «UX/UI» DESIGNER.
   Ванильный перенос компонента TextType из React Bits (без React и gsap):
   – слово стирается по букве (backspace) и набирается заново, буквы проявляются (fade);
   – иногда «промахивается» соседней клавишей, замечает и исправляет (mistakes);
   – курсор-черта плавно едет за кареткой, мигает только в паузах.
   Разметка: <span class="text-type" data-words="Product|UX/UI"> внутри h1.
   При «уменьшить движение» слова меняются целиком, без набора.
   ===================================================================== */
(function () {
  'use strict';

  var NEIGHBORS = {
    a: 'qwsz', b: 'vghn', c: 'xdfv', d: 'serfcx', e: 'wsdr', f: 'drtgvc', g: 'ftyhbv',
    h: 'gyujnb', i: 'ujko', j: 'huikmn', k: 'jiolm', l: 'kop', m: 'njk', n: 'bhjm',
    o: 'iklp', p: 'ol', q: 'wa', r: 'edft', s: 'awedxz', t: 'rfgy', u: 'yhji', v: 'cfgb',
    w: 'qase', x: 'zsdc', y: 'tghu', z: 'asx'
  };
  function typoFor(ch) {
    var keys = NEIGHBORS[ch.toLowerCase()];
    if (!keys) return null;
    var pick = keys[Math.floor(Math.random() * keys.length)];
    return ch === ch.toLowerCase() ? pick : pick.toUpperCase();
  }

  // настройки как в примере React Bits
  var OPT = {
    typingSpeed: 75,
    deletingSpeed: 50,
    pauseDuration: 2600,   // сколько слово стоит набранным
    firstPause: 3200,      // «PRODUCT» уже на месте при загрузке — сначала даём его прочитать
    mistakes: 0.2
  };

  document.querySelectorAll('.text-type[data-words]').forEach(init);

  function init(root) {
    var words = root.getAttribute('data-words').split('|');
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var content = document.createElement('span');
    content.className = 'text-type__content';
    content.setAttribute('aria-hidden', 'true');
    var caret = document.createElement('span');
    caret.className = 'text-type__caret';
    var cursor = document.createElement('span');
    cursor.className = 'text-type__cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<span class="text-type__blink"></span>';

    root.textContent = '';
    root.appendChild(content);
    root.appendChild(caret);
    root.appendChild(cursor);

    var index = 0;
    var chars = [];          // span-ы набранных букв (включая ошибочные)
    var typing = false;
    var last = null;

    function addChar(ch) {
      var s = document.createElement('span');
      s.className = 'text-type__char';
      s.textContent = ch;
      content.appendChild(s);
      chars.push(s);
      place();
    }
    function removeChar() {
      var s = chars.pop();
      if (s) s.remove();
      place();
    }
    function setWord(w) {
      content.textContent = '';
      chars = [];
      Array.from(w).forEach(function (ch) {
        var s = document.createElement('span');
        s.className = 'text-type__char is-static';
        s.textContent = ch;
        content.appendChild(s);
        chars.push(s);
      });
      place(true);
    }

    // курсор едет к каретке; на первом шаге и при перескоке строки — без анимации
    function place(instant) {
      var x = caret.offsetLeft, y = caret.offsetTop;
      if (last && Math.abs(last.x - x) < 0.5 && Math.abs(last.y - y) < 0.5) return;
      cursor.classList.toggle('is-instant', !!instant || !last || reduced);
      cursor.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      last = { x: x, y: y };
    }
    function setTyping(on) {
      typing = on;
      root.classList.toggle('is-typing', on);
    }

    var timer;
    function wait(ms, fn) { timer = setTimeout(fn, ms); }

    function typeWord(w, done) {
      var letters = Array.from(w), i = 0, lastTypo = -1;
      setTyping(true);
      (function step() {
        if (i >= letters.length) { setTyping(false); return done(); }
        var wrong = i > 0 && lastTypo !== i ? typoFor(letters[i]) : null;
        if (wrong && Math.random() < OPT.mistakes * 0.16) {
          // промах: лишняя буква (иногда ещё и следующая), пауза «заметила», стирание
          lastTypo = i;
          var plan = [wrong];
          var follow = letters[i + 1];
          if (follow && follow.trim() && Math.random() < 0.4) plan.push(follow);
          var k = 0;
          (function typoStep() {
            if (k < plan.length) {
              wait(OPT.typingSpeed, function () { addChar(plan[k++]); typoStep(); });
            } else {
              wait(260 + Math.random() * 320, function fix() {
                if (k-- > 0) { removeChar(); wait(Math.max(45, OPT.deletingSpeed), fix); }
                else wait(90 + Math.random() * 140, step);
              });
            }
          })();
          return;
        }
        wait(OPT.typingSpeed, function () { addChar(letters[i++]); step(); });
      })();
    }
    function eraseWord(done) {
      setTyping(true);
      (function step() {
        if (!chars.length) { setTyping(false); return done(); }
        wait(OPT.deletingSpeed, function () { removeChar(); step(); });
      })();
    }

    function cycle() {
      wait(OPT.pauseDuration, function () {
        if (reduced) {
          index = (index + 1) % words.length;
          setWord(words[index]);
          return cycle();
        }
        eraseWord(function () {
          index = (index + 1) % words.length;
          wait(180, function () { typeWord(words[index], cycle); });
        });
      });
    }

    setWord(words[0]);
    // шрифт Oswald догружается — каретка сдвигается, курсор ставим заново без анимации
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { last = null; place(true); });
    window.addEventListener('resize', function () { last = null; place(true); });

    // набор идёт, только пока заголовок виден
    var started = false;
    function go() { if (started) return; started = true; wait(OPT.firstPause - OPT.pauseDuration, cycle); }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { if (es[0].isIntersecting) go(); }).observe(root);
    } else go();
  }
})();
