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
