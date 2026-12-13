/* Living ASCII Portrait
   Draws window.PORTRAIT_DATA (brightness levels 0-9 per character cell) onto a canvas.
   - reveals top-down with a scrambling bright front
   - characters shimmer continuously and a slow brightness wave drifts through
   - the cursor / finger pushes characters aside and sparks them up
   - click or tap replays the reveal */
(function () {
  'use strict';

  var DATA = window.PORTRAIT_DATA;
  var canvas = document.getElementById('wallpaper');
  var ctx = canvas.getContext('2d');
  var hint = document.getElementById('hint');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var COLS = DATA.cols, ROWS = DATA.rows, ASPECT = DATA.cellAspect;
  var REVEAL_SECONDS = 5.2;

  // Character variants per brightness level (index 0 is unused: level 0 is empty).
  // Filled in by buildRamp(), which ranks real glyphs by how much ink they cover.
  var CANDIDATES = ".,'`:;-_~^\"!i|l1I/\\()[]{}<>+=*?rtcxzvunoeasJLTYFCZ2357E49O06&8%$#QGKBWMNH@";
  var VARIANTS = [''];
  var SCRAMBLE = "01<>/\\|[]{}#@$%&*+=-_;:.";
  var FONT = '600 {fs}px ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

  function buildRamp() {
    // measure ink coverage of each candidate glyph at a fixed size
    var size = 48, m = document.createElement('canvas');
    m.width = m.height = size;
    var mx = m.getContext('2d');
    var scored = [];
    for (var k = 0; k < CANDIDATES.length; k++) {
      mx.clearRect(0, 0, size, size);
      mx.fillStyle = '#fff';
      mx.font = FONT.replace('{fs}', size * 0.8);
      mx.textAlign = 'center'; mx.textBaseline = 'middle';
      mx.fillText(CANDIDATES[k], size / 2, size / 2);
      var d = mx.getImageData(0, 0, size, size).data, ink = 0;
      for (var p = 3; p < d.length; p += 4) ink += d[p];
      scored.push({ ch: CANDIDATES[k], ink: ink });
    }
    scored.sort(function (a, b) { return a.ink - b.ink; });
    var maxInk = scored[scored.length - 1].ink;
    VARIANTS = [''];
    for (var L = 1; L <= 9; L++) {
      // aim for ink coverage proportional to brightness level, then keep the 4 closest glyphs
      var target = maxInk * Math.pow(L / 9, 1.05) * 0.96;
      var near = scored.slice().sort(function (a, b) {
        return Math.abs(a.ink - target) - Math.abs(b.ink - target);
      }).slice(0, 4).map(function (s) { return s.ch; });
      VARIANTS.push(near.join(''));
    }
  }
  buildRamp();

  // ---- per-cell state -------------------------------------------------------
  var level = new Uint8Array(COLS * ROWS);
  var phase = new Float32Array(COLS * ROWS);
  var delay = new Float32Array(COLS * ROWS);
  var kick = new Float32Array(COLS * ROWS);   // cursor excitement, decays over time

  for (var r = 0; r < ROWS; r++) {
    var line = DATA.levels[r] || '';
    for (var c = 0; c < COLS; c++) {
      var i = r * COLS + c;
      level[i] = c < line.length ? line.charCodeAt(c) - 48 : 0;
      phase[i] = Math.random() * Math.PI * 2;
      delay[i] = (r / ROWS) * REVEAL_SECONDS * 0.82 + Math.random() * 0.45;
    }
  }

  // ---- layout + glyph atlas -------------------------------------------------
  var dpr = 1, cw = 0, chh = 0, ox = 0, oy = 0, glyphW = 0, glyphH = 0;
  var atlas = {};  // char -> canvas

  function buildAtlas() {
    atlas = {};
    var fs = Math.max(6, cw / 0.6);
    glyphW = Math.ceil(cw * 1.6);
    glyphH = Math.ceil(chh * 1.3);
    var all = SCRAMBLE + VARIANTS.join('');
    for (var k = 0; k < all.length; k++) {
      var ch = all[k];
      if (atlas[ch]) continue;
      var g = document.createElement('canvas');
      g.width = glyphW; g.height = glyphH;
      var gx = g.getContext('2d');
      gx.fillStyle = '#fff';
      gx.font = FONT.replace('{fs}', fs);
      gx.textAlign = 'center';
      gx.textBaseline = 'middle';
      gx.fillText(ch, glyphW / 2, glyphH / 2);
      atlas[ch] = g;
    }
  }

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = window.innerWidth, H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var margin = 0.94;
    var fit = Math.min((W * margin) / COLS, (H * margin) / (ROWS * ASPECT));
    // on narrow screens keep characters legible and frame the face instead of shrinking everything
    var cellW = Math.max(fit, 3.0);
    cw = cellW * dpr;
    chh = cellW * ASPECT * dpr;
    var gridW = cw * COLS, gridH = chh * ROWS;
    ox = gridW <= canvas.width ? (canvas.width - gridW) / 2
       : Math.min(0, Math.max(canvas.width - gridW, canvas.width / 2 - 0.58 * gridW));
    oy = gridH <= canvas.height ? (canvas.height - gridH) / 2
       : Math.min(0, Math.max(canvas.height - gridH, canvas.height / 2 - 0.42 * gridH));
    buildAtlas();
  }

  // ---- input ----------------------------------------------------------------
  var mouse = { x: -9999, y: -9999, active: false };
  function setPointer(e) {
    var t = e.touches ? e.touches[0] : e;
    if (!t) return;
    mouse.x = t.clientX * dpr; mouse.y = t.clientY * dpr; mouse.active = true;
  }
  window.addEventListener('mousemove', setPointer);
  window.addEventListener('touchmove', setPointer, { passive: true });
  window.addEventListener('touchstart', setPointer, { passive: true });
  window.addEventListener('mouseleave', function () { mouse.active = false; });
  window.addEventListener('touchend', function () { mouse.active = false; });
  window.addEventListener('resize', layout);

  var t0 = performance.now();
  function replay() { t0 = performance.now(); kick.fill(0); }
  canvas.addEventListener('click', replay);
  window.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'r') replay(); });

  // ---- render loop ----------------------------------------------------------
  var ALPHA = [0, 0.55, 0.62, 0.70, 0.78, 0.85, 0.91, 0.96, 1, 1];
  var hintShown = false;

  function frame(now) {
    var t = reduceMotion ? 99 : (now - t0) / 1000;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    var radius = Math.max(cw * 11, 60 * dpr);
    var radius2 = radius * radius;
    var mx = mouse.x, my = mouse.y, mActive = mouse.active;
    var wave = t * 1.4;
    var flick = Math.floor(t * 7);

    for (var r = 0; r < ROWS; r++) {
      var cy = oy + r * chh + chh / 2;
      var rowWave = 0.93 + 0.07 * Math.sin(r * 0.22 - wave);
      for (var c = 0; c < COLS; c++) {
        var i = r * COLS + c;
        var lv = level[i];
        var age = t - delay[i];
        if (age < 0) continue;                       // not revealed yet
        var cx = ox + c * cw + cw / 2;
        if (cx < -cw * 2 || cx > canvas.width + cw * 2 || cy < -chh * 2 || cy > canvas.height + chh * 2) continue;

        // cursor interaction
        var dx = 0, dy = 0, boost = 0;
        if (mActive) {
          var ddx = cx - mx, ddy = cy - my, d2 = ddx * ddx + ddy * ddy;
          if (d2 < radius2) {
            var f = 1 - Math.sqrt(d2) / radius;
            kick[i] = Math.max(kick[i], f);
            var push = f * f * cw * 2.6;
            var d = Math.sqrt(d2) || 1;
            dx = (ddx / d) * push; dy = (ddy / d) * push;
          }
        }
        var k = kick[i];
        if (k > 0.002) { boost = k; kick[i] = k * 0.93; } else { kick[i] = 0; }

        var ch, alpha;
        if (age < 0.5 && !reduceMotion) {
          // reveal front: bright scrambled characters that settle into place
          var s = age / 0.5;
          ch = SCRAMBLE[(i * 7 + Math.floor(age * 40)) % SCRAMBLE.length];
          alpha = (1 - s) * 1.0 + s * (lv ? ALPHA[lv] : 0);
          if (!lv && s > 0.55) continue;
          if (!lv) alpha *= 0.55;
        } else {
          if (lv === 0 && boost < 0.25) continue;
          var vs;
          if (lv === 0) {
            vs = SCRAMBLE; ch = vs[(i + flick) % vs.length]; alpha = boost * 0.7;
          } else {
            vs = VARIANTS[lv];
            // shimmer: each cell cycles its glyph variants at its own pace
            var n = Math.sin(t * 2.1 + phase[i]) + Math.sin(t * 3.7 + phase[i] * 1.7);
            var vi = n > 1.15 ? 1 : n < -1.15 ? 2 : 0;
            if (lv >= 8) vi = vi === 2 ? 1 : vi;
            ch = vs[(vi + (i % 2)) % vs.length];
            alpha = ALPHA[lv] * rowWave * (0.94 + 0.06 * Math.sin(t * 3 + phase[i]));
            if (boost > 0.02) {
              ch = (boost > 0.45 && ((i + flick) % 3 === 0)) ? SCRAMBLE[(i + flick) % SCRAMBLE.length] : ch;
              alpha = Math.min(1, alpha + boost * 0.55);
            }
          }
        }
        if (alpha <= 0.01) continue;
        ctx.globalAlpha = alpha > 1 ? 1 : alpha;
        ctx.drawImage(atlas[ch], cx + dx - glyphW / 2, cy + dy - glyphH / 2);
      }
    }
    ctx.globalAlpha = 1;

    if (!hintShown && t > REVEAL_SECONDS + 0.8) {
      hintShown = true;
      hint.classList.add('show');
      setTimeout(function () { hint.classList.remove('show'); }, 6000);
    }
    requestAnimationFrame(frame);
  }

  layout();
  requestAnimationFrame(frame);
})();
