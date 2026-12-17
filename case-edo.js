/* ==========================================================================
   Кейс ЭДО: «Было / Стало» (табы + парные подсказки), видео «Как было»,
   навигация по блокам (текущий раздел).
   Общее для страниц (линейка, линии указателя) — index-v3.js и index-v4.js.
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- «Было / Стало» ----------
     Два слайда (паспорт, лицо) переключаются табами. У каждого бабла есть
     номер пары: по нажатию открываются обе подсказки пары — «было» слева
     и «стало» справа — и подсвечиваются оба бабла; предыдущая пара
     закрывается. По умолчанию на каждом слайде открыта первая (верхняя)
     пара — data-default-pair. */
  var ba = document.querySelector('[data-ba]');
  if (ba) {
    var tabs = Array.prototype.slice.call(ba.querySelectorAll('.ba__tab'));
    var slides = Array.prototype.slice.call(ba.querySelectorAll('.ba__slide'));
    // десктоп — подсказки стоят по бокам абсолютно (так решает CSS по ширине страницы)
    var desktop = { get matches() { var h = ba.querySelector('.hint'); return !!h && getComputedStyle(h).position === 'absolute'; } };

    // подсказка встаёт на уровне своего бабла (только на десктопе, где подсказки по бокам)
    function place(slide, pair) {
      if (!desktop.matches) return;
      slide.querySelectorAll('.ba__hints').forEach(function (col, i) {
        var hint = col.querySelector('.hint[data-pair="' + pair + '"]');
        // бабл того же телефона: колонка «было» ↔ первый телефон, «стало» ↔ второй
        var phone = slide.querySelectorAll('.phone')[i];
        var bubble = phone && phone.querySelector('.bubble[data-pair="' + pair + '"]');
        if (!hint || !bubble) return;
        var colTop = col.getBoundingClientRect().top;
        var b = bubble.getBoundingClientRect();
        var top = b.top + b.height / 2 - colTop - 24;               // заголовок подсказки — на уровне бабла
        var max = col.offsetHeight - hint.offsetHeight;
        hint.style.setProperty('--top', Math.max(0, Math.min(top, max)) + 'px');
      });
    }

    function open(slide, pair) {
      slide.dataset.open = pair || '';
      slide.querySelectorAll('.hint').forEach(function (h) { h.classList.toggle('is-open', h.dataset.pair === pair); });
      slide.querySelectorAll('.bubble').forEach(function (b) { b.setAttribute('aria-expanded', String(b.dataset.pair === pair)); });
      if (pair) place(slide, pair);
    }

    // колонки подсказок по высоте — как телефоны, чтобы было куда ставить подсказку
    function sizeCols() {
      slides.forEach(function (s) {
        var ph = s.querySelector('.ba__phones');
        s.querySelectorAll('.ba__hints').forEach(function (c) { c.style.height = desktop.matches && ph ? ph.offsetHeight + 'px' : ''; });
        if (s.dataset.open) place(s, s.dataset.open);
      });
    }

    ba.addEventListener('click', function (e) {
      var b = e.target.closest('.bubble');
      if (!b) return;
      var slide = b.closest('.ba__slide');
      ba.classList.add('is-touched');                                // пульс больше не нужен
      open(slide, slide.dataset.open === b.dataset.pair ? '' : b.dataset.pair);
    });

    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) tab.focus();
      sizeCols();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (e) {
        var k = e.key, n = null;
        if (k === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        else if (k === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (k === 'Home') n = tabs[0];
        else if (k === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });

    slides.forEach(function (s) { open(s, s.dataset.defaultPair || ''); });
    window.addEventListener('load', sizeCols);
    window.addEventListener('resize', sizeCols);
    ba.querySelectorAll('img').forEach(function (img) { if (!img.complete) img.addEventListener('load', sizeCols); });
    sizeCols();
  }

  /* ---------- видео «Как было до изменений» ---------- */
  var cover = document.querySelector('[data-video]');
  var modal = document.querySelector('.video-modal');
  if (cover && modal && typeof modal.showModal === 'function') {
    var video = modal.querySelector('video');
    cover.addEventListener('click', function () {
      if (!video.getAttribute('src')) video.src = cover.dataset.video;
      modal.showModal();
      var p = video.play(); if (p && p.catch) p.catch(function () {});
    });
    modal.querySelector('.video-modal__close').addEventListener('click', function () { modal.close(); });
    modal.addEventListener('click', function (e) { if (e.target === modal) modal.close(); }); // клик по фону
    modal.addEventListener('close', function () { video.pause(); });
  } else if (cover) {
    cover.addEventListener('click', function () { window.open(cover.dataset.video, '_blank', 'noopener'); });
  }

  /* ---------- UJM в полном размере: окно поверх страницы ----------
     Закрыть — крестик, Esc или клик мимо картинки. Без JS ссылка просто
     открывает картинку. */
  var zoomLink = document.querySelector('[data-zoom]');
  var zoom = document.querySelector('.zoom-modal');
  if (zoomLink && zoom && typeof zoom.showModal === 'function') {
    var zimg = zoom.querySelector('.zoom-modal__img');
    var scroller = zoom.querySelector('.zoom-modal__scroll');
    function preload() { if (!zimg.getAttribute('src')) zimg.src = zoomLink.getAttribute('href'); }
    zoomLink.addEventListener('pointerenter', preload);   // начинаем грузить ещё до клика
    zoomLink.addEventListener('focus', preload);
    zoomLink.addEventListener('click', function (e) {
      e.preventDefault();
      preload();
      zoom.showModal();
      scroller.scrollLeft = 0;
      document.documentElement.classList.add('is-modal');
    });
    zoom.querySelector('.zoom-modal__close').addEventListener('click', function () { zoom.close(); });
    zoom.addEventListener('click', function (e) { if (e.target === zoom || e.target === scroller) zoom.close(); });
    zoom.addEventListener('close', function () { document.documentElement.classList.remove('is-modal'); zoomLink.focus(); });
  }

  /* ---------- навигация по блокам: текущий раздел ---------- */
  var links = Array.prototype.slice.call(document.querySelectorAll('.blocknav__item'));
  if (links.length) {
    var secs = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });
    var ticking = false;
    function current() {
      ticking = false;
      var line = window.innerHeight * 0.35, idx = 0;
      secs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top <= line) idx = i; });
      links.forEach(function (a, i) {
        a.classList.toggle('is-current', i === idx);
        if (i === idx) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(current); } }, { passive: true });
    window.addEventListener('resize', current);
    current();
  }
})();
