/* Synchronised turntables, wipe comparisons, pickers. */
(function () {
  'use strict';
  var root = document.documentElement, $$ = function (s, e) { return [].slice.call((e || document).querySelectorAll(s)); };

  /* --- reels --------------------------------------------------------------
     One tiled clip feeds several canvases, so everything on screen shows the
     same frame. data-src = clip without extension, data-grid = "cols x rows". */
  var reels = [];
  function Reel(el) {
    var me = this, g = el.dataset.grid.split('x');
    this.el = el; this.cols = +g[0]; this.rows = +g[1]; this.on = false; this.t = -1;
    this.cv = $$('canvas[data-cell]', el);
    this.v = document.createElement('video');
    this.v.muted = this.v.loop = this.v.playsInline = true; this.v.preload = 'none'; this.v.setAttribute('muted', ''); this.v.setAttribute('playsinline', '');
    this.v.addEventListener('playing', function () { el.classList.add('is-live'); });
    this.set(el.dataset.src);
    new IntersectionObserver(function (e) { me.on = e[e.length - 1].isIntersecting; me.sync(); }, { rootMargin: '160px 0px' }).observe(el);
    if (window.ResizeObserver) new ResizeObserver(function () { me.paint(); }).observe(el);
  }
  Reel.prototype.set = function (src) {
    var me = this; this.src = src; this.still = new Image(); this.live = false; this.t = -1;
    this.still.onload = function () { if (!me.live) me.paint(); };
    this.still.src = src + '.jpg';
    this.v.pause(); this.v.removeAttribute('src'); this.sync();
  };
  Reel.prototype.sync = function () {
    if (this.on && !root.classList.contains('is-paused')) {
      if (!this.v.getAttribute('src')) this.v.src = this.src + '.mp4';
      var p = this.v.play(); if (p) p.catch(function () {});
      loop();
    } else this.v.pause();
  };
  Reel.prototype.paint = function () {
    var im = this.live ? this.v : this.still, W = this.live ? im.videoWidth : im.naturalWidth, H = this.live ? im.videoHeight : im.naturalHeight;
    if (!W) return;
    var cw = W / this.cols, ch = H / this.rows, me = this, dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cv.forEach(function (c) {
      var k = +c.dataset.cell, s = Math.round(Math.min(c.clientWidth * dpr, cw * 1.6)); if (!s) return;
      var z = +(c.dataset.zoom || 1), hh = Math.round(s * (c.clientHeight / c.clientWidth || 1));
      if (c.width !== s || c.height !== hh) { c.width = s; c.height = hh; }
      var sw = cw / z, sh = sw * hh / s, x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(im, k % me.cols * cw + (cw - sw) / 2, Math.floor(k / me.cols) * ch + (ch - sh) / 2, sw, sh, 0, 0, s, hh);
    });
  };
  var raf = 0;
  function loop() { if (!raf) raf = requestAnimationFrame(tick); }
  function tick() {
    raf = 0; var any = false;
    reels.forEach(function (r) {
      if (!r.on || r.v.paused) return; any = true;
      if (r.v.readyState >= 2 && r.v.currentTime !== r.t) { r.live = true; r.t = r.v.currentTime; r.paint(); }
    });
    if (any) loop();
  }

  /* --- wipes ------------------------------------------------------------- */
  $$('.wipe').forEach(function (w) {
    var r = document.createElement('input');
    r.type = 'range'; r.min = 0; r.max = 100; r.step = 0.5; r.value = w.dataset.start || 50;
    r.setAttribute('aria-label', w.dataset.label || 'Drag to compare');
    function put() { w.style.setProperty('--x', r.value + '%'); }
    r.addEventListener('input', put); w.appendChild(r); put();
  });

  $$('.reel').forEach(function (el) { el.reel = new Reel(el); reels.push(el.reel); });

  /* --- pickers: buttons that swap the clip (and related stills) ---- */
  $$('[data-picker]').forEach(function (p) {
    var target = document.getElementById(p.dataset.picker), bs = $$('button', p);
    bs.forEach(function (b) {
      b.addEventListener('click', function () {
        bs.forEach(function (o) { o.setAttribute('aria-pressed', o === b); });
        target.reel.set(b.dataset.src);
        $$('[data-ref]', target).forEach(function (im) { im.src = b.dataset.refs + im.dataset.ref + '.webp'; });
      });
    });
  });

  /* --- demo chapters ------------------------------------------------------ */
  var demo = document.getElementById('demo');
  $$('[data-seek]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = +b.dataset.seek, go = function () { demo.currentTime = t; var p = demo.play(); if (p) p.catch(function () {}); };
      if (demo.readyState >= 1) go(); else { demo.addEventListener('loadedmetadata', go, { once: true }); demo.load(); }
    });
  });

  /* --- BibTeX -------------------------------------------------------------- */
  var cp = document.getElementById('copy-bibtex');
  if (cp) cp.addEventListener('click', function () {
    var text = document.getElementById('bibtex').textContent;
    function done(ok) { cp.textContent = ok ? 'Copied' : 'Select and copy manually'; setTimeout(function () { cp.textContent = 'Copy'; }, 1800); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    else { var r = document.createRange(); r.selectNodeContents(document.getElementById('bibtex')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); try { done(document.execCommand('copy')); } catch (e) { done(false); } }
  });

})();
