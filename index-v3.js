/* ==========================================================================
   Главная v3: линейка-шкала и цвет картинок на сенсорных экранах.
   (Живой портрет — отдельный stipple-portrait.js, тот же, что в v2.)
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- линейка: классическая шкала без цифр, как в макете ----------
     Штрихи идут от левого края с отступом 4 px: короткий 6 px — каждая 1/5
     строки, средний 11 px — каждая строка (27.5 px макета), длинный 16 px —
     каждые 5 строк. Шаг и начало шкалы задаёт CSS (--start, --step): их
     меряем по двум невидимым меткам, сами штрихи рисуем одним SVG-путём
     с целыми координатами, чтобы линии были чёткими. */
  var ruler = document.querySelector('.ruler');
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var OFF = 4, LONG = 16, MID = 11, SHORT = 6;
  var lastKey = '';

  function probe(i) {
    var s = document.createElement('span');
    s.className = 'ruler__probe';
    s.style.setProperty('--i', i);
    ruler.appendChild(s);
    return s;
  }

  function fillRuler() {
    if (!ruler || !ruler.offsetHeight) return;
    var probes = ruler.querySelectorAll('.ruler__probe');
    var a = probes[0] || probe(0), b = probes[1] || probe(1);
    var start = a.offsetTop, step = Math.max(1, b.offsetTop - a.offsetTop);
    var H = ruler.offsetHeight, W = ruler.offsetWidth;
    // Рисуем в физических пикселях экрана: при масштабе 125 % / 150 % линия
    // в 1 CSS-px = 1,25 / 1,5 пикселя и округляется то в 1, то в 2 — штрихи
    // «гуляют» по толщине. Здесь у каждого штриха одна и та же целая толщина.
    var dpr = window.devicePixelRatio || 1;
    var key = [start, step, H, W, dpr].join('|');
    if (key === lastKey) return;
    lastKey = key;

    var T = Math.max(1, Math.round(dpr)); // толщина штриха, физ. px
    var x0 = Math.round(OFF * dpr);
    var y1 = start + 12 * step / 137.5;  // центр бывшей цифры «1» (80 + 12 px макета)
    var sub = step / 25;                  // 5 строк × 5 делений
    var d = '';
    for (var k = Math.ceil(-y1 / sub); ; k++) {
      var y = y1 + k * sub;
      if (y > H) break;
      var len = k % 25 === 0 ? LONG : (k % 5 === 0 ? MID : SHORT);
      var yy = Math.round(y * dpr - T / 2);
      var x1 = Math.round((OFF + len) * dpr);
      d += 'M' + x0 + ' ' + yy + 'H' + x1 + 'V' + (yy + T) + 'H' + x0 + 'Z';
    }

    var svg = ruler.querySelector('svg');
    if (!svg) {
      svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'ruler__ticks');
      svg.setAttribute('aria-hidden', 'true');
      svg.appendChild(document.createElementNS(SVG_NS, 'path'));
      ruler.appendChild(svg);
    }
    // размер в CSS-px = ровно целое число физических пикселей, без растяжения
    svg.setAttribute('width', Math.round(W * dpr) / dpr);
    svg.setAttribute('height', Math.round(H * dpr) / dpr);
    svg.setAttribute('viewBox', '0 0 ' + Math.round(W * dpr) + ' ' + Math.round(H * dpr));
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.firstChild.setAttribute('d', d);
  }

  if (ruler) {
    fillRuler();
    if ('ResizeObserver' in window) new ResizeObserver(fillRuler).observe(ruler);
    window.addEventListener('resize', fillRuler); // в т. ч. масштаб браузера (меняет devicePixelRatio)
    window.addEventListener('load', fillRuler);
  }

  /* ---------- сенсорные экраны: наведения нет, поэтому карточка
     становится цветной, когда проходит через середину экрана ---------- */
  if (window.matchMedia('(hover: none)').matches && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { e.target.classList.toggle('is-colored', e.isIntersecting); });
    }, { rootMargin: '-35% 0px -35% 0px' });
    document.querySelectorAll('.card, .concept, .hero__video').forEach(function (el) { io.observe(el); });
  }

  /* ---------- заголовок первого экрана: эффект scramble ----------
     «Product designer» ↔ «UX/UI designer». Каждая буква перебирает случайные
     знаки и встаёт на место слева направо, с небольшим разбросом; лишние буквы
     старой фразы рассыпаются. Пауза между сменами — 2.6 с, наведение —
     расшифровать заново. Фразы — в data-scramble: «;» между фразами, «|» — перенос строки. */
  var sc = document.querySelector('[data-scramble]');
  if (sc && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var PHRASES = sc.getAttribute('data-scramble').split(';').map(function (p) { return p.replace(/\|/g, '\n'); });
    var GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#%&*+=/<>';
    var HOLD = 2.6, FLICKER = 0.055;
    var cells = [], clock = 0, idx = 0, running = false, hold = HOLD, last = 0;

    sc.textContent = '';
    var caret = document.createElement('span');
    caret.className = 'scramble__caret';
    sc.appendChild(caret);

    function glyph() { return GLYPHS[(Math.random() * GLYPHS.length) | 0]; }

    // перенос строки — <br>, буква — <span>
    function makeCell(ch) {
      var el = document.createElement(ch === '\n' ? 'br' : 'span');
      if (ch !== '\n') el.className = 'c';
      sc.insertBefore(el, caret);
      return { el: el, br: ch === '\n' };
    }

    function decode(text) {
      // ячейки пересобираются, если меняется место переноса строки
      var n = Math.max(text.length, cells.length);
      for (var i = 0; i < n; i++) {
        var want = text[i] === '\n';
        if (i < cells.length && cells[i].br !== want) {
          var fresh = makeCell(want ? '\n' : 'x');
          sc.replaceChild(fresh.el, cells[i].el);
          if (!want) fresh.el.textContent = glyph();
          cells[i] = fresh;
        } else if (i >= cells.length) {
          cells.push(makeCell(want ? '\n' : 'x'));
        }
      }
      cells.forEach(function (c, i) {
        c.to = text[i] === undefined ? '' : text[i];
        c.at = clock + 0.18 + i * 0.035 + Math.random() * 0.28;   // когда буква встанет на место
        c.tick = 0;
        c.done = false;
        if (!c.br) c.el.classList.remove('ok');
      });
      running = true;
    }

    function frame(now) {
      var dt = Math.min((now - last) / 1000 || 0, 1 / 30); last = now;
      clock += dt;
      if (!running && (hold -= dt) <= 0) { idx = (idx + 1) % PHRASES.length; decode(PHRASES[idx]); }
      if (running) {
        var left = 0;
        cells.forEach(function (c) {
          if (c.done) return;
          if (c.br) { c.done = true; if (c.to === '') c.el.remove(); return; }
          if (clock >= c.at) {
            c.done = true;
            if (c.to === '') c.el.remove();
            else { c.el.textContent = c.to; c.el.classList.add('ok'); }
          } else {
            left++;
            if (c.to === ' ') { c.el.textContent = ' '; c.el.classList.add('ok'); }
            else if (clock >= c.tick) { c.el.textContent = glyph(); c.tick = clock + FLICKER; }
          }
        });
        if (!left) {
          cells = cells.filter(function (c) { return c.to !== ''; });
          running = false; hold = HOLD;
        }
      }
      caret.style.opacity = running || (clock * 1.8) % 2 < 1 ? 1 : 0;
      requestAnimationFrame(frame);
    }

    sc.closest('h1').addEventListener('pointerenter', function () { if (!running) decode(PHRASES[idx]); });
    decode(PHRASES[0]);
    requestAnimationFrame(function (t) { last = t; frame(t); });
  }

  /* ---------- построчное появление текста (data-split-lines) ----------
     Как splitText({ lines: { wrap: 'clip' } }) в anime.js: абзац делится на
     строки так, как они легли в вёрстке; каждая строка в маске выезжает снизу,
     по очереди с шагом 200 мс. Играет один раз, когда абзац виден.
     При изменении ширины строки пересобираются (уже без анимации). */
  var splitEls = document.querySelectorAll('[data-split-lines]');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (splitEls.length && !reducedMotion) {
    splitEls.forEach(function (el) {
      var source = el.innerHTML;            // исходный текст с &nbsp; — для пересборки
      var lastWidth = 0;

      function split() {
        el.innerHTML = source;
        // слова: делим только по обычным пробелам, неразрывные остаются внутри слова
        var words = el.textContent.split(/ +/).filter(Boolean);
        el.textContent = '';
        var spans = words.map(function (w, i) {
          var s = document.createElement('span');
          s.textContent = w + (i < words.length - 1 ? ' ' : '');
          el.appendChild(s);
          return s;
        });
        // группируем слова по строкам по их вертикальному положению
        var lines = [], top = null;
        spans.forEach(function (s) {
          var t = s.offsetTop;
          if (top === null || Math.abs(t - top) > 2) { lines.push([]); top = t; }
          lines[lines.length - 1].push(s.textContent);
        });
        el.textContent = '';
        // абзацы внутри [data-split-group] идут одной очередью: строки нумеруются
        // сквозь все абзацы группы, а не с нуля в каждом
        el._lines = lines.length;
        var off = 0, group = el.closest('[data-split-group]');
        if (group) {
          var members = group.querySelectorAll('[data-split-lines]');
          for (var m = 0; m < members.length && members[m] !== el; m++) off += members[m]._lines || 0;
        }
        lines.forEach(function (ws, i) {
          var line = document.createElement('span');
          line.className = 'split-line';
          var inner = document.createElement('span');
          inner.className = 'split-line__in';
          inner.style.setProperty('--i', off + i);
          inner.textContent = ws.join('').replace(/ $/, '');
          line.appendChild(inner);
          el.appendChild(line);
        });
        lastWidth = el.clientWidth;
      }

      function play() {
        // кадр, чтобы стартовое положение строк успело отрисоваться
        requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('is-in'); }); });
      }

      var ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
      ready.then(function () {
        split();
        if ('IntersectionObserver' in window) {
          var io = new IntersectionObserver(function (es) {
            if (es[0].isIntersecting) { play(); io.disconnect(); }
          }, { threshold: 0.2 });
          // у группы общий триггер — весь блок, чтобы абзацы стартовали вместе
          io.observe(el.closest('[data-split-group]') || el);
        } else play();
      });

      var t;
      window.addEventListener('resize', function () {
        clearTimeout(t);
        t = setTimeout(function () {
          if (el.clientWidth === lastWidth) return;
          var shown = el.classList.contains('is-in');
          el.classList.add('is-static');
          split();
          if (shown) el.classList.add('is-in');
          requestAnimationFrame(function () { el.classList.remove('is-static'); });
        }, 150);
      });
    });
  }
})();
