// HOOPrepCore.js : calculs de HOO Prep (de l'empilement au master linéaire propre), sans interface.
// Inclure avant : HOOCore.js (utilitaires sur les vues).

var PREP = {};

// ---------------------------------------------------------------------------
// Copie de travail
// ---------------------------------------------------------------------------

// Copie cachée en 32 bits flottants, avec les en-têtes et la solution astrométrique
// (HOO.newImage les perdrait).
PREP.workCopy = function (srcWindow) {
   var img = srcWindow.mainView.image;
   var w = new ImageWindow(img.width, img.height, img.numberOfChannels, 32, true, img.isColor,
      HOO.uid("prep"));
   try {
      w.mainView.beginProcess(UndoFlag.NoSwapFile);
      w.mainView.image.apply(img, ImageOp.Mov);
      w.mainView.endProcess();
      w.keywords = srcWindow.keywords;
      if (srcWindow.hasAstrometricSolution)
         w.copyAstrometricSolution(srcWindow);
      return w;
   } catch (e) {
      w.forceClose();
      throw e;
   }
};

// ---------------------------------------------------------------------------
// Recadrage automatique des bords abîmés
// ---------------------------------------------------------------------------

PREP.EDGE = {
   band: 8,          // épaisseur d'une bande parallèle au bord, en px
   lag: 4,           // écart entre pixels comparés le long de la bande (drizzle : bruit corrélé)
   ratio: 1.3,       // bruit maximal, relatif à celui de la même zone plus en profondeur
   calm: 5,          // bandes saines de suite avant d'arrêter la recherche
   maxDepth: 0.15,   // profondeur explorée, en fraction du côté
   refDepth: 0.25,   // la référence est mesurée entre maxDepth et refDepth
   refBands: 16,
   segments: 5       // découpage de la bande au second passage (coins)
};

PREP.SIDES = ["top", "bottom", "left", "right"];
PREP.SIDE_LABELS = { top: "haut", bottom: "bas", left: "gauche", right: "droite" };

// Bande à la profondeur k du côté donné, dans le rectangle r ; t0 et t1 : fractions de sa longueur.
PREP.edgeBand = function (r, side, k, t0, t1) {
   var B = PREP.EDGE.band;
   if (side === "top" || side === "bottom") {
      var y = side === "top" ? r.y0 + k : r.y1 - k - B;
      return new Rect(r.x0 + Math.round(t0 * r.width), y, r.x0 + Math.round(t1 * r.width), y + B);
   }
   var x = side === "left" ? r.x0 + k : r.x1 - k - B;
   return new Rect(x, r.y0 + Math.round(t0 * r.height), x + B, r.y0 + Math.round(t1 * r.height));
};

// Bruit d'une bande : moyenne des 90 % plus petits écarts entre pixels distants de lag le long
// de la bande. Contrairement à la médiane, elle reste précise sur un bruit quantifié (16 bits).
// Rend { noise, empty } ; empty : plus d'un pixel sur 1000 est nul.
PREP.bandNoise = function (image, rect, channel, alongX) {
   var a = new Float32Array(rect.width * rect.height);
   image.getSamples(a, rect, channel);
   var W = rect.width, H = rect.height, L = PREP.EDGE.lag;
   var dx = alongX ? L : 0, dy = alongX ? 0 : L;
   var d = new Float32Array((W - dx) * (H - dy)), n = 0, zeros = 0;
   for (var i = 0; i < a.length; i++)
      if (a[i] === 0) zeros++;
   for (var y = 0; y < H - dy; y++)
      for (var x = 0; x < W - dx; x++)
         d[n++] = Math.abs(a[(y + dy) * W + x + dx] - a[y * W + x]);
   d.sort();
   var m = Math.floor(0.9 * n), sum = 0;
   for (var j = 0; j < m; j++) sum += d[j];
   return { noise: sum / m, empty: zeros > a.length / 1000 };
};

PREP.median = function (values) {
   var s = values.slice().sort(function (a, b) { return a - b; }), h = s.length >> 1;
   return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

// Largeur abîmée d'un côté du rectangle r. Chaque segment de la bande est comparé à la même
// zone plus en profondeur : une nébuleuse, plus bruitée que le ciel, n'est pas prise pour un bord.
// Un bord abîmé l'est dans tous les canaux : on retient la médiane des rapports des canaux.
PREP.edgeDepth = function (image, r, side, segments, t0, t1) {
   var E = PREP.EDGE, B = E.band, alongX = side === "top" || side === "bottom";
   var length = alongX ? r.height : r.width;
   var depth = Math.floor(length * E.maxDepth / B) * B;
   var step = (length * E.refDepth - depth) / (E.refBands - 1);

   function measure(k, s, c) {
      var a = t0 + (t1 - t0) * s / segments, b = t0 + (t1 - t0) * (s + 1) / segments;
      return PREP.bandNoise(image, PREP.edgeBand(r, side, k, a, b), c, alongX);
   }

   var ref = [];
   for (var s = 0; s < segments; s++) {
      ref.push([]);
      for (var c = 0; c < image.numberOfChannels; c++) {
         var v = [];
         for (var i = 0; i < E.refBands; i++) v.push(measure(Math.round(depth + i * step), s, c).noise);
         ref[s].push(PREP.median(v));
      }
   }

   function damaged(k) {
      for (var s = 0; s < segments; s++) {
         var ratios = [];
         for (var c = 0; c < image.numberOfChannels; c++) {
            var q = measure(k, s, c);
            if (q.empty) return true;
            ratios.push(q.noise / ref[s][c]);
         }
         if (PREP.median(ratios) > E.ratio) return true;
      }
      return false;
   }

   var margin = 0, calm = 0;
   for (var k = 0; k < depth && calm < E.calm; k += B)
      if (damaged(k)) { margin = k + B; calm = 0; }
      else calm++;
   if (margin >= depth)
      throw new Error("Bord " + PREP.SIDE_LABELS[side] + " abîmé sur plus de " + depth +
         " px : recadrez l'image à la main, puis décochez le recadrage.");
   return margin;
};

// Marges à retirer { top, bottom, left, right }, en px. Premier passage sur les 60 % centraux de
// chaque côté, second sur le rectangle restant, par segments, pour les coins.
PREP.edgeMargins = function (image) {
   var m = { top: 0, bottom: 0, left: 0, right: 0 };
   function pass(segments, t0, t1) {
      var r = new Rect(m.left, m.top, image.width - m.right, image.height - m.bottom), add = {};
      PREP.SIDES.forEach(function (side) {
         HOO.checkAbort();
         add[side] = PREP.edgeDepth(image, r, side, segments, t0, t1);
      });
      PREP.SIDES.forEach(function (side) { m[side] += add[side]; });
   }
   pass(1, 0.2, 0.8);
   pass(PREP.EDGE.segments, 0, 1);
   return m;
};

// Retire les marges. La solution astrométrique est perdue (comportement du process Crop).
PREP.crop = function (window, m) {
   if (m.top + m.bottom + m.left + m.right === 0) return;
   var P = new Crop;
   P.mode = 1;   // pixels absolus
   P.topMargin = -m.top;
   P.bottomMargin = -m.bottom;
   P.leftMargin = -m.left;
   P.rightMargin = -m.right;
   P.noGUIMessages = true;
   if (!P.executeOn(window.mainView, false))
      throw new Error("Le recadrage a échoué.");
};

// ---------------------------------------------------------------------------
// Niveau du ciel
// ---------------------------------------------------------------------------

PREP.SKY = { tile: 240, margin: 80, count: 16 };

// Ciel de chaque canal : médiane des médianes des tuiles les plus sombres (somme des canaux).
PREP.skyLevels = function (image) {
   var S = PREP.SKY, tiles = [], N = image.numberOfChannels;
   for (var y = S.margin; y + S.tile <= image.height - S.margin; y += S.tile)
      for (var x = S.margin; x + S.tile <= image.width - S.margin; x += S.tile) {
         var r = new Rect(x, y, x + S.tile, y + S.tile), m = [], sum = 0;
         for (var c = 0; c < N; c++) {
            m.push(image.median(r, c, c));
            sum += m[c];
         }
         tiles.push({ m: m, sum: sum });
      }
   if (tiles.length < S.count)
      throw new Error("Image trop petite pour mesurer le ciel (" + image.width + " × " + image.height + " px).");
   tiles.sort(function (a, b) { return a.sum - b.sum; });
   var dark = tiles.slice(0, S.count), sky = [];
   for (var k = 0; k < N; k++)
      sky.push(PREP.median(dark.map(function (t) { return t.m[k]; })));
   return sky;
};
