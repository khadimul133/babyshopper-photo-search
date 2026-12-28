(function () {
  var C = window.PhotoSearchCfg || {};
  if (!C.endpoint || window.__photoSearchReady) return;
  window.__photoSearchReady = true;
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.4-2h6.6l1.4 2h1.8A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.6"/></svg>';
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[c]; }); }
  var fileIn, ov, lastList = [], lastThumb = '';
  function picker() {
    if (!fileIn) {
      fileIn = document.createElement('input');
      fileIn.type = 'file'; fileIn.accept = 'image/*'; fileIn.style.display = 'none';
      document.body.appendChild(fileIn);
      fileIn.addEventListener('change', function () { if (this.files[0]) go(this.files[0]); this.value = ''; });
    }
    fileIn.click();
  }
  function btn(extra) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ps-cam ' + (extra || '');
    b.setAttribute('aria-label', C.title || 'Search by photo'); b.title = C.title || 'Search by photo';
    b.innerHTML = ICON;
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); picker(); });
    return b;
  }
  function place() {
    var forms = document.querySelectorAll('form[action$="/search"], form[action*="/search?"]');
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (f.querySelector('.ps-cam')) continue;
      var input = f.querySelector('input[name="q"]'); if (!input) continue;
      var wrap = input.parentElement;
      if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
      wrap.appendChild(btn('ps-in-form'));
    }
    var icons = document.querySelectorAll('header .header__search, header a[href$="/search"], header details-modal.header__search');
    for (var j = 0; j < icons.length; j++) {
      var el = icons[j].closest('.header__search') || icons[j];
      if (el.nextElementSibling && el.nextElementSibling.classList && el.nextElementSibling.classList.contains('ps-cam')) continue;
      if (el.parentElement && el.parentElement.querySelector(':scope > .ps-cam')) continue;
      el.insertAdjacentElement('afterend', btn('ps-head'));
      break;
    }
    if (C.floating && !document.querySelector('.ps-float')) {
      var fb = btn('ps-float'); fb.style.background = C.color || '#12a150'; document.body.appendChild(fb);
    }
  }
  function ensureOv() {
    if (ov) return ov;
    ov = document.createElement('div'); ov.className = 'ps-ov';
    ov.innerHTML =
      '<div class="ps-page" role="dialog" aria-modal="true">' +
      '<div class="ps-bar"><div class="ps-bar-l"><span class="ps-count"></span>' +
      '<span class="ps-thumbw"><img class="ps-thumb" alt=""><small>crop</small></span></div>' +
      '<div class="ps-bar-r"><input class="ps-min" type="number" inputmode="numeric" placeholder="Min Price"><span class="ps-dash">-</span>' +
      '<input class="ps-max" type="number" inputmode="numeric" placeholder="Max Price">' +
      '<button type="button" class="ps-filter">Filter</button>' +
      '<button type="button" class="ps-again" title="Search another photo">' + ICON + '</button>' +
      '<button type="button" class="ps-x" aria-label="Close">&times;</button></div></div>' +
      '<div class="ps-msg" hidden></div><div class="ps-grid"></div></div>';
    document.body.appendChild(ov);
    ov.querySelector('.ps-x').addEventListener('click', close);
    ov.querySelector('.ps-again').addEventListener('click', picker);
    ov.querySelector('.ps-filter').addEventListener('click', render);
    ov.addEventListener('error', function (e) { var t = e.target; if (t && t.tagName === 'IMG' && !t.dataset.r) { t.dataset.r = '1'; t.src = t.src.replace(/&width=\d+/, ''); } }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    return ov;
  }
  function close() { if (ov) ov.style.display = 'none'; document.documentElement.style.overflow = ''; }
  function shrink(file) {
    return new Promise(function (ok, no) {
      var i = new Image();
      i.onload = function () {
        var m = 512, k = Math.min(1, m / Math.max(i.width, i.height));
        var c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
        c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? ok(b) : no(new Error('blob')); }, 'image/jpeg', 0.88);
      };
      i.onerror = no; i.src = URL.createObjectURL(file);
    });
  }
  function render() {
    var min = parseFloat(ov.querySelector('.ps-min').value) || 0;
    var max = parseFloat(ov.querySelector('.ps-max').value) || Infinity;
    var list = lastList.filter(function (x) { var p = Number(x.price || 0); return p >= min && p <= max; });
    ov.querySelector('.ps-count').textContent = 'SHOWING ' + list.length + ' RESULTS FOR';
    var grid = ov.querySelector('.ps-grid'), msg = ov.querySelector('.ps-msg');
    if (!list.length) { grid.innerHTML = ''; msg.hidden = false; msg.textContent = C.none || 'No similar product found.'; return; }
    msg.hidden = true;
    grid.innerHTML = list.map(function (x) {
      return '<a class="ps-it" href="' + esc(x.url || '#') + '">' +
        '<img alt="" src="' + esc(x.image || '') + '">' +
        '<div class="ps-info"><div class="ps-pr">' + esc(C.currency || '৳') + Number(x.price || 0).toLocaleString('en-IN') + '</div>' +
        '<div class="ps-ti">' + esc(x.title) + '</div>' +
        '<div class="ps-st' + (x.stock ? '' : ' ps-po') + '">' + esc(x.stock ? (C.inStock || 'IN STOCK') : (C.preOrder || 'PRE-ORDER')) + '</div>' +
        '<div class="ps-dots"><i></i><i></i><i></i></div></div></a>';
    }).join('');
  }
  function go(file) {
    ensureOv();
    lastThumb = URL.createObjectURL(file);
    ov.querySelector('.ps-thumb').src = lastThumb;
    ov.querySelector('.ps-min').value = ''; ov.querySelector('.ps-max').value = '';
    ov.querySelector('.ps-count').textContent = (C.searching || 'Searching...').toUpperCase();
    ov.querySelector('.ps-grid').innerHTML = '';
    var msg = ov.querySelector('.ps-msg'); msg.hidden = false; msg.textContent = C.searching || 'Searching...';
    ov.style.display = 'block'; ov.scrollTop = 0;
    document.documentElement.style.overflow = 'hidden';
    shrink(file).then(function (b) {
      return fetch(C.endpoint, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: b });
    }).then(function (r) { return r.json(); }).then(function (j) {
      lastList = (j && j.results) || [];
      render();
    }).catch(function () {
      ov.querySelector('.ps-count').textContent = 'SHOWING 0 RESULTS FOR';
      msg.hidden = false; msg.textContent = C.error || 'Something went wrong.';
    });
  }
  function start() { place(); new MutationObserver(function () { clearTimeout(start.t); start.t = setTimeout(place, 300); }).observe(document.body, { childList: true, subtree: true }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
