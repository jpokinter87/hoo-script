// HOOCore.js : calculs du HOO Composer, sans interface.
// Chargé par HOOComposer.js (#include) et par les tests (option include du connecteur).

var HOO = {};

HOO.VERSION = "0.20.0";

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
//   noirHa  = m(Ha) + kN·s(Ha)         blancHa  = noirHa + fW·(centile pW de Ha − noirHa)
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
      blancHa: null,
      seuilO: manual("seuilO") ? p.seuilO : on.m + p.kO * on.s,
      ampO: manual("ampO") ? p.ampO : p.kA * on.s,
      porteO: manual("porteO") ? p.porteO : os.m + p.kG * os.s,
      largeurO: manual("largeurO") ? p.largeurO : p.wG * os.s
   };
   var fW = typeof p.fW === "number" ? p.fW : 1;
   t.blancHa = manual("blancHa") ? p.blancHa :
      t.noirHa + fW * (HOO.percentile(chans.Ha, p.pW) - t.noirHa);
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

// roi : [x0, y0, largeur, hauteur] dans les coordonnées de view, ou null (estimation de MAS).
HOO.stretchMAS = function (view, p, saturation, roi) {
   var P = new MultiscaleAdaptiveStretch;
   P.targetBackground = p.masTarget;
   P.aggressiveness = p.masAggressiveness;
   P.dynamicRangeCompression = p.masDRC;
   P.contrastRecovery = p.masContrastRecovery > 0;
   P.contrastRecoveryIntensity = p.masContrastRecovery;
   P.saturationEnabled = !!saturation;
   if (roi) {
      P.backgroundROIEnabled = true;
      P.backgroundROIX0 = roi[0];
      P.backgroundROIY0 = roi[1];
      P.backgroundROIWidth = roi[2];
      P.backgroundROIHeight = roi[3];
   } else {
      P.backgroundROIEnabled = false;
   }
   HOO.checkAbort();
   if (!P.executeOn(view, false))
      throw new Error("MultiscaleAdaptiveStretch a échoué sur " + view.id);
};

// Retire les étoiles de view (unscreen). Avec wantStars, rend la fenêtre cachée des étoiles.
// linear : image linéaire (unscreen coupé), comme dans la chaîne d'AstroWizard.
HOO.removeStars = function (view, wantStars, linear) {
   var before = {};
   var ws = ImageWindow.windows;
   for (var i = 0; i < ws.length; i++) before[ws[i].mainView.id] = true;

   var P = new StarXTerminator;
   P.stars = !!wantStars;
   P.unscreen = !linear;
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

// Région de fond : tuile carrée (côté size) dont la médiane, moyenne sur R, G et B,
// est la plus basse. Les bords (5 %) sont ignorés. La médiane écarte les étoiles.
// Rend [x0, y0, size, size] dans les coordonnées de view.
HOO.findBackgroundROI = function (view, size) {
   var img = view.image;
   var W = img.width, H = img.height;
   size = Math.max(8, Math.min(size, Math.floor(W / 2), Math.floor(H / 2)));
   var step = Math.max(4, Math.floor(size / 2));
   var mx = Math.floor(0.05 * W), my = Math.floor(0.05 * H);
   var best = Infinity, bx = mx, by = my;
   try {
      for (var y = my; y + size <= H - my; y += step)
         for (var x = mx; x + size <= W - mx; x += step) {
            img.selectedRect = new Rect(x, y, x + size, y + size);
            var m = 0;
            for (var c = 0; c < img.numberOfChannels; c++) {
               img.selectedChannel = c;
               m += img.median();
            }
            if (m < best) { best = m; bx = x; by = y; }
         }
   } finally {
      img.resetSelections();
   }
   return [bx, by, size, size];
};

// Région de fond utilisée par MAS, dans les coordonnées de srcView (qui peut être réduite).
HOO.resolveROI = function (srcView, p) {
   if (p.masROI === "auto")
      return HOO.findBackgroundROI(srcView, Math.round(p.roiSize * p.scale));
   if (p.masROI && p.masROI.length === 4) {
      var s = p.scale;
      return [Math.round(p.masROI[0] * s), Math.round(p.masROI[1] * s),
         Math.max(8, Math.round(p.masROI[2] * s)), Math.max(8, Math.round(p.masROI[3] * s))];
   }
   return null;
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
   masROI: "auto",           // région de fond pour MAS : "auto" (zone de ciel la plus sombre),
                             // [x0, y0, largeur, hauteur] en pleine résolution, ou null (MAS seul)
   roiSize: 400,             // côté de la région automatique, px pleine résolution
   nxtHa: 0.5,               // NXT sur le Hα sans étoiles
   nxtO: 0.7,                // NXT sur l'OIII sans étoiles (base de O_smooth)
   nxtOn: 0.95,              // NXT sur l'OIII fin (O_n)
   nxtOnDetail: 0.1,
   nxtRGB: 0.9,              // NXT sur l'entrée du mode NBN (HOO.nbnInput), comme AstroWizard
   sigmaSmooth: 12,          // px, pleine résolution
   sigmaFine: 2.5,
   scale: 1,                 // échelle de la source par rapport à la pleine résolution (ROI, rayons)
   bin: 1                    // aperçu : réduction entière appliquée APRÈS l'étirement
};

// Réduction entière (moyenne) d'une fenêtre, sur place.
HOO.binWindow = function (w, f) {
   if (f <= 1) return;
   var P = new IntegerResample;
   P.zoomFactor = -f;
   P.downsamplingMode = 0; // moyenne
   HOO.checkAbort();
   if (!P.executeOn(w.mainView, false))
      throw new Error("IntegerResample a échoué sur " + w.mainView.id);
};

// Calcule les canaux étirés et sans étoiles depuis un master RGB linéaire.
// Rend { Ha_sl, O_n, O_smooth, starsRGB, RGB_lin, bin } : des ImageWindow cachées (sauf bin,
// la réduction de l'aperçu), à libérer avec HOO.disposeChannels. La vue source n'est jamais modifiée.
HOO.stageA = function (srcView, params) {
   var p = HOO.withDefaults(params, HOO.DEFAULTS_A);
   if (!srcView.image.isColor)
      throw new Error("L'image doit être un master RGB couleur (linéaire).");
   if (!HOO.hasSXT())
      throw new Error("StarXTerminator est requis : il n'est pas installé.");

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

      // 3. Étirement séparé, sans saturation, sur une région de fond commune.
      var roi = HOO.resolveROI(srcView, p);
      // MAS s'adapte au bruit du fond : il étire donc toujours à la résolution de la source,
      // et l'aperçu ne réduit qu'ensuite (p.bin) ; les rayons suivent la réduction.
      HOO.stretchMAS(ha.mainView, p, false, roi);
      HOO.stretchMAS(o.mainView, p, false, roi);
      HOO.binWindow(ha, p.bin);
      HOO.binWindow(o, p.bin);
      var k = p.scale * ha.mainView.image.width / srcView.image.width;

      // 4. Étoiles RGB naturelles : copie étirée (saturation MAS active), puis SXT.
      var rgb = HOO.newImage(srcView, "$T", "RGB", 0);
      try {
         HOO.stretchMAS(rgb.mainView, p, true, roi);
         HOO.binWindow(rgb, p.bin);
         out.starsRGB = HOO.removeStars(rgb.mainView, true);
      } finally {
         rgb.forceClose();
      }

      // Copie linéaire du master, pleine taille : source de l'entrée du mode NBN (HOO.nbnInput).
      out.RGB_lin = HOO.newImage(srcView, "$T", "RGB_lin", 0);
      out.bin = p.bin;

      // 5. Canaux sans étoiles.
      HOO.removeStars(ha.mainView, false);
      HOO.removeStars(o.mainView, false);

      // 6. OIII fin : copie de l'OIII sans étoiles, NXT fort, petit flou.
      var on = HOO.newImage(o.mainView, "$T", "O_n", 2);
      out.O_n = on;
      HOO.denoise(on.mainView, p.nxtOn, p.nxtOnDetail);
      HOO.gaussian(on.mainView, p.sigmaFine * k);

      // 7. Débruitage du Hα et de l'OIII, puis OIII lissé.
      HOO.denoise(ha.mainView, p.nxtHa, 0.15);
      HOO.denoise(o.mainView, p.nxtO, 0.15);
      HOO.gaussian(o.mainView, p.sigmaSmooth * k);

      return out;
   } catch (e) {
      HOO.disposeChannels(out);
      throw e;
   }
};

// Étirement statistique lié, repris de l'historique de la référence AstroWizard de SH2-142 :
// point noir au minimum des trois canaux, même fonction de transfert pour les trois canaux
// (médiane moyenne → target), mêlée à 20 % d'un étirement de la luminance, puis
// normalisation par le maximum. Les rapports entre canaux, donc les teintes, sont gardés.
HOO.stretchLinked = function (view, target) {
   var t = HOO.num(target);
   function run(expr, symbols) {
      var pm = new PixelMath;
      pm.expression = expr;
      pm.useSingleExpression = true;
      pm.symbols = symbols;
      pm.use64BitWorkingImage = true;
      pm.createNewImage = false;
      pm.truncate = true;
      pm.truncateLower = 0;
      pm.truncateUpper = 1;
      pm.rescale = false;
      HOO.checkAbort();
      if (!pm.executeOn(view, false))
         throw new Error("PixelMath (étirement lié) a échoué sur " + view.id);
   }
   run("cr = 0.2126; cg = 0.7152; cb = 0.0722;\n" +
      "bp = min(min($T[0]), min($T[1]), min($T[2])); s = 1 - bp;\n" +
      "X = ($T - bp)/s;\n" +
      "Y = (cr*$T[0] + cg*$T[1] + cb*$T[2] - bp)/s;\n" +
      "mr = (med($T[0]) - bp)/s; mg = (med($T[1]) - bp)/s; mb = (med($T[2]) - bp)/s;\n" +
      "mc = (mr + mg + mb)/3;\n" +
      "Lk = ((mc - 1)*" + t + "*X)/(mc*(" + t + " + X - 1) - " + t + "*X);\n" +
      "mY = cr*mr + cg*mg + cb*mb;\n" +
      "Yp = ((mY - 1)*" + t + "*Y)/(mY*(" + t + " + Y - 1) - " + t + "*Y);\n" +
      "f = iif(Y <= 1.0e-10, 1, Yp/Y);\n" +
      "0.8*Lk + 0.2*X*f;",
      "cr,cg,cb,bp,s,X,Y,mr,mg,mb,mc,Lk,mY,Yp,f");
   run("$T/max(max($T[0]), max($T[1]), max($T[2]));", "");
};

// Courbe K d'AstroWizard, appliquée après l'étirement lié (éclaircit les tons moyens).
HOO.NBN_K_CURVE = [[0, 0], [0.075, 0.075], [0.15, 0.15], [0.3625, 0.58403], [0.7875, 0.9351], [1, 1]];

// Entrée du mode NBN, calculée au premier besoin et gardée dans ch :
// - RGB_st : RGB_lin passée dans SXT (mode linéaire), étirée par HOO.stretchLinked
//   (p.nbnTarget) puis par la courbe K, enfin réduite comme les canaux ; refaite si nbnTarget
//   change ;
// - RGB_n : RGB_st débruitée par NXT (p.nxtRGB) ; refaite si nxtRGB change.
// Le mode formules ne paie rien de tout cela, et changer de préréglage ne relance pas l'étage A.
HOO.nbnInput = function (ch, p) {
   if (!ch.RGB_st || ch.RGB_st.isNull || ch.RGB_stKey !== p.nbnTarget) {
      if (ch.RGB_st && !ch.RGB_st.isNull) ch.RGB_st.forceClose();
      if (ch.RGB_n && !ch.RGB_n.isNull) ch.RGB_n.forceClose();
      ch.RGB_st = ch.RGB_n = null;
      var st = HOO.newImage(ch.RGB_lin.mainView, "$T", "RGB_st", 0);
      try {
         HOO.removeStars(st.mainView, false, true);
         HOO.stretchLinked(st.mainView, p.nbnTarget);
         var C = new CurvesTransformation;
         C.K = HOO.NBN_K_CURVE;
         HOO.checkAbort();
         if (!C.executeOn(st.mainView, false))
            throw new Error("CurvesTransformation (courbe K) a échoué.");
         // Après l'étirement, comme à l'étage A : la réduction change le minimum et le maximum
         // des pixels, dont il dépend ; faite avant, elle rendait l'aperçu trop clair.
         HOO.binWindow(st, ch.bin || 1);
      } catch (e) {
         st.forceClose();
         throw e;
      }
      ch.RGB_st = st;
      ch.RGB_stKey = p.nbnTarget;
   }
   if (ch.RGB_n && !ch.RGB_n.isNull && ch.RGB_nKey === p.nxtRGB) return ch.RGB_n;
   if (ch.RGB_n && !ch.RGB_n.isNull) ch.RGB_n.forceClose();
   ch.RGB_n = null;
   var w = HOO.newImage(ch.RGB_st.mainView, "$T", "RGB_n", 0);
   try {
      HOO.denoise(w.mainView, p.nxtRGB, 0.15);
   } catch (e2) {
      w.forceClose();
      throw e2;
   }
   ch.RGB_n = w;
   ch.RGB_nKey = p.nxtRGB;
   return w;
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
// Calibrés le 2026-12-22 sur IC 405 (master linéaire, région de fond automatique) pour
// reproduire la v3 faite à la main : teinte Hα 31,7°, ciel 0,0898, cœur OIII ≈ 243°
// (mesures de tests/calib_ic405.js, sur les mêmes pixels que la v3).
HOO.DEFAULTS_B = {
   kN: -0.5,  pW: 99.99, fW: 1.24,  // point noir ; point blanc = noir + fW·(centile pW − noir)
   kO: 1.3,   kA: 7.3,              // seuil et largeur de rampe de l'OIII fin
   kG: 0.3,   wG: 1.75,             // porte et largeur de l'OIII lissé
   lhe1: true, lhe1Radius: 128, lhe1Slope: 1.5, lhe1Amount: 0.35,
   lhe2: true, lhe2Radius: 40,  lhe2Slope: 1.4, lhe2Amount: 0.25,
   scale: 1
};

// Réglages du mode NBN (« Classique »). Calibrés sur SH2-142 (2026-12-22), repris le 2026-12-23
// avec SH2-132 (volutes bleues). SH2-142 en pleine résolution, mesures de tests/measure_hoo.js :
// ciel L 0,062 (RGB 0,044/0,058/0,089), Hα 14,3° s 0,35 L 0,42, OIII 212,3° s 0,34 L 0,53,
// blanc/rouge/bleu 34/33/32 %, contre 0,069 ; 11,6° 0,35 0,44 ; 213,5° 0,33 0,52 ; 32/31/37 %
// pour la référence. Leviers : nbnO3Boost règle la part
// rouge/bleu ; nbnHaBlend lie les teintes du Hα et de l'OIII (gardé à la valeur d'AstroWizard),
// d'où hueHa pour le Hα seul ; contrastC > 0 fait basculer la répartition vers le rouge.
// Tous les préréglages les portent (inutilisés en mode formules), pour que chaque réglage du
// dialogue ait une valeur.
HOO.DEFAULTS_NBN = {
   nbnTarget: 0.15,                        // médiane visée par l'étirement lié de l'entrée NBN
   kNc: -2.5, contrastC: 0,                // point noir m_L + kNc·s_L, contraste (0 = aucun)
   nbnBlendMode: 1,                        // Blend_Mode1 (énumération 0)
   nbnO3Auto: true,                        // renfort de l'OIII cherché par HOO.nbnAutoBoost
   nbnHaBlend: 0.529, nbnO3Boost: 1.45, nbnShadowpoint: 1,
   nbnHighlight: 1.25, nbnBrightness: 0.92, nbnScnr: 0,
   satC: 5, hueHa: -15,                    // saturation de la nébuleuse, rotation du Hα (°)
   satFaint: 1, satLo: 0.12, satHi: 0.5,   // saturation du fond, montée vers satC entre ces luminances
   dimFaint: 0.6,                          // assombrissement du fond (même transition que la saturation)
   keepHa: 1,                              // part du Hα faible épargnée par satFaint et dimFaint
   satMax: 0.5,                            // plafond de (max − min)/max : pas d'aplats de bleu
   skyCR: 0.03, skyCG: 0.043, skyCB: 0.072 // piédestal du ciel ajouté après NBN (bleu nuit)
};

// method : "formulas" (composition PixelMath des canaux Hα/OIII, « Orange v3 ») ou
// "nbn" (NarrowbandNormalization sur le RGB sans étoiles, « Classique »).
// Coefficients de couleur (voir la spécification, formules « Orange v3 »).
HOO.PRESETS = {
   orangeV3: HOO.withDefaults({
      method: "formulas",
      gammaHa: 0.3, gammaO: 0.5,
      aR: 0.15,                  // baisse du rouge là où il y a de l'OIII
      gH: 0.56, gA: 0.1, gO: 0.26,
      bH: 0.07, bO: 1, aB: 0.4,  // aB : baisse du bleu de l'OIII là où le Hα est fort
      b: 0.095, skyR: 1, skyG: 0.97, skyB: 0.9
   }, HOO.withDefaults(HOO.DEFAULTS_NBN, HOO.DEFAULTS_B))
};

// Classique : NarrowbandNormalization sur une entrée étirée comme dans la chaîne d'AstroWizard
// (HOO.nbnInput), réglages HOO.DEFAULTS_NBN. Il garde les coefficients d'Orange v3,
// inutilisés en mode NBN.
HOO.PRESETS.classic = HOO.withDefaults({ method: "nbn" }, HOO.PRESETS.orangeV3);

HOO.lhe = function (view, radius, slope, amount) {
   var P = new LocalHistogramEqualization;
   P.radius = Math.max(16, Math.round(radius)); // LHE refuse moins de 16 px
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

// Applique sur place une expression PixelMath par canal, bornée à [0 ; 1].
HOO.applyRGB = function (view, exprs, symbols, what) {
   var pm = new PixelMath;
   pm.useSingleExpression = false;
   pm.expression = exprs[0];
   pm.expression1 = exprs[1];
   pm.expression2 = exprs[2];
   pm.symbols = symbols;
   pm.createNewImage = false;
   pm.truncate = true;
   pm.truncateLower = 0;
   pm.truncateUpper = 1;
   pm.rescale = false;
   HOO.checkAbort();
   if (!pm.executeOn(view, false))
      throw new Error("PixelMath (" + what + ") a échoué.");
};

// Compose l'image HOO sans étoiles depuis les canaux de l'étage A.
// p : un préréglage (HOO.PRESETS.*), éventuellement modifié ; seuils manuels possibles.
// Rend { window, thresholds } ; window est une ImageWindow cachée à fermer par l'appelant.
HOO.stageB = function (ch, params) {
   var p = HOO.withDefaults(params, HOO.PRESETS.orangeV3);
   if (p.method === "formulas") return HOO.stageBFormulas(ch, p);
   if (p.method === "nbn") return HOO.stageBNbn(ch, p);
   throw new Error("Mode de composition inconnu : " + p.method);
};

// Coefficients de luminance (Rec. 709), comme l'étirement d'AstroWizard.
HOO.LUMA = [0.2126, 0.7152, 0.0722];

// Expressions PixelMath (R, G, B) de l'étape couleur du mode NBN :
//  1. rotation de teinte de hueHa degrés autour de l'axe des gris, pondérée par
//     w = min(1, 2·(R − max(G, B))/(max − min)) : pleine de −30° à 30° de teinte, nulle
//     au-delà de ±60° (OIII). Rapporté à l'écart des canaux, il agit autant sur le Hα pâle
//     qui sort de NBN que sur un rouge vif ;
//  2. saturation autour de la moyenne des trois canaux : satFaint sous la luminance satLo,
//     satC au-dessus de satHi, transition douce entre les deux (le fond de ciel n'est pas
//     coloré). Bornée pixel par pixel : (max − min)/max ≤ satMax et aucun canal hors de
//     [0 ; 0,99]. La teinte est gardée, rien n'est écrêté ;
//  3. tons faibles multipliés par 1 − dimFaint, avec la même transition : les volutes
//     s'effacent sans que la nébuleuse brillante change ;
//     idKeep (HOO.nbnKeepExpr, facultatif) épargne le Hα faible : dimFaint y est réduit d'autant,
//     et la saturation des tons rouges y part de NBN_SAT_HA au lieu de satFaint ;
//  4. piédestal du ciel : sky + (1 − sky)·x.
HOO.NBN_COLOR_SYMBOLS = "w,hR,hG,hB,mm,hx,hn,k,g,sg";
HOO.nbnColorExprs = function (p, idKeep) {
   var n = HOO.num, keep = idKeep || "0";
   var th = p.hueHa * Math.PI / 180;
   var c = Math.cos(th), k = (1 - c) / 3, q = Math.sin(th) / Math.sqrt(3);
   var d = n(c + k), m = n(k - q), P = n(k + q);
   var rot = [[d, m, P], [P, d, m], [m, P, d]];
   var T = ["$T[0]", "$T[1]", "$T[2]"], H = ["hR", "hG", "hB"];
   var head = "w = min(1, max(0, 2*($T[0] - max($T[1], $T[2]))/" +
      "max(max($T[0], $T[1], $T[2]) - min($T[0], $T[1], $T[2]), 0.000001)));\n";
   for (var i = 0; i < 3; i++)
      head += H[i] + " = " + T[i] + " + w*(" + rot[i][0] + "*$T[0] + " + rot[i][1] + "*$T[1] + " +
         rot[i][2] + "*$T[2] - " + T[i] + ");\n";
   head += "mm = (hR + hG + hB)/3;\n" +
      "hx = max(hR, hG, hB); hn = min(hR, hG, hB);\n" +
      "g = min(1, max(0, (" + n(HOO.LUMA[0]) + "*$T[0] + " + n(HOO.LUMA[1]) + "*$T[1] + " + n(HOO.LUMA[2]) +
      "*$T[2] - " + n(p.satLo) + ")/" + n(Math.max(p.satHi - p.satLo, HOO.EPS)) + "));\n" +
      "g = g*g*(3 - 2*g);\n" +
      "sg = " + n(p.satFaint) + " + " + n(Math.max(0, Math.min(HOO.NBN_SAT_HA, p.satC) - p.satFaint)) + "*w*" + keep + ";\n" +
      "sg = sg + (" + n(p.satC) + " - sg)*g;\n" +
      "k = min(sg, max(0, 0.99 - mm)/max(hx - mm, 0.000001), " +
      n(p.satMax) + "*mm/max(hx - hn - " + n(p.satMax) + "*(hx - mm), 0.000001));\n";
   var sky = [p.skyCR, p.skyCG, p.skyCB], e = [];
   for (var j = 0; j < 3; j++)
      e.push(head + n(sky[j]) + " + " + n(1 - sky[j]) + "*(1 - " + n(p.dimFaint) + "*(1 - " + keep + ")*(1 - g))*(mm + k*(" + H[j] + " - mm))");
   return e;
};

// Saturation de départ du Hα faible épargné (sans dépasser satC).
HOO.NBN_SAT_HA = 3;

// Carte du Hα faible à épargner, sur l'image au point noir, avant NBN : excès du rouge sur le vert
// et le bleu, nul au ciel (0,01) et plein à 0,10, transition douce. Mesuré après NBN, dont la
// teinte bascule d'un pixel à l'autre dans les tons faibles, il donnerait des bords déchiquetés.
HOO.nbnKeepExpr = function (keepHa) {
   var f = "min(1, max(0, ($T[0] - max($T[1], $T[2]) - 0.01)/0.09))";
   return HOO.num(keepHa) + "*" + f + "^2*(3 - 2*" + f + ")";
};

// Dispersion maximale admise pour le ciel dans le point noir du mode NBN. Sur un champ rempli de
// nébulosité (SH2-132 : s_L = 0,063), s_L mesure la nébuleuse et non le ciel : le point noir
// tombait trop bas et le fond restait clair. SH2-142 (0,028) n'est pas concerné.
HOO.NBN_SKY_S_MAX = 0.03;

// Renfort automatique de l'OIII : équilibre visé, moyenne de B − R là où L > lum (SH2-142 rend
// 0,012 au renfort 1,45), et bornes de la recherche (pas de bleu fabriqué sans OIII).
HOO.NBN_AUTO = { balance: 0.012, lum: 0.15, min: 1, max: 1.7, size: 480, steps: 6 };

// Moyenne de B − R là où la luminance dépasse HOO.NBN_AUTO.lum ; NaN si aucun pixel.
HOO.blueRedBalance = function (img) {
   var r = new Rect(0, 0, img.width, img.height), a = [], s = 0, n = 0;
   for (var c = 0; c < 3; c++) {
      a.push(new Float32Array(img.width * img.height));
      img.getSamples(a[c], r, c);
   }
   for (var i = 0; i < a[0].length; i++)
      if (HOO.LUMA[0] * a[0][i] + HOO.LUMA[1] * a[1][i] + HOO.LUMA[2] * a[2][i] > HOO.NBN_AUTO.lum) {
         s += a[2][i] - a[0][i];
         n++;
      }
   return n ? s / n : NaN;
};

// Renfort de l'OIII qui donne à la cible l'équilibre bleu/rouge visé, par dichotomie sur une copie
// réduite de l'entrée NBN. Les couleurs sont celles du préréglage : le renfort ne dépend que de la
// cible, et les curseurs gardent leur effet. sL : statistiques de la luminance de src. Gardé dans ch.
HOO.nbnAutoBoost = function (ch, src, sL, p) {
   var key = p.nbnTarget + "/" + p.nxtRGB, A = HOO.NBN_AUTO, ref = HOO.PRESETS.classic;
   if (ch.o3AutoKey === key) return ch.o3Auto;
   var w = HOO.newImage(src.mainView, "$T", "bal", 0);
   try {
      var img = w.mainView.image;
      HOO.binWindow(w, Math.ceil(Math.max(img.width, img.height) / A.size));
      var q = HOO.withDefaults({ nbnO3Auto: false, lhe1: false, lhe2: false,
         noirC: sL.m + ref.kNc * Math.min(sL.s, HOO.NBN_SKY_S_MAX), nbnTarget: p.nbnTarget, nxtRGB: p.nxtRGB }, ref);
      function balance(boost) {
         q.nbnO3Boost = boost;
         var b = HOO.stageBNbn({ RGB_st: w, RGB_stKey: q.nbnTarget, RGB_n: w, RGB_nKey: q.nxtRGB }, q);
         try { return HOO.blueRedBalance(b.window.mainView.image); } finally { b.window.forceClose(); }
      }
      var boost = ref.nbnO3Boost;
      if (!isNaN(balance(boost))) {
         var lo = A.min, hi = A.max;
         for (var i = 0; i < A.steps; i++) {
            boost = (lo + hi) / 2;
            if (balance(boost) < A.balance) lo = boost; else hi = boost;
         }
         boost = (lo + hi) / 2;
      }
      ch.o3Auto = boost;
      ch.o3AutoKey = key;
      return boost;
   } finally {
      w.forceClose();
   }
};

// Mode NBN : NarrowbandNormalization sur le RGB sans étoiles débruité (HOO.nbnInput).
// Point noir noirC = m_L + kNc·min(s_L, NBN_SKY_S_MAX) (luminance ; p.noirC numérique l'impose),
// décalé par canal de m_c − m_L : le fond entre neutre dans NBN, sinon il en sort bleu. Contraste
// x + contrastC·x(1 − x)(2x − 1) (monotone pour |contrastC| ≤ 1, fixe 0, ½ et 1), NBN,
// couleur (HOO.nbnColorExprs), passes LHE. Rend { window, thresholds: { noirC }, o3Boost }.
HOO.stageBNbn = function (ch, p) {
   var n = HOO.num;
   var src = HOO.nbnInput(ch, p);
   var lw = null, out = null, keepW = null;
   try {
      lw = HOO.newImage(src.mainView,
         n(HOO.LUMA[0]) + "*$T[0] + " + n(HOO.LUMA[1]) + "*$T[1] + " + n(HOO.LUMA[2]) + "*$T[2]", "L", 2);
      var sL = HOO.robustStats(lw.mainView.image);
      var noirC = typeof p.noirC === "number" && isFinite(p.noirC) ? p.noirC : sL.m + p.kNc * Math.min(sL.s, HOO.NBN_SKY_S_MAX);
      noirC = Math.min(noirC, 1 - HOO.EPS);
      var o3Boost = p.nbnO3Auto ? HOO.nbnAutoBoost(ch, src, sL, p) : p.nbnO3Boost;

      // 1. Point noir et contraste, sur une copie (l'entrée sert de cache).
      out = HOO.newImage(src.mainView, "$T", "HOO_sl", 0);
      var ex = [];
      for (var c = 0; c < 3; c++) {
         var bc = Math.min(noirC + HOO.robustStats(src.mainView.image, c).m - sL.m, 1 - HOO.EPS);
         var x = "max(0, ($T[" + c + "] - (" + n(bc) + "))/" + n(1 - bc) + ")";
         ex.push(p.contrastC ? x + " + " + n(p.contrastC) + "*" + x + "*(1 - " + x + ")*(2*" + x + " - 1)" : x);
      }
      HOO.applyRGB(out.mainView, ex, "", "point noir du mode NBN");
      if (p.keepHa) keepW = HOO.newImage(out.mainView, HOO.nbnKeepExpr(p.keepHa), "Hk", 2);

      // 2. NarrowbandNormalization, palette HOO, luminosité sur Off.
      var N = new NarrowbandNormalization;
      N.palette = NarrowbandNormalization.Palette_HOO;
      N.lightness = NarrowbandNormalization.Lightness_Off;
      N.blendMode = [NarrowbandNormalization.Blend_Mode1, NarrowbandNormalization.Blend_Mode2,
         NarrowbandNormalization.Blend_Mode3][p.nbnBlendMode - 1];
      N.haBlend = p.nbnHaBlend;
      N.o3Boost = o3Boost;
      N.s2Boost = 1;
      N.shadowpoint = p.nbnShadowpoint;
      N.highlightReduction = p.nbnHighlight;
      N.brightness = p.nbnBrightness;
      N.scnr = p.nbnScnr;
      HOO.checkAbort();
      if (!N.executeOn(out.mainView, false))
         throw new Error("NarrowbandNormalization a échoué.");

      // 3. Teinte du Hα, saturation et ciel.
      if (p.hueHa || p.satC !== 1 || p.satFaint !== 1 || p.satMax < 1 || p.dimFaint || p.skyCR || p.skyCG || p.skyCB) {
         HOO.applyRGB(out.mainView, HOO.nbnColorExprs(p, keepW && keepW.mainView.id), HOO.NBN_COLOR_SYMBOLS, "couleur du mode NBN");
      }

      // 4. Contraste local, rayons mis à l'échelle de l'aperçu.
      if (p.lhe1) HOO.lhe(out.mainView, p.lhe1Radius * p.scale, p.lhe1Slope, p.lhe1Amount);
      if (p.lhe2) HOO.lhe(out.mainView, p.lhe2Radius * p.scale, p.lhe2Slope, p.lhe2Amount);

      return { window: out, thresholds: { noirC: noirC }, o3Boost: o3Boost };
   } catch (e2) {
      if (out && !out.isNull) out.forceClose();
      throw e2;
   } finally {
      if (lw && !lw.isNull) lw.forceClose();
      if (keepW && !keepW.isNull) keepW.forceClose();
   }
};

// Mode formules : composition PixelMath des canaux Hα et OIII (« Orange v3 »).
HOO.stageBFormulas = function (ch, p) {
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
// Rend { hoo, starless, thresholds, o3Boost } (starless vaut null sans keepStarless ; o3Boost :
// renfort appliqué, mode NBN seulement).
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
      return { hoo: b.window, starless: starless, thresholds: b.thresholds, o3Boost: b.o3Boost };
   } catch (e) {
      if (b && !b.window.isNull) b.window.forceClose();
      if (starless && !starless.isNull) starless.forceClose();
      throw e;
   } finally {
      HOO.disposeChannels(ch);
   }
};

// ---------------------------------------------------------------------------
// Aperçu : copie réduite, étage A en cache, étage B à chaque demande
// ---------------------------------------------------------------------------

HOO.PREVIEW_MAX = 1200;   // plus grand côté de la copie réduite, en px

// Réglages de l'étage A (dans les paramètres de HOO.process) : en changer refait le cache.
HOO.STAGE_A_KEYS = ["kLeak", "masTarget", "masAggressiveness", "masDRC", "masContrastRecovery",
   "masROI", "roiSize", "nxtHa", "nxtO", "nxtOn", "nxtOnDetail", "sigmaSmooth", "sigmaFine"];

// Calcule l'aperçu de srcView avec les réglages params (ceux de HOO.process).
// cache : objet gardé par l'appelant entre deux aperçus, libéré par HOO.disposePreview.
// L'étage A n'est recalculé que si la source ou un réglage de l'étage A a changé ; il étire
// en pleine résolution puis réduit d'un facteur entier (plus grand côté ≤ maxSize).
// Rend { window, thresholds, o3Boost, scale, timeA, timeB } (temps en s, timeA = 0 si cache réutilisé) ;
// window est une ImageWindow cachée (HOO avec étoiles) à fermer par l'appelant.
HOO.previewUpdate = function (cache, srcView, params, maxSize) {
   params = params || {};
   maxSize = maxSize || HOO.PREVIEW_MAX;
   if (!srcView.image.isColor)
      throw new Error("L'image doit être un master RGB couleur (linéaire).");
   var preset = HOO.PRESETS[params.preset || "orangeV3"];
   if (!preset)
      throw new Error("Préréglage inconnu : " + params.preset);
   var p = HOO.withDefaults(params,
      HOO.withDefaults(HOO.DEFAULTS_OUT, HOO.withDefaults(preset, HOO.DEFAULTS_A)));

   var keyParts = [srcView.id, srcView.image.width, srcView.image.height, maxSize];
   for (var i = 0; i < HOO.STAGE_A_KEYS.length; i++) keyParts.push(p[HOO.STAGE_A_KEYS[i]]);
   var key = JSON.stringify(keyParts);

   var timeA = 0;
   if (cache.key !== key) {
      HOO.disposePreview(cache);
      var t0 = Date.now();
      var img = srcView.image;
      var f = Math.ceil(Math.max(img.width, img.height) / maxSize);
      cache.ch = HOO.stageA(srcView, HOO.withDefaults({ scale: 1, bin: f }, p));
      cache.scale = cache.ch.Ha_sl.mainView.image.width / img.width;
      cache.key = key;
      timeA = (Date.now() - t0) / 1000;
   }

   var t1 = Date.now();
   var b = HOO.stageB(cache.ch, HOO.withDefaults({ scale: cache.scale }, p));
   try {
      HOO.addStars(b.window.mainView, cache.ch.starsRGB.mainView, p);
   } catch (e) {
      b.window.forceClose();
      throw e;
   }
   return { window: b.window, thresholds: b.thresholds, o3Boost: b.o3Boost, scale: cache.scale,
      timeA: timeA, timeB: (Date.now() - t1) / 1000 };
};

HOO.disposePreview = function (cache) {
   if (!cache) return;
   HOO.disposeChannels(cache.ch);
   cache.ch = null;
   cache.key = null;
};

// Zoom de l'affichage de l'aperçu (sur la copie réduite ; aucun calcul d'image).
// Niveau 0 : ajusté à la vue ; les autres, facteurs fixes. Calculs par axe, en pixels écran.
HOO.ZOOM_LEVELS = [0, 0.25, 0.5, 1, 2, 4];
HOO.ZOOM_LABELS = ["Ajusté", "1:4", "1:2", "1:1", "2:1", "4:1"];

// Facteur d'affichage d'un bitmap bw × bh dans une vue vw × vh.
HOO.zoomFactor = function (level, bw, bh, vw, vh) {
   return level === 0 ? Math.min(vw / bw, vh / bh) : HOO.ZOOM_LEVELS[level];
};

// Niveau fixe suivant (dir > 0, plus grand) ou précédent ; depuis « Ajusté » (facteur fitK),
// le premier niveau fixe au-delà de fitK dans le sens demandé, borné aux niveaux existants.
HOO.zoomStep = function (level, dir, fitK) {
   var last = HOO.ZOOM_LEVELS.length - 1;
   if (level !== 0) return Math.max(1, Math.min(last, level + (dir > 0 ? 1 : -1)));
   if (dir > 0) {
      for (var i = 1; i <= last; i++) if (HOO.ZOOM_LEVELS[i] > fitK) return i;
      return last;
   }
   for (var j = last; j >= 1; j--) if (HOO.ZOOM_LEVELS[j] < fitK) return j;
   return 1;
};

// Défilement borné à [0, size − view] (0 si l'image tient dans la vue).
HOO.clampScroll = function (pos, size, view) {
   return Math.max(0, Math.min(Math.round(pos), Math.max(0, size - view)));
};

// Position écran du bord de l'image : centrée si elle tient dans la vue, sinon décalée.
HOO.zoomOrigin = function (scroll, size, view) {
   return size <= view ? Math.floor((view - size) / 2) : -scroll;
};

// Nouveau défilement quand le facteur passe de k à k2, le point sous la souris (mouse)
// restant fixe autant que les bornes le permettent. bSize : taille du bitmap.
HOO.zoomAt = function (scroll, mouse, k, k2, bSize, view) {
   var u = (mouse - HOO.zoomOrigin(scroll, Math.round(bSize * k), view)) / k;
   return HOO.clampScroll(u * k2 - mouse, Math.round(bSize * k2), view);
};

// ---------------------------------------------------------------------------
// Analyse de la cible : préréglage conseillé et contrôle de l'entrée
// ---------------------------------------------------------------------------

// Seuils provisoires : deux cibles validées seulement (IC 405 : 0,163 ; SH2-142 : 0,264).
HOO.ANALYSIS = {
   step: 4,               // un pixel sur step, en x et en y
   nebulaSigma: 5,        // nébuleuse : Hα au-dessus du fond, en σ
   starPct: 99.5,         // centile de R au-delà duquel un pixel est une étoile
   oSigma: 3,             // OIII détecté, en σ
   kLeak: 0.22,           // fuite du Hα dans G et B, comme l'étage A
   minNebulaPct: 0.3,     // en dessous : pas de conseil
   orangeMax: 0.17,       // ΣO/ΣHa jusqu'où Orange v3 est net
   classicMin: 0.20,      // ΣO/ΣHa à partir duquel Classique est net
   maxBackground: 0.01    // médiane d'un master nettoyé, au plus
};

// Analyse la vue source linéaire (lue seulement), un pixel sur step en x et en y. Rend
// { background: [mR, mG, mB], nebulaPct, oRatio, oShare, suggestion, confidence, warnings } ;
// oRatio, oShare, suggestion et confidence valent null s'il y a trop peu de nébuleuse.
HOO.analyzeTarget = function (srcView, step) {
   var img = srcView.image, A = HOO.ANALYSIS;
   if (!img.isColor)
      throw new Error("L'image doit être un master RGB couleur (linéaire).");
   step = step || A.step;
   var W = img.width, H = img.height;
   var n = Math.ceil(W / step) * Math.ceil(H / step);
   var ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
   var line = new Float32Array(W);
   for (var y = 0, k = 0; y < H; y += step) {
      var rect = new Rect(0, y, W, y + 1), k0 = k;
      for (var c = 0; c < 3; c++) {
         img.getSamples(line, rect, c);
         k = k0;
         for (var x = 0; x < W; x += step) ch[c][k++] = line[x];
      }
   }
   function sorted(a) { return a.slice().sort(); }   // tableau typé : tri numérique
   function at(s, p) { return s[Math.floor(p * (s.length - 1))]; }
   function sigma(a, m) {
      return 1.4826 * at(a.map(function (v) { return Math.abs(v - m); }).sort(), 0.5);
   }

   var R = ch[0], sR = sorted(R), mR = at(sR, 0.5), star = at(sR, A.starPct / 100);
   var background = [mR, at(sorted(ch[1]), 0.5), at(sorted(ch[2]), 0.5)];
   var O = R.map(function (v, i) { return (ch[1][i] + ch[2][i]) / 2 - A.kLeak * (v - mR); });
   var mO = at(sorted(O), 0.5);
   var haMin = A.nebulaSigma * sigma(R, mR), oMin = A.oSigma * sigma(O, mO);

   var count = 0, countO = 0, sumHa = 0, sumO = 0;
   for (var i = 0; i < n; i++) {
      var ha = R[i] - mR, o = O[i] - mO;
      if (R[i] > star || ha <= haMin) continue;   // étoile ou fond
      count++;
      sumHa += ha;
      sumO += Math.max(0, o);
      if (o > oMin) countO++;
   }

   var r = {
      background: background, nebulaPct: 100 * count / n,
      oRatio: null, oShare: null, suggestion: null, confidence: null, rawStack: false, warnings: []
   };
   if (r.nebulaPct < A.minNebulaPct)
      r.warnings.push("Trop peu de nébuleuse détectée (gradient, mosaïque, champ rempli ou cible faible) : choisissez à l'œil.");
   else {
      r.oRatio = sumO / sumHa;
      r.oShare = 100 * countO / count;
      r.suggestion = r.oRatio < (A.orangeMax + A.classicMin) / 2 ? "orangeV3" : "classic";
      r.confidence = r.oRatio <= A.orangeMax || r.oRatio >= A.classicMin ? "nette" : "faible";
   }
   var maxBg = Math.max(background[0], background[1], background[2]);
   r.rawStack = maxBg > A.maxBackground;
   if (r.rawStack)
      r.warnings.push("Fond élevé (médiane " + maxBg.toFixed(3).replace(".", ",") +
         ") : empilement brut ? Le script attend un master nettoyé (gradient, SPCC, BXT, NXT).");
   return r;
};

// Texte riche de l'analyse, pour le dialogue.
HOO.analysisText = function (a) {
   var t = "Analyse : pas de conseil";
   if (a.suggestion)
      t = "Analyse : OIII ≈ " + a.oRatio.toFixed(2).replace(".", ",") + " × Hα (" + a.oShare.toFixed(0) +
         " % de la nébuleuse) → <b>" + HOO.PRESET_LABELS[a.suggestion] + "</b> conseillé" +
         (a.confidence === "faible" ? ", mais les deux peuvent convenir" : "") + " (seuils provisoires)";
   for (var i = 0; i < a.warnings.length; i++)
      t += '<br/><font color="#d07000">' + a.warnings[i] + "</font>";
   return t;
};

// ---------------------------------------------------------------------------
// Modèle de réglages du dialogue (testable sans interface)
// ---------------------------------------------------------------------------

// Préréglages proposés, dans l'ordre du sélecteur.
HOO.PRESET_NAMES = ["orangeV3", "classic"];
HOO.PRESET_LABELS = { orangeV3: "Orange v3", classic: "Classique", custom: "Personnalisé" };

// Seuils réglables à la main, par mode : <nom>_on (case cochée) et <nom>_val (valeur imposée).
HOO.MANUAL_THRESHOLDS_BY_MODE = {
   formulas: ["noirHa", "blancHa", "seuilO", "ampO", "porteO", "largeurO"],
   nbn: ["noirC"]
};
HOO.MANUAL_THRESHOLDS = HOO.MANUAL_THRESHOLDS_BY_MODE.formulas.concat(HOO.MANUAL_THRESHOLDS_BY_MODE.nbn);

// Seuils (calculés ou imposés) du mode method.
HOO.thresholdNames = function (method) {
   return HOO.MANUAL_THRESHOLDS_BY_MODE[method];
};

// Réglages affichés par le dialogue. type : "num" (curseur) ou "bool" (case).
// noPreset : ne compte pas pour reconnaître un préréglage.
// simple : visible aussi au niveau simplifié (sinon en mode expert seulement).
// modes : modes de composition où le réglage agit (tous si absent).
HOO.PARAMS = [
   { group: "A", key: "kLeak", label: "Fuite du Hα dans l'OIII", min: 0, max: 1, prec: 3, modes: ["formulas"] },
   { group: "A", key: "masTarget", label: "MAS : fond visé", min: 0.02, max: 0.4, prec: 3 },
   { group: "A", key: "masAggressiveness", label: "MAS : agressivité", min: 0, max: 1, prec: 2 },
   { group: "A", key: "masDRC", label: "MAS : compression", min: 0, max: 1, prec: 2 },
   { group: "A", key: "masContrastRecovery", label: "MAS : récupération du contraste", min: 0, max: 2, prec: 2 },
   { group: "A", key: "masROIAuto", label: "Région de fond automatique", type: "bool" },
   { group: "A", key: "roiSize", label: "Côté de la région de fond (px)", min: 50, max: 1000, prec: 0 },
   { group: "A", key: "nxtHa", label: "NXT sur le Hα", min: 0, max: 1, prec: 2, modes: ["formulas"] },
   { group: "A", key: "nxtO", label: "NXT sur l'OIII lissé", min: 0, max: 1, prec: 2, modes: ["formulas"] },
   { group: "A", key: "nxtOn", label: "NXT sur l'OIII fin", min: 0, max: 1, prec: 2, modes: ["formulas"] },
   { group: "A", key: "nxtOnDetail", label: "NXT OIII fin : détail", min: 0, max: 1, prec: 2, modes: ["formulas"] },
   { group: "A", key: "sigmaSmooth", label: "Flou de l'OIII lissé (σ px)", min: 0, max: 50, prec: 1, modes: ["formulas"] },
   { group: "A", key: "sigmaFine", label: "Flou de l'OIII fin (σ px)", min: 0, max: 10, prec: 2, modes: ["formulas"] },

   { group: "T", key: "kN", label: "Point noir Hα (kN)", min: -3, max: 5, prec: 2, simple: true, modes: ["formulas"] },
   { group: "T", key: "kNc", label: "Point noir (kNc)", min: -5, max: 5, prec: 2, simple: true, modes: ["nbn"] },
   { group: "T", key: "pW", label: "Point blanc Hα : centile", min: 90, max: 100, prec: 3, modes: ["formulas"] },
   { group: "T", key: "fW", label: "Point blanc Hα : marge (fW)", min: 0.5, max: 2, prec: 2, modes: ["formulas"] },
   { group: "T", key: "kO", label: "Seuil de l'OIII fin (kO)", min: -3, max: 10, prec: 2, modes: ["formulas"] },
   { group: "T", key: "kA", label: "Rampe de l'OIII fin (kA)", min: 0.5, max: 20, prec: 2, modes: ["formulas"] },
   { group: "T", key: "kG", label: "Porte de l'OIII lissé (kG)", min: -3, max: 10, prec: 2, modes: ["formulas"] },
   { group: "T", key: "wG", label: "Largeur de la porte (wG)", min: 0.1, max: 10, prec: 2, modes: ["formulas"] },

   { group: "B", key: "gammaHa", label: "Courbe du Hα (γ)", min: 0.01, max: 0.99, prec: 3, simple: true, modes: ["formulas"] },
   { group: "B", key: "gammaO", label: "Courbe de l'OIII (γ)", min: 0.01, max: 0.99, prec: 3, simple: true, modes: ["formulas"] },
   { group: "B", key: "aR", label: "R : baisse sous l'OIII (aR)", min: 0, max: 1, prec: 3, modes: ["formulas"] },
   { group: "B", key: "gH", label: "V : part du Hα (gH)", min: 0, max: 2, prec: 3, modes: ["formulas"] },
   { group: "B", key: "gA", label: "V : baisse sous l'OIII (gA)", min: 0, max: 1, prec: 3, modes: ["formulas"] },
   { group: "B", key: "gO", label: "V : part de l'OIII (gO)", min: 0, max: 2, prec: 3, modes: ["formulas"] },
   { group: "B", key: "bH", label: "B : part du Hα (bH)", min: 0, max: 2, prec: 3, modes: ["formulas"] },
   { group: "B", key: "bO", label: "B : part de l'OIII (bO)", min: 0, max: 2, prec: 3, modes: ["formulas"] },
   { group: "B", key: "aB", label: "B : baisse sous le Hα fort (aB)", min: 0, max: 1, prec: 3, modes: ["formulas"] },
   { group: "B", key: "b", label: "Piédestal du ciel (b)", min: 0, max: 0.3, prec: 3, simple: true, modes: ["formulas"] },
   { group: "B", key: "skyR", label: "Ciel : R", min: 0, max: 1.5, prec: 2, modes: ["formulas"] },
   { group: "B", key: "skyG", label: "Ciel : V", min: 0, max: 1.5, prec: 2, modes: ["formulas"] },
   { group: "B", key: "skyB", label: "Ciel : B", min: 0, max: 1.5, prec: 2, modes: ["formulas"] },

   { group: "N", key: "nbnTarget", label: "Entrée : médiane visée", min: 0.05, max: 0.4, prec: 3, modes: ["nbn"] },
   { group: "N", key: "nxtRGB", label: "Entrée : NXT", min: 0, max: 1, prec: 2, modes: ["nbn"] },
   { group: "N", key: "nbnBlendMode", label: "Mode de mélange (1 à 3)", min: 1, max: 3, prec: 0, modes: ["nbn"] },
   { group: "N", key: "nbnHaBlend", label: "Mélange du Hα", min: 0, max: 1, prec: 3, simple: true, modes: ["nbn"] },
   { group: "N", key: "nbnO3Auto", label: "Renfort de l'OIII automatique", type: "bool", simple: true, modes: ["nbn"] },
   { group: "N", key: "nbnO3Boost", label: "Renfort de l'OIII", min: 0.5, max: 2, prec: 3, simple: true, modes: ["nbn"] },
   { group: "N", key: "nbnShadowpoint", label: "Point d'ombre", min: 0, max: 1, prec: 3, modes: ["nbn"] },
   { group: "N", key: "nbnHighlight", label: "Réduction des hautes lumières", min: 0.5, max: 2, prec: 3, modes: ["nbn"] },
   { group: "N", key: "nbnBrightness", label: "Luminosité", min: 0.5, max: 2, prec: 3, simple: true, modes: ["nbn"] },
   { group: "N", key: "nbnScnr", label: "SCNR", min: 0, max: 1, prec: 2, modes: ["nbn"] },

   { group: "K", key: "contrastC", label: "Contraste (0 = aucun)", min: -1, max: 1, prec: 2, modes: ["nbn"] },
   { group: "K", key: "satC", label: "Saturation de la nébuleuse", min: 0, max: 8, prec: 2, simple: true, modes: ["nbn"] },
   { group: "K", key: "satFaint", label: "Saturation du fond", min: 0, max: 8, prec: 2, simple: true, modes: ["nbn"] },
   { group: "K", key: "dimFaint", label: "Assombrissement du fond", min: 0, max: 1, prec: 2, simple: true, modes: ["nbn"] },
   { group: "K", key: "keepHa", label: "Hα faible conservé", min: 0, max: 1, prec: 2, simple: true, modes: ["nbn"] },
   { group: "K", key: "satLo", label: "Fond : jusqu'à la luminance", min: 0, max: 1, prec: 2, modes: ["nbn"] },
   { group: "K", key: "satHi", label: "Nébuleuse : dès la luminance", min: 0, max: 1, prec: 2, modes: ["nbn"] },
   { group: "K", key: "satMax", label: "Saturation maximale", min: 0.1, max: 1, prec: 2, simple: true, modes: ["nbn"] },
   { group: "K", key: "hueHa", label: "Teinte du Hα (°)", min: -60, max: 60, prec: 1, modes: ["nbn"] },
   { group: "K", key: "skyCR", label: "Ciel : R", min: 0, max: 0.2, prec: 3, modes: ["nbn"] },
   { group: "K", key: "skyCG", label: "Ciel : V", min: 0, max: 0.2, prec: 3, modes: ["nbn"] },
   { group: "K", key: "skyCB", label: "Ciel : B", min: 0, max: 0.2, prec: 3, modes: ["nbn"] },

   { group: "C", key: "lhe1", label: "Passe LHE 1", type: "bool" },
   { group: "C", key: "lhe1Radius", label: "LHE 1 : rayon (px)", min: 16, max: 512, prec: 0 },
   { group: "C", key: "lhe1Slope", label: "LHE 1 : pente", min: 1, max: 5, prec: 2 },
   { group: "C", key: "lhe1Amount", label: "LHE 1 : quantité", min: 0, max: 1, prec: 2, simple: true },
   { group: "C", key: "lhe2", label: "Passe LHE 2", type: "bool" },
   { group: "C", key: "lhe2Radius", label: "LHE 2 : rayon (px)", min: 16, max: 512, prec: 0 },
   { group: "C", key: "lhe2Slope", label: "LHE 2 : pente", min: 1, max: 5, prec: 2 },
   { group: "C", key: "lhe2Amount", label: "LHE 2 : quantité", min: 0, max: 1, prec: 2, simple: true },

   { group: "S", key: "starsSat", label: "Saturation des étoiles", min: 0, max: 1.5, prec: 2, simple: true },
   { group: "S", key: "starsF", label: "Intensité des étoiles", min: 0.5, max: 1, prec: 2, simple: true },

   { group: "O", key: "keepStarless", label: "Garder aussi la vue sans étoiles", type: "bool", noPreset: true, simple: true }
];

// Le réglage d (entrée de HOO.PARAMS) agit-il dans le mode method ?
HOO.paramInMode = function (d, method) {
   return !d.modes || d.modes.indexOf(method) >= 0;
};

// Réglages complets d'un préréglage, à plat : étages A et B, sortie, seuils automatiques.
HOO.presetParams = function (name) {
   var p = HOO.withDefaults(HOO.DEFAULTS_OUT, HOO.withDefaults(HOO.PRESETS[name], HOO.DEFAULTS_A));
   delete p.scale;
   delete p.bin;
   delete p.show;
   delete p.masROI;
   p.masROIAuto = true;
   p.preset = name;
   p.expert = false;      // niveau de réglages du dialogue, hors préréglage
   for (var i = 0; i < HOO.MANUAL_THRESHOLDS.length; i++) {
      p[HOO.MANUAL_THRESHOLDS[i] + "_on"] = false;
      p[HOO.MANUAL_THRESHOLDS[i] + "_val"] = 0;
   }
   return p;
};

// Nom du préréglage dont s a toutes les valeurs, sinon "custom".
HOO.matchPreset = function (s) {
   for (var n = 0; n < HOO.PRESET_NAMES.length; n++) {
      var ref = HOO.presetParams(HOO.PRESET_NAMES[n]);
      var same = s.method === ref.method;
      for (var i = 0; i < HOO.PARAMS.length && same; i++) {
         var d = HOO.PARAMS[i];
         if (d.noPreset) continue;
         if (d.key === "nbnO3Boost" && s.nbnO3Auto) continue;   // valeur trouvée, pas choisie
         same = d.type === "bool" ? s[d.key] === ref[d.key] : Math.abs(s[d.key] - ref[d.key]) < 1e-9;
      }
      for (var j = 0; j < HOO.MANUAL_THRESHOLDS.length && same; j++)
         if (s[HOO.MANUAL_THRESHOLDS[j] + "_on"]) same = false;
      if (same) return HOO.PRESET_NAMES[n];
   }
   return "custom";
};

// Réglages du dialogue → paramètres de HOO.process.
HOO.toProcessParams = function (s) {
   var p = HOO.withDefaults(s, {});
   p.masROI = s.masROIAuto ? "auto" : null;
   delete p.masROIAuto;
   delete p.expert;
   for (var i = 0; i < HOO.MANUAL_THRESHOLDS.length; i++) {
      var t = HOO.MANUAL_THRESHOLDS[i];
      if (s[t + "_on"]) p[t] = s[t + "_val"];
      delete p[t + "_on"];
      delete p[t + "_val"];
   }
   return p;
};

HOO.SETTINGS_PREFIX = "HOOComposer/";
// Version des réglages mémorisés : 2 depuis le Classique refait avec NBN. Une version
// absente ou plus ancienne avec le Classique mémorisé repart du nouveau Classique.
HOO.SETTINGS_VERSION = 2;

// Clés mémorisées, sans préfixe.
HOO.settingsKeys = function () {
   var keys = ["preset", "expert"];
   for (var i = 0; i < HOO.PARAMS.length; i++) keys.push(HOO.PARAMS[i].key);
   for (var j = 0; j < HOO.MANUAL_THRESHOLDS.length; j++)
      keys.push(HOO.MANUAL_THRESHOLDS[j] + "_on", HOO.MANUAL_THRESHOLDS[j] + "_val");
   return keys;
};

HOO.settingType = function (s, key) {
   if (key === "preset") return DataType.UCString;
   return typeof s[key] === "boolean" ? DataType.Boolean : DataType.Real64;
};

HOO.saveSettings = function (s, prefix) {
   prefix = prefix || HOO.SETTINGS_PREFIX;
   var keys = HOO.settingsKeys();
   for (var i = 0; i < keys.length; i++)
      Settings.write(prefix + keys[i], HOO.settingType(s, keys[i]), s[keys[i]]);
   Settings.write(prefix + "settingsVersion", DataType.Int32, HOO.SETTINGS_VERSION);
};

// Réglages mémorisés ; une valeur absente prend celle du préréglage mémorisé (Orange v3 sinon).
// Réglages v1 du Classique : nouveau Classique, seul le niveau expert est gardé.
HOO.loadSettings = function (prefix) {
   prefix = prefix || HOO.SETTINGS_PREFIX;
   var name = Settings.read(prefix + "preset", DataType.UCString);
   if (!Settings.lastReadOK || !HOO.PRESETS[name]) name = "orangeV3";
   var s = HOO.presetParams(name);
   var version = Settings.read(prefix + "settingsVersion", DataType.Int32);
   if (!Settings.lastReadOK) version = 1;
   if (version < 2 && name === "classic") {   // ancien Classique : ses valeurs n'ont plus cours
      var expert = Settings.read(prefix + "expert", DataType.Boolean);
      if (Settings.lastReadOK) s.expert = expert;
      return s;
   }
   var keys = HOO.settingsKeys();
   for (var i = 1; i < keys.length; i++) {
      var v = Settings.read(prefix + keys[i], HOO.settingType(s, keys[i]));
      if (Settings.lastReadOK) s[keys[i]] = v;
      // Réglages d'avant le renfort automatique : un renfort choisi à la main reste imposé.
      else if (keys[i] === "nbnO3Auto") {
         var b = Settings.read(prefix + "nbnO3Boost", DataType.Real64);
         if (Settings.lastReadOK) s.nbnO3Auto = Math.abs(b - HOO.PRESETS[name].nbnO3Boost) < 1e-9;
      }
   }
   return s;
};
