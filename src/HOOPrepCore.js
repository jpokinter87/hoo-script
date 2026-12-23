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

// Médianes par canal des tuiles de l'image : [{ m: [R, V, B], sum }].
PREP.skyTiles = function (image) {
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
   return tiles;
};

// Ciel de chaque canal : médiane des médianes des tuiles les plus sombres (somme des canaux).
PREP.skyOfTiles = function (tiles) {
   var dark = tiles.slice().sort(function (a, b) { return a.sum - b.sum; }).slice(0, PREP.SKY.count);
   return dark[0].m.map(function (_, c) {
      return PREP.median(dark.map(function (t) { return t.m[c]; }));
   });
};

PREP.skyLevels = function (image) { return PREP.skyOfTiles(PREP.skyTiles(image)); };

// ---------------------------------------------------------------------------
// Résolution astrométrique
// ---------------------------------------------------------------------------

// Coordonnées de départ lues dans l'en-tête : { ra, dec } en degrés, scale en "/px, jd (date
// julienne de la prise de vue, ou null). Une valeur illisible vaut null et figure dans missing.
PREP.readCoordinates = function (window) {
   var kw = {};
   window.keywords.forEach(function (k) {
      if (!(k.name in kw)) kw[k.name] = String(k.value).replace(/'/g, "").trim();
   });
   function num(name) {
      return kw[name] && isFinite(Number(kw[name])) ? Number(kw[name]) : null;
   }
   var pix = num("XPIXSZ"), focal = num("FOCALLEN");
   var date = kw["DATE-OBS"] || "";
   var ms = Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(date) || date.indexOf("T") < 0 ? date : date + "Z");
   var r = {
      ra: num("RA"),
      dec: num("DEC"),
      scale: pix > 0 && focal > 0 ? 206.265 * pix / focal : null,
      jd: isNaN(ms) ? null : ms / 86400000 + 2440587.5
   };
   r.missing = ["ra", "dec", "scale"].filter(function (k) { return r[k] === null; });
   return r;
};

PREP.COORD_LABELS = { ra: "ascension droite (RA)", dec: "déclinaison (DEC)", scale: "échelle (FOCALLEN, XPIXSZ)" };

// L'échelle réelle peut différer de celle de l'en-tête (drizzle, rééchantillonnage).
PREP.SCALE_FACTORS = [1, 0.5, 2, 1 / 3, 3];

// Résout l'image avec ImageSolver et Gaia DR3/SP. Rend { scale, controlPoints }.
PREP.solve = function (window, coords) {
   var missing = ["ra", "dec", "scale"].filter(function (k) { return !isFinite(coords[k]) || coords[k] === null; });
   if (missing.length)
      throw new Error("Coordonnées absentes de l'en-tête : " +
         missing.map(function (k) { return PREP.COORD_LABELS[k]; }).join(", ") + ".");

   var S = new ImageSolver;
   S.initialize(window, false);
   // initialize() reprend les derniers réglages de la fenêtre ImageSolver : on coupe ceux qui
   // ouvrent des fenêtres ou écrivent des fichiers.
   var c = S.solverCfg;
   ["generateDistortModel", "showStars", "showStarMatches", "showDistortion",
      "showSimplifiedSurfaces", "generateErrorImg"].forEach(function (k) { c[k] = false; });
   c.recursiveSplines = true;
   c.catalogMode = CatalogMode.LocalXPSDServer;
   c.catalog = "GaiaDR3SP_XPSD";

   var cause = "";
   for (var i = 0; i < PREP.SCALE_FACTORS.length; i++) {
      HOO.checkAbort();
      var m = S.metadata;
      m.ra = coords.ra;
      m.dec = coords.dec;
      m.useFocal = false;
      m.resolution = coords.scale * PREP.SCALE_FACTORS[i] / 3600;
      // En dernier : changer les autres valeurs peut l'effacer, et le catalogue l'exige.
      m.observationTime = coords.jd || Date.now() / 86400000 + 2440587.5;
      try {
         S.solveImage(window);
         if (window.hasAstrometricSolution) return PREP.solutionInfo(window);
      } catch (e) {
         cause = e.message || String(e);
      }
   }
   throw new Error("La résolution astrométrique a échoué" + (cause ? " (" + cause + ")" : "") +
      ". Vérifiez les coordonnées, l'échelle et la base Gaia DR3/SP.");
};

// Échelle au centre ("/px) et nombre de points de contrôle de la solution (null si non indiqué).
PREP.solutionInfo = function (window) {
   var img = window.mainView.image, d = Math.min(1000, Math.floor(img.width / 4)), k = Math.PI / 180;
   var p = window.imageToCelestial(new Point(img.width / 2, img.height / 2));
   var q = window.imageToCelestial(new Point(img.width / 2 + d, img.height / 2));
   // Formule de haversine, précise aux petits angles.
   var u = Math.sin((q.y - p.y) * k / 2), v = Math.sin((q.x - p.x) * k / 2);
   var angle = 2 * Math.asin(Math.sqrt(u * u + Math.cos(p.y * k) * Math.cos(q.y * k) * v * v));
   var n = /Control points[ .:]*(\d+)/.exec(window.astrometricSolutionSummary());
   return { scale: angle / k * 3600 / d, controlPoints: n ? Number(n[1]) : null };
};

// ---------------------------------------------------------------------------
// Gradient et piédestal
// ---------------------------------------------------------------------------

// GradientCorrection par défaut. Rend, par canal, l'amplitude du gradient retiré et celle de la
// nébuleuse (tuile la plus claire moins le ciel, après correction).
PREP.gradient = function (window) {
   var before = PREP.skyTiles(window.mainView.image);
   var P = new GradientCorrection;
   P.noGUIMessages = true;
   HOO.checkAbort();
   if (!P.executeOn(window.mainView, false))
      throw new Error("GradientCorrection a échoué.");
   var after = PREP.skyTiles(window.mainView.image), sky = PREP.skyOfTiles(after);
   var removed = [], nebula = [];
   sky.forEach(function (s, c) {
      var d = before.map(function (t, i) { return t.m[c] - after[i].m[c]; });
      removed.push(Math.max.apply(null, d) - Math.min.apply(null, d));
      nebula.push(Math.max.apply(null, after.map(function (t) { return t.m[c]; })) - s);
   });
   return { removed: removed, nebula: nebula };
};

PREP.SKY_TARGET = 0.002;

// Ramène le ciel de chaque canal à SKY_TARGET. Rend { removed, clipped } : valeur retirée par
// canal, et part des échantillons nuls après l'opération.
PREP.pedestal = function (window) {
   var view = window.mainView;
   var removed = PREP.skyLevels(view.image).map(function (s) { return s - PREP.SKY_TARGET; });
   HOO.applyRGB(view, removed.map(function (p) { return "$T-(" + HOO.num(p) + ")"; }), "", "piédestal");
   return { removed: removed, clipped: PREP.zeroFraction(view.image) };
};

PREP.zeroFraction = function (image) {
   var a = new Float32Array(image.width * image.height), r = new Rect(0, 0, image.width, image.height), n = 0;
   for (var c = 0; c < image.numberOfChannels; c++) {
      image.getSamples(a, r, c);
      for (var i = 0; i < a.length; i++) if (a[i] <= 0) n++;
   }
   return n / (a.length * image.numberOfChannels);
};

// ---------------------------------------------------------------------------
// Étalonnage des couleurs (SPCC)
// ---------------------------------------------------------------------------

// Courbes de rendement des capteurs fournies avec PixInsight : { nom: "longueur,valeur,…" }.
PREP.sensorCurves = function () {
   var s = File.readTextFile(CoreApplication.libraryDirPath + "/filters.xspd");
   var re = /<Filter name="([^"]+)" channel="Q"[^>]*? data="([^"]+)"/g, curves = {}, m;
   while ((m = re.exec(s)) !== null) curves[m[1]] = m[2];
   return curves;
};

PREP.sensorNames = function () { return Object.keys(PREP.sensorCurves()).sort(); };

PREP.sensorCurve = function (name) {
   var curve = PREP.sensorCurves()[name];
   if (!curve) throw new Error("Capteur inconnu de PixInsight : " + name + ".");
   return curve;
};

// filter : { ha, haWidth, oiii, oiiiWidth } en nm ; Hα dans R, OIII dans V et B.
PREP.spcc = function (window, filter, sensor) {
   var P = new SpectrophotometricColorCalibration;
   P.applyCalibration = true;
   P.narrowbandMode = true;
   P.generateGraphs = false;
   P.generateStarMaps = false;
   P.generateTextFiles = false;
   P.neutralizeBackground = true;
   P.psfStructureLayers = 5;
   P.psfMinSNR = 10;
   P.psfAllowClusteredSources = true;
   P.psfType = 4;
   P.psfGrowth = 1.25;
   P.psfMaxStars = 4096;
   P.psfChannelSearchTolerance = 2;
   P.redFilterWavelength = filter.ha;
   P.redFilterBandwidth = filter.haWidth;
   P.greenFilterWavelength = P.blueFilterWavelength = filter.oiii;
   P.greenFilterBandwidth = P.blueFilterBandwidth = filter.oiiiWidth;
   P.deviceQECurve = PREP.sensorCurve(sensor);
   P.deviceQECurveName = sensor;
   HOO.checkAbort();
   if (!P.executeOn(window.mainView, false))
      throw new Error("L'étalonnage des couleurs (SPCC) a échoué.");
};
