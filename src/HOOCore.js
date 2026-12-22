// HOOCore.js : calculs du HOO Composer, sans interface.
// Chargé par HOOComposer.js (#include) et par les tests (option include du connecteur).

var HOO = {};

HOO.VERSION = "0.1.0";

HOO.version = function () {
   return HOO.VERSION;
};

// ---------------------------------------------------------------------------
// Statistiques robustes et seuils automatiques
// ---------------------------------------------------------------------------

// Plus petite largeur admise pour une rampe (évite les divisions par zéro).
HOO.EPS = 1e-4;

// Médiane m et écart-type robuste s = 1,4826·MAD d'un canal d'une Image.
HOO.robustStats = function (img, channel) {
   var c = channel || 0;
   var saved = img.selectedChannel;
   img.selectedChannel = c;
   try {
      var m = img.median();
      return { m: m, s: 1.4826 * img.MAD(m) };
   } finally {
      img.selectedChannel = saved;
   }
};

// Centile p (0–100) d'un canal, par histogramme de 65536 cases sur [0, 1].
HOO.percentile = function (img, p, channel) {
   var N = 65536;
   var n = img.width * img.height;
   var a = new Float32Array(n);
   img.getSamples(a, img.bounds, channel || 0);
   var hist = new Uint32Array(N);
   for (var i = 0; i < n; i++) {
      var v = a[i];
      var k = v <= 0 ? 0 : (v >= 1 ? N - 1 : Math.floor(v * (N - 1)));
      hist[k]++;
   }
   var target = Math.max(1, Math.ceil(p / 100 * n));
   var cum = 0;
   for (var b = 0; b < N; b++) {
      cum += hist[b];
      if (cum >= target)
         return b / (N - 1);
   }
   return 1;
};

// Seuils de la composition, calculés depuis le fond de chaque canal :
//   noirHa  = m(Ha) + kN·s(Ha)         blancHa  = centile pW de Ha
//   seuilO  = m(O_n) + kO·s(O_n)       ampO     = kA·s(O_n)
//   porteO  = m(O_smooth) + kG·s(O_smooth)   largeurO = wG·s(O_smooth)
// Un paramètre numérique de même nom (p.noirHa, p.porteO…) force la valeur (mode manuel).
// chans : { Ha, O_n, O_smooth } (objets Image, canal 0).
HOO.thresholds = function (chans, p) {
   function manual(name) {
      return typeof p[name] === "number" && isFinite(p[name]);
   }
   var ha = HOO.robustStats(chans.Ha);
   var on = HOO.robustStats(chans.O_n);
   var os = HOO.robustStats(chans.O_smooth);

   var t = {
      noirHa: manual("noirHa") ? p.noirHa : ha.m + p.kN * ha.s,
      blancHa: manual("blancHa") ? p.blancHa : HOO.percentile(chans.Ha, p.pW),
      seuilO: manual("seuilO") ? p.seuilO : on.m + p.kO * on.s,
      ampO: manual("ampO") ? p.ampO : p.kA * on.s,
      porteO: manual("porteO") ? p.porteO : os.m + p.kG * os.s,
      largeurO: manual("largeurO") ? p.largeurO : p.wG * os.s
   };
   t.ampO = Math.max(t.ampO, HOO.EPS);
   t.largeurO = Math.max(t.largeurO, HOO.EPS);
   t.blancHa = Math.max(t.blancHa, t.noirHa + HOO.EPS);
   return t;
};

// ---------------------------------------------------------------------------
// Outils sur les vues (fenêtres cachées)
// ---------------------------------------------------------------------------

HOO.hasSXT = function () { return typeof StarXTerminator === "function"; };
HOO.hasNXT = function () { return typeof NoiseXTerminator === "function"; };

// Fusionne les réglages donnés avec des valeurs par défaut (copie superficielle).
HOO.withDefaults = function (p, defaults) {
   var r = {};
   for (var k in defaults) r[k] = defaults[k];
   if (p) for (var k2 in p) r[k2] = p[k2];
   return r;
};

// Selon les versions, viewById rend null ou une vue « nulle » (isNull) quand l'id n'existe pas.
HOO.viewExists = function (id) {
   var v = View.viewById(id);
   return v !== null && v !== undefined && !v.isNull;
};

HOO._uidCounter = 0;
// Identifiant de vue libre, préfixé pour reconnaître les vues du script.
HOO.uid = function (base) {
   var id;
   do {
      id = "_hoo_" + base + "_" + (++HOO._uidCounter);
   } while (HOO.viewExists(id));
   return id;
};

HOO.checkAbort = function () {
   processEvents();
   if (console.abortRequested)
      throw new Error("Traitement annulé par l'utilisateur.");
};

// Crée une nouvelle fenêtre cachée par PixelMath sur srcView.
// colorSpace : 0 = comme la cible, 1 = RGB, 2 = niveaux de gris.
HOO.newImage = function (srcView, expr, base, colorSpace) {
   var id = HOO.uid(base);
   var pm = new PixelMath;
   pm.expression = expr;
   pm.useSingleExpression = true;
   pm.createNewImage = true;
   pm.showNewImage = false;
   pm.newImageId = id;
   pm.newImageColorSpace = colorSpace === undefined ? 0 : colorSpace;
   pm.newImageSampleFormat = 4; // f32
   pm.truncate = true;
   pm.truncateLower = 0;
   pm.truncateUpper = 1;
   pm.rescale = false;
   if (!pm.executeOn(srcView, false))
      throw new Error("PixelMath a échoué : " + expr);
   var w = ImageWindow.windowById(id);
   if (!w || w.isNull)
      throw new Error("Vue PixelMath introuvable : " + id);
   return w;
};

HOO.stretchMAS = function (view, p, saturation) {
   var P = new MultiscaleAdaptiveStretch;
   P.targetBackground = p.masTarget;
   P.aggressiveness = p.masAggressiveness;
   P.dynamicRangeCompression = p.masDRC;
   P.contrastRecovery = p.masContrastRecovery > 0;
   P.contrastRecoveryIntensity = p.masContrastRecovery;
   P.saturationEnabled = !!saturation;
   if (p.masROI) {
      var s = p.scale;
      P.backgroundROIEnabled = true;
      P.backgroundROIX0 = Math.round(p.masROI[0] * s);
      P.backgroundROIY0 = Math.round(p.masROI[1] * s);
      P.backgroundROIWidth = Math.max(8, Math.round(p.masROI[2] * s));
      P.backgroundROIHeight = Math.max(8, Math.round(p.masROI[3] * s));
   } else {
      P.backgroundROIEnabled = false;
   }
   HOO.checkAbort();
   if (!P.executeOn(view, false))
      throw new Error("MultiscaleAdaptiveStretch a échoué sur " + view.id);
};

// Retire les étoiles de view (unscreen). Avec wantStars, rend la fenêtre cachée des étoiles.
HOO.removeStars = function (view, wantStars) {
   var before = {};
   var ws = ImageWindow.windows;
   for (var i = 0; i < ws.length; i++) before[ws[i].mainView.id] = true;

   var P = new StarXTerminator;
   P.stars = !!wantStars;
   P.unscreen = true;
   P.overlap = 0.5;
   HOO.checkAbort();
   if (!P.executeOn(view, false))
      throw new Error("StarXTerminator a échoué sur " + view.id);

   // Fenêtres créées par SXT : on garde celle des étoiles si demandée, on ferme les autres.
   var stars = null;
   ws = ImageWindow.windows;
   for (var j = 0; j < ws.length; j++) {
      var w = ws[j];
      if (before[w.mainView.id]) continue;
      if (wantStars && stars === null) {
         w.hide();
         stars = w;
      } else {
         w.forceClose();
      }
   }
   if (wantStars && stars === null)
      throw new Error("StarXTerminator n'a pas produit de couche d'étoiles.");
   return stars;
};

HOO.denoise = function (view, amount, detail) {
   if (!HOO.hasNXT() || amount <= 0) return;
   var P = new NoiseXTerminator;
   P.denoise = amount;
   P.detail = detail;
   HOO.checkAbort();
   if (!P.executeOn(view, false))
      throw new Error("NoiseXTerminator a échoué sur " + view.id);
};

HOO.gaussian = function (view, sigma) {
   if (sigma <= 0) return;
   var P = new Convolution;
   P.mode = 0;       // Parametric
   P.sigma = sigma;
   P.shape = 2;      // gaussienne
   P.aspectRatio = 1;
   P.rotationAngle = 0;
   HOO.checkAbort();
   if (!P.executeOn(view, false))
      throw new Error("Convolution a échoué sur " + view.id);
};

// ---------------------------------------------------------------------------
// Étage A : canaux (lent, mis en cache par l'appelant)
// ---------------------------------------------------------------------------

HOO.DEFAULTS_A = {
   kLeak: 0.22,              // part du Hα qui fuit dans les pixels G et B
   masTarget: 0.12,          // MultiscaleAdaptiveStretch
   masAggressiveness: 0.7,
   masDRC: 0.4,
   masContrastRecovery: 1,
   masROI: null,             // [x0, y0, largeur, hauteur] en pleine résolution, ou null (auto)
   nxtHa: 0.5,               // NXT sur le Hα sans étoiles
   nxtO: 0.7,                // NXT sur l'OIII sans étoiles (base de O_smooth)
   nxtOn: 0.95,              // NXT sur l'OIII fin (O_n)
   nxtOnDetail: 0.1,
   sigmaSmooth: 12,          // px, pleine résolution
   sigmaFine: 2.5,
   scale: 1                  // facteur de réduction (aperçu) : rayons et ROI multipliés
};

// Calcule les canaux étirés et sans étoiles depuis un master RGB linéaire.
// Rend { Ha_sl, O_n, O_smooth, starsRGB } : des ImageWindow cachées, à libérer
// avec HOO.disposeChannels. La vue source n'est jamais modifiée.
HOO.stageA = function (srcView, params) {
   var p = HOO.withDefaults(params, HOO.DEFAULTS_A);
   if (!srcView.image.isColor)
      throw new Error("L'image doit être un master RGB couleur (linéaire).");
   if (!HOO.hasSXT())
      throw new Error("StarXTerminator est requis : il n'est pas installé.");

   var temps = [];   // fenêtres intermédiaires à fermer dans tous les cas
   var out = {};
   try {
      // 1. Extraction du Hα linéaire et mesure de son fond.
      var ha = HOO.newImage(srcView, "$T[0]", "Ha", 2);
      out.Ha_sl = ha;
      var fondHa = HOO.robustStats(ha.mainView.image).m;

      // 2. OIII corrigé de la fuite du Hα.
      var o = HOO.newImage(srcView,
         "max(0, ($T[1] + $T[2])/2 - " + p.kLeak + "*($T[0] - " + fondHa + "))", "O", 2);
      out.O_smooth = o;

      // 3. Étirement séparé, sans saturation.
      HOO.stretchMAS(ha.mainView, p, false);
      HOO.stretchMAS(o.mainView, p, false);

      // 4. Étoiles RGB naturelles : copie étirée (saturation MAS active), puis SXT.
      var rgb = HOO.newImage(srcView, "$T", "RGB", 0);
      temps.push(rgb);
      HOO.stretchMAS(rgb.mainView, p, true);
      out.starsRGB = HOO.removeStars(rgb.mainView, true);

      // 5. Canaux sans étoiles.
      HOO.removeStars(ha.mainView, false);
      HOO.removeStars(o.mainView, false);

      // 6. OIII fin : copie de l'OIII sans étoiles, NXT fort, petit flou.
      var on = HOO.newImage(o.mainView, "$T", "O_n", 2);
      out.O_n = on;
      HOO.denoise(on.mainView, p.nxtOn, p.nxtOnDetail);
      HOO.gaussian(on.mainView, p.sigmaFine * p.scale);

      // 7. Débruitage du Hα et de l'OIII, puis OIII lissé.
      HOO.denoise(ha.mainView, p.nxtHa, 0.15);
      HOO.denoise(o.mainView, p.nxtO, 0.15);
      HOO.gaussian(o.mainView, p.sigmaSmooth * p.scale);

      return out;
   } catch (e) {
      HOO.disposeChannels(out);
      throw e;
   } finally {
      for (var i = 0; i < temps.length; i++)
         if (!temps[i].isNull) temps[i].forceClose();
   }
};

HOO.disposeChannels = function (ch) {
   if (!ch) return;
   for (var k in ch)
      if (ch[k] && ch[k].isNull === false)
         ch[k].forceClose();
};

// ---------------------------------------------------------------------------
// Étage B : composition (rapide, PixelMath + LHE)
// ---------------------------------------------------------------------------

// Réglages communs aux préréglages : seuils automatiques et contraste local.
// Les valeurs k sont PROVISOIRES : elles seront calibrées sur IC 405 (étape 6 du plan).
HOO.DEFAULTS_B = {
   kN: -0.5,  pW: 99.9,          // point noir / point blanc du Hα
   kO: 0.5,   kA: 5,             // seuil et largeur de rampe de l'OIII fin
   kG: 0,     wG: 3,             // porte et largeur de l'OIII lissé
   lhe1: true, lhe1Radius: 128, lhe1Slope: 1.5, lhe1Amount: 0.35,
   lhe2: true, lhe2Radius: 40,  lhe2Slope: 1.4, lhe2Amount: 0.25,
   scale: 1
};

// Coefficients de couleur (voir la spécification, formules « Orange v3 »).
HOO.PRESETS = {
   orangeV3: HOO.withDefaults({
      gammaHa: 0.3, gammaO: 0.5,
      aR: 0.15,                  // baisse du rouge là où il y a de l'OIII
      gH: 0.56, gA: 0.1, gO: 0.26,
      bH: 0.07, bO: 1, aB: 0.4,  // aB : baisse du bleu de l'OIII là où le Hα est fort
      b: 0.095, skyR: 1, skyG: 0.97, skyB: 0.9
   }, HOO.DEFAULTS_B),
   classic: HOO.withDefaults({
      gammaHa: 0.3, gammaO: 0.5,
      aR: 0,
      gH: 0, gA: 0, gO: 1,
      bH: 0, bO: 1, aB: 0,
      b: 0, skyR: 1, skyG: 1, skyB: 1
   }, HOO.DEFAULTS_B)
};

HOO.lhe = function (view, radius, slope, amount) {
   var P = new LocalHistogramEqualization;
   P.radius = Math.max(8, Math.round(radius));
   P.slopeLimit = slope;
   P.amount = amount;
   P.circularKernel = true;
   HOO.checkAbort();
   if (!P.executeOn(view, false))
      throw new Error("LocalHistogramEqualization a échoué sur " + view.id);
};

// Nombre écrit pour PixelMath (pas de notation exponentielle ambiguë).
HOO.num = function (x) {
   return Number(x).toFixed(8);
};

// Compose l'image HOO sans étoiles depuis les canaux de l'étage A.
// p : un préréglage (HOO.PRESETS.*), éventuellement modifié ; seuils manuels possibles.
// Rend { window, thresholds } ; window est une ImageWindow cachée à fermer par l'appelant.
HOO.stageB = function (ch, params) {
   var p = HOO.withDefaults(params, HOO.PRESETS.orangeV3);
   var n = HOO.num;
   var t = HOO.thresholds({
      Ha: ch.Ha_sl.mainView.image,
      O_n: ch.O_n.mainView.image,
      O_smooth: ch.O_smooth.mainView.image
   }, p);

   var idHa = ch.Ha_sl.mainView.id, idOn = ch.O_n.mainView.id, idOs = ch.O_smooth.mainView.id;
   var hW = null, ogW = null, out = null;
   try {
      // h : Hα normalisé puis courbé.
      hW = HOO.newImage(ch.Ha_sl.mainView,
         "mtf(" + n(p.gammaHa) + ", min(1, max(0, (" + idHa + " - " + n(t.noirHa) + ")/" + n(t.blancHa - t.noirHa) + ")))",
         "h", 2);
      var idH = hW.mainView.id;

      // O_g : OIII fin, limité aux zones où l'OIII lissé a du signal et où le Hα est présent.
      ogW = HOO.newImage(ch.Ha_sl.mainView,
         "mtf(" + n(p.gammaO) + ", min(1, max(0, (" + idOn + " - " + n(t.seuilO) + ")/" + n(t.ampO) + ")))" +
         " * min(1, max(0, (" + idOs + " - " + n(t.porteO) + ")/" + n(t.largeurO) + "))" +
         " * min(1, 2*" + idH + ")",
         "Og", 2);
      var idOg = ogW.mainView.id;

      var k = n(0.95 * (1 - p.b));
      var R = n(p.skyR * p.b) + " + " + k + "*" + idH + "*(1 - " + n(p.aR) + "*" + idOg + ")";
      var G = n(p.skyG * p.b) + " + " + k + "*(" + n(p.gH) + "*" + idH + "*(1 - " + n(p.gA) + "*" + idOg + ") + " +
         n(p.gO) + "*" + idOg + ")";
      var B = n(p.skyB * p.b) + " + " + k + "*(" + n(p.bH) + "*" + idH + " + " + n(p.bO) + "*" + idOg +
         "*(1 - " + n(p.aB) + "*" + idH + "))";

      var id = HOO.uid("HOO_sl");
      var pm = new PixelMath;
      pm.useSingleExpression = false;
      pm.expression = R;
      pm.expression1 = G;
      pm.expression2 = B;
      pm.createNewImage = true;
      pm.showNewImage = false;
      pm.newImageId = id;
      pm.newImageColorSpace = 1; // RGB
      pm.newImageSampleFormat = 4;
      pm.truncate = true;
      pm.truncateLower = 0;
      pm.truncateUpper = 1;
      pm.rescale = false;
      if (!pm.executeOn(ch.Ha_sl.mainView, false))
         throw new Error("PixelMath (composition HOO) a échoué.");
      out = ImageWindow.windowById(id);
      if (!out || out.isNull)
         throw new Error("Vue de composition introuvable : " + id);

      // Contraste local, rayons mis à l'échelle de l'aperçu.
      if (p.lhe1) HOO.lhe(out.mainView, p.lhe1Radius * p.scale, p.lhe1Slope, p.lhe1Amount);
      if (p.lhe2) HOO.lhe(out.mainView, p.lhe2Radius * p.scale, p.lhe2Slope, p.lhe2Amount);

      return { window: out, thresholds: t };
   } catch (e) {
      if (out && !out.isNull) out.forceClose();
      throw e;
   } finally {
      if (hW && !hW.isNull) hW.forceClose();
      if (ogW && !ogW.isNull) ogW.forceClose();
   }
};

// ---------------------------------------------------------------------------
// Étoiles et chaîne complète
// ---------------------------------------------------------------------------

HOO.DEFAULTS_OUT = {
   starsSat: 0.45,      // saturation des étoiles autour de leur moyenne (1 = inchangée)
   starsF: 1,           // intensité des étoiles (1 = pleine, préférée)
   keepStarless: false, // garder aussi la vue sans étoiles
   show: true           // afficher les vues produites
};

// Ajoute les étoiles (désaturées) à hooView, en screen : 1 − (1 − HOO)·(1 − f·étoiles).
// starsView n'est pas modifiée.
HOO.addStars = function (hooView, starsView, params) {
   var p = HOO.withDefaults(params, HOO.DEFAULTS_OUT);
   var S = starsView.id, n = HOO.num;
   var mean = "((" + S + "[0] + " + S + "[1] + " + S + "[2])/3)";
   var star = "max(0, " + mean + " + " + n(p.starsSat) + "*(" + S + " - " + mean + "))";
   var pm = new PixelMath;
   pm.expression = "1 - (1 - $T)*(1 - " + n(p.starsF) + "*" + star + ")";
   pm.useSingleExpression = true;
   pm.createNewImage = false;
   pm.truncate = true;
   pm.truncateLower = 0;
   pm.truncateUpper = 1;
   pm.rescale = false;
   HOO.checkAbort();
   if (!pm.executeOn(hooView, false))
      throw new Error("PixelMath (recombinaison des étoiles) a échoué.");
};

// Premier identifiant libre parmi base, base_2, base_3…
HOO.freeId = function (base) {
   var id = base, i = 1;
   while (HOO.viewExists(id))
      id = base + "_" + (++i);
   return id;
};

// Chaîne complète : master RGB linéaire → vue <id>_HOO (et <id>_HOO_starless en option).
// params : préréglage (params.preset, « orangeV3 » par défaut) complété par les réglages
// des étages A et B et de DEFAULTS_OUT. La vue source n'est jamais modifiée.
// Rend { hoo, starless, thresholds } (starless vaut null sans keepStarless).
HOO.process = function (srcView, params) {
   params = params || {};
   if (!srcView.image.isColor)
      throw new Error("L'image doit être un master RGB couleur (linéaire).");
   var preset = HOO.PRESETS[params.preset || "orangeV3"];
   if (!preset)
      throw new Error("Préréglage inconnu : " + params.preset);
   var p = HOO.withDefaults(params,
      HOO.withDefaults(HOO.DEFAULTS_OUT, HOO.withDefaults(preset, HOO.DEFAULTS_A)));

   var ch = null, b = null, starless = null;
   try {
      ch = HOO.stageA(srcView, p);
      b = HOO.stageB(ch, p);
      if (p.keepStarless)
         starless = HOO.newImage(b.window.mainView, "$T", "HOO_sl_copy", 0);
      HOO.addStars(b.window.mainView, ch.starsRGB.mainView, p);

      b.window.mainView.id = HOO.freeId(srcView.id + "_HOO");
      if (starless)
         starless.mainView.id = HOO.freeId(srcView.id + "_HOO_starless");
      if (p.show) {
         b.window.show();
         if (starless) starless.show();
      }
      return { hoo: b.window, starless: starless, thresholds: b.thresholds };
   } catch (e) {
      if (b && !b.window.isNull) b.window.forceClose();
      if (starless && !starless.isNull) starless.forceClose();
      throw e;
   } finally {
      HOO.disposeChannels(ch);
   }
};
