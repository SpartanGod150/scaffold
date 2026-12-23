/* The cards of toast.html. Each stays LIFE ms; the mouse on any of them, or a locked / dark screen, stops the clock. */
(function () {
  var LIFE = 6000, MAX = 4, list = document.getElementById('list'), B = window.ToastBridge, hover = false, held = false, cards = [];
  function size() { B.size(cards.length ? Math.ceil(list.getBoundingClientRect().height) : 0); }
  function drop(c, now) {
    var i = cards.indexOf(c); if (i < 0) return; cards.splice(i, 1);
    if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) { c.el.remove(); return size(); }
    c.el.classList.add('out'); setTimeout(function () { c.el.remove(); size(); }, 190);
  }
  B.onAdd(function (t) {
    var el = document.createElement('div'), im = document.createElement('img'), x = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'), k = document.createElement('button');
    el.className = 't'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', t.title); im.src = 'assets/icon.png'; im.alt = ''; x.className = 'x'; b.textContent = t.title; s.textContent = t.body || ''; k.type = 'button'; k.textContent = '✕'; k.setAttribute('aria-label', 'Dismiss');
    x.append(b, s); el.append(im, x, k); list.prepend(el);
    var c = { el: el, left: LIFE }; cards.unshift(c);
    k.addEventListener('click', function (e) { e.stopPropagation(); drop(c); });
    el.addEventListener('click', function () { drop(c, true); B.open(); });
    while (cards.length > MAX) drop(cards[cards.length - 1], true);
    size();
  });
  B.onHold(function (on) { held = on; });
  document.addEventListener('mousemove', function (e) { hover = !!(e.target.closest && e.target.closest('.t')); });
  document.addEventListener('mouseleave', function () { hover = false; });
  setInterval(function () { if (hover || held) return; cards.slice().forEach(function (c) { c.left -= 200; if (c.left <= 0) drop(c); }); }, 200);
  window.ToastTest = { cards: cards };
})();
