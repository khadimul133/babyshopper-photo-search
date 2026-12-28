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
