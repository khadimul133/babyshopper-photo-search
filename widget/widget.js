/* BaBy Shopper Photo Search widget — one script tag, CSS injected. Design: WholesaleHub (Mom & Kids verified). */
window.PhotoSearchCfg=Object.assign({endpoint:"https://babyshopper-photo-search-production.up.railway.app/search"},window.PhotoSearchCfg||{});
(function(){if(document.getElementById("ps-style"))return;var s=document.createElement("style");s.id="ps-style";s.textContent=".ps-cam{display:inline-flex;align-items:center;justify-content:center;background:none;border:0;padding:6px;margin:0;cursor:pointer;color:inherit;line-height:0}\n.ps-cam svg{width:22px;height:22px}\n.ps-in-form{position:absolute;right:44px;top:50%;transform:translateY(-50%);z-index:3}\n.ps-float{position:fixed;right:16px;bottom:84px;z-index:2147483000;width:52px;height:52px;border-radius:50%;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.25)}\n.ps-ov{position:fixed;inset:0;background:#f5f5f5;z-index:2147483600;display:none;overflow:auto;color:#222;font-family:inherit}\n.ps-page{max-width:1280px;margin:0 auto;padding:0 16px 40px}\n.ps-bar{position:sticky;top:0;z-index:2;background:#fff;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;margin:0 -16px 18px;box-shadow:0 1px 4px rgba(0,0,0,.06)}\n.ps-bar-l{display:flex;align-items:center;gap:10px;min-width:0}\n.ps-count{font-weight:700;font-size:16px;letter-spacing:.02em;color:#111;white-space:nowrap}\n.ps-thumbw{display:inline-flex;flex-direction:column;align-items:center;line-height:1}\n.ps-thumb{width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid #e5e5e5;background:#fff}\n.ps-thumbw small{font-size:10px;color:#fff;background:#111;border-radius:3px;padding:1px 5px;margin-top:2px}\n.ps-bar-r{display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n.ps-min,.ps-max{width:110px;padding:9px 12px;border:1px solid #ddd;border-radius:8px;font-size:14px;background:#fff;color:#222;outline:none}\n.ps-min:focus,.ps-max:focus{border-color:#12a150}\n.ps-dash{color:#999}\n.ps-filter{background:#12a150;color:#fff;border:0;border-radius:8px;padding:10px 22px;font-size:14px;font-weight:600;cursor:pointer}\n.ps-filter:hover{background:#0e8a44}\n.ps-again{background:none;border:1px solid #ddd;border-radius:8px;padding:8px;cursor:pointer;color:#222;line-height:0}\n.ps-again svg{width:20px;height:20px}\n.ps-x{background:none;border:0;font-size:30px;cursor:pointer;color:#555;line-height:1;padding:0 4px}\n.ps-msg{text-align:center;color:#666;margin:40px 0;font-size:16px}\n.ps-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}\n.ps-it{background:#fff;border:1px solid #eee;border-radius:12px;overflow:hidden;text-decoration:none;color:inherit;display:block;box-shadow:0 1px 3px rgba(0,0,0,.04)}\n.ps-it img{width:100%;aspect-ratio:1;object-fit:cover;background:#f4f4f4;display:block}\n.ps-info{padding:10px 12px 12px}\n.ps-pr{font-weight:700;font-size:17px;color:#12a150;line-height:1.3}\n.ps-ti{font-size:14px;color:#222;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}\n.ps-st{font-size:12px;font-weight:700;color:#12a150;margin-top:3px;letter-spacing:.03em}\n.ps-st.ps-po{color:#b26a00}\n.ps-dots{display:flex;gap:4px;margin-top:8px}\n.ps-dots i{width:6px;height:6px;border-radius:50%;background:#ccc;display:block}\n@media (max-width:1024px){.ps-grid{grid-template-columns:repeat(3,1fr);gap:14px}}\n@media (max-width:768px){\n.ps-grid{grid-template-columns:repeat(2,1fr);gap:10px}\n.ps-page{padding:0 10px 32px}\n.ps-bar{margin:0 -10px 12px;padding:10px}\n.ps-count{font-size:13px}\n.ps-thumb{width:36px;height:36px}\n.ps-min,.ps-max{width:84px;padding:8px;font-size:13px}\n.ps-filter{padding:9px 14px}\n.ps-pr{font-size:15px}\n.ps-ti{font-size:13px}\n.ps-info{padding:8px 10px 10px}\n}\n@media (max-width:400px){.ps-min,.ps-max{width:72px}.ps-count{font-size:12px}}\n";(document.head||document.documentElement).appendChild(s);})();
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

/* BaBy Shopper Photo Search inside live chat — additive only.
   The chat already has its own camera button (backend features.photo).
   This hooks that existing file picker: a capture-phase change listener
   intercepts the chosen image before the widget's own handler runs, so
   the photo goes to our Photo Search API instead of the Gemini keyword
   flow. No second button, no change to widget code/handlers/CSS; text
   chat is untouched. If #aic-form is absent, this does nothing. */
(function () {
  if (window.__psChatReady) return;
  window.__psChatReady = true;
  var ENDPOINT = 'https://babyshopper-photo-search-production.up.railway.app/search';
  var CSS = ''
    + '.ps-chat-thumb{display:block;max-width:160px;max-height:160px;border-radius:10px}'
    + '.ps-chat-cards{display:flex;flex-direction:column;gap:8px;margin-top:8px;white-space:normal}'
    + '.ps-chat-card{display:flex;gap:10px;align-items:center;background:#fff;border:1px solid #f1e3e8;border-radius:12px;padding:8px;text-decoration:none!important;color:inherit!important}'
    + '.ps-chat-card img{width:56px;height:56px;flex:none;object-fit:cover;border-radius:8px;background:#f6f1f3}'
    + '.ps-chat-card .ps-chat-info{min-width:0}'
    + '.ps-chat-card .ps-chat-price{display:block;font-weight:700;color:#1a7f37;font-size:15px;line-height:1.3}'
    + '.ps-chat-card .ps-chat-title{display:block;font-size:13px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
    + '.ps-chat-card .ps-chat-stock{display:block;font-size:11px;font-weight:600;color:#1a7f37}'
    + '.ps-chat-card .ps-chat-stock.ps-chat-po{color:#b26a00}';
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function injectCss() {
    if (document.getElementById('ps-chat-style')) return;
    var s = document.createElement('style');
    s.id = 'ps-chat-style'; s.textContent = CSS;
    document.head.appendChild(s);
  }
  function shrink(file) {
    return new Promise(function (ok, no) {
      var i = new Image();
      i.onload = function () {
        var m = 512, k = Math.min(1, m / Math.max(i.width, i.height));
        var c = document.createElement('canvas');
        c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
        c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? ok(b) : no(new Error('blob')); }, 'image/jpeg', 0.88);
      };
      i.onerror = no; i.src = URL.createObjectURL(file);
    });
  }
  function scrollDown(msgs) { msgs.scrollTop = msgs.scrollHeight; }
  function bubble(msgs, cls, html) {
    var d = document.createElement('div');
    d.className = 'aic-m ' + cls;
    d.innerHTML = html;
    msgs.appendChild(d);
    scrollDown(msgs);
    return d;
  }
  function go(file) {
    var msgs = document.getElementById('aic-msgs');
    if (!msgs) return;
    injectCss();
    var thumb = URL.createObjectURL(file);
    bubble(msgs, 'aic-u ps-chat-user', '<img class="ps-chat-thumb" alt="আপনার ছবি" src="' + thumb + '">');
    var bot = bubble(msgs, 'aic-a ps-chat-bot', 'ছবিটা দেখছি, একটু অপেক্ষা করুন…');
    shrink(file).then(function (b) {
      return fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: b });
    }).then(function (r) { return r.json(); }).then(function (j) {
      var list = ((j && j.results) || []).slice(0, 4);
      if (!list.length) {
        bot.innerHTML = 'দুঃখিত, এই ছবির মতো পণ্য পাইনি। অন্য ছবি দিয়ে আবার চেষ্টা করুন, অথবা পণ্যের নাম/ধরন লিখে পাঠান।';
      } else {
        bot.innerHTML = 'আপনার ছবির মতো এই পণ্যগুলো পেয়েছি:'
          + '<div class="ps-chat-cards">' + list.map(function (x) {
            return '<a class="ps-chat-card" href="' + esc(x.url || '#') + '" target="_blank" rel="noopener">'
              + '<img alt="" src="' + esc(x.image || '') + '">'
              + '<span class="ps-chat-info">'
              + '<span class="ps-chat-price">৳' + Number(x.price || 0).toLocaleString('en-IN') + '</span>'
              + '<span class="ps-chat-title">' + esc(x.title) + '</span>'
              + '<span class="ps-chat-stock' + (x.stock ? '' : ' ps-chat-po') + '">' + (x.stock ? 'IN STOCK' : 'PRE-ORDER') + '</span>'
              + '</span></a>';
          }).join('') + '</div>';
      }
      scrollDown(msgs);
    }).catch(function () {
      bot.innerHTML = 'দুঃখিত, এই ছবির মতো পণ্য পাইনি। একটু পরে আবার ছবিটা পাঠিয়ে চেষ্টা করুন, অথবা পণ্যের নাম/ধরন লিখে পাঠান।';
      scrollDown(msgs);
    });
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'INPUT' || t.type !== 'file') return;
    var form = document.getElementById('aic-form');
    if (!form || !form.contains(t)) return;
    if (!t.files || !t.files[0]) return;
    e.stopPropagation();
    e.preventDefault();
    var file = t.files[0];
    t.value = '';
    go(file);
  }, true);
})();
