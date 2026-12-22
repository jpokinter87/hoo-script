// Calibrage des seuils automatiques sur IC 405 (étape 6 du plan) et mesures comparées
// avec la v3 faite à la main (ic405_HOO_orange_v3_starless.xisf).
// Les canaux pleine résolution restent ouverts entre deux appels (vues cachées _hoo_cal_*).

var IC405_V3_STARLESS = "/media/data_nvme/Seestar/S50_Pro/IC 405 (Flaming Star)/output/ic405_HOO_orange_v3_starless.xisf";
var CAL_IDS = { Ha_sl: "_hoo_cal_Ha_sl", O_n: "_hoo_cal_O_n", O_smooth: "_hoo_cal_O_smooth", starsRGB: "_hoo_cal_stars" };
var CAL_TARGET = "_hoo_cal_target";
var CAL_STRIDE = 4;

// Étage A pleine résolution (lent : à lancer en tâche de fond). Remplace les canaux
// de calibrage déjà ouverts ; la cible v3 n'est ouverte qu'une fois.
function calibPrepare(paramsA) {
   for (var k0 in CAL_IDS) {
      var old = ImageWindow.windowById(CAL_IDS[k0]);
      if (old && !old.isNull) old.forceClose();
   }
   var src = ImageWindow.open(IC405_LINEAR)[0];
   try {
      var t0 = Date.now();
      var ch = HOO.stageA(src.mainView, paramsA || {});
      for (var k in CAL_IDS) ch[k].mainView.id = CAL_IDS[k];
      // RGB_lin (entrée du mode NBN) ne sert pas au calibrage : la fermer, sinon elle reste ouverte.
      if (ch.RGB_lin) ch.RGB_lin.forceClose();
      var tg = ImageWindow.windowById(CAL_TARGET);
      if (!tg || tg.isNull) {
         tg = ImageWindow.open(IC405_V3_STARLESS)[0];
         tg.mainView.id = CAL_TARGET;
         tg.hide();
      }
      return "étage A pleine résolution : " + ((Date.now() - t0) / 1000).toFixed(0) + " s";
   } finally {
      src.forceClose();
   }
}

function calibChannels() {
   var ch = {};
   for (var k in CAL_IDS) {
      ch[k] = ImageWindow.windowById(CAL_IDS[k]);
      if (!ch[k] || ch[k].isNull) throw new Error("canal de calibrage absent : " + CAL_IDS[k]);
   }
   return ch;
}

function calibCleanup() {
   var ids = [CAL_TARGET];
   for (var k in CAL_IDS) ids.push(CAL_IDS[k]);
   for (var i = 0; i < ids.length; i++) {
      var w = ImageWindow.windowById(ids[i]);
      if (w && !w.isNull) w.forceClose();
   }
}

// Lignes échantillonnées (une ligne et une colonne sur CAL_STRIDE) d'un canal.
function sampledChannel(img, c) {
   var W = img.width, H = img.height, S = CAL_STRIDE;
   var nx = Math.floor(W / S), ny = Math.floor(H / S);
   var out = new Float32Array(nx * ny), row = new Float32Array(W), k = 0;
   for (var j = 0; j < ny; j++) {
      img.getSamples(row, new Rect(0, j * S, W, j * S + 1), c);
      for (var i = 0; i < nx; i++) out[k++] = row[i * S];
   }
   return out;
}

function quantile(arr, q) {
   var a = Float32Array.from(arr);
   a.sort();
   return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : NaN;
}

function hueDeg(r, g, b) {
   var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
   if (d <= 1e-6) return NaN;
   var h;
   if (mx === r) h = ((g - b) / d) % 6;
   else if (mx === g) h = (b - r) / d + 2;
   else h = (r - g) / d + 4;
   h *= 60;
   return h < 0 ? h + 360 : h;
}

// Masques communs (calculés depuis nos canaux) : Hα brillant hors cœur OIII, ciel, cœur OIII.
function calibMasks(ch) {
   var ha = sampledChannel(ch.Ha_sl.mainView.image, 0);
   var os = sampledChannel(ch.O_smooth.mainView.image, 0);
   var haHi = quantile(ha, 0.90), haLo = quantile(ha, 0.20);
   var osHi = quantile(os, 0.99), osMed = quantile(os, 0.5);
   var bright = [], sky = [], core = [];
   for (var i = 0; i < ha.length; i++) {
      if (ha[i] >= haHi && os[i] < osMed) bright.push(i);
      if (ha[i] <= haLo && os[i] <= osMed) sky.push(i);
      if (os[i] >= osHi) core.push(i);
   }
   return { bright: bright, sky: sky, core: core };
}

function measure(view, masks) {
   var img = view.image;
   var R = sampledChannel(img, 0), G = sampledChannel(img, 1), B = sampledChannel(img, 2);
   function medHue(idx) {
      var h = [];
      for (var i = 0; i < idx.length; i++) {
         var v = hueDeg(R[idx[i]], G[idx[i]], B[idx[i]]);
         if (!isNaN(v)) h.push(v);
      }
      return quantile(h, 0.5);
   }
   var L = [];
   for (var i = 0; i < masks.sky.length; i++) {
      var j = masks.sky[i];
      L.push((R[j] + G[j] + B[j]) / 3);
   }
   function medL(idx) {
      var l = [];
      for (var i = 0; i < idx.length; i++) l.push((R[idx[i]] + G[idx[i]] + B[idx[i]]) / 3);
      return quantile(l, 0.5);
   }
   var clip = 0;
   for (var k = 0; k < R.length; k++)
      if (R[k] >= 0.999 || G[k] >= 0.999 || B[k] >= 0.999) clip++;
   return {
      hueHa: medHue(masks.bright),
      skyL: quantile(L, 0.5),
      hueCore: medHue(masks.core),
      brightL: medL(masks.bright),
      coreL: medL(masks.core),
      clipPct: 100 * clip / R.length
   };
}

function fmtMeasure(m) {
   return "teinte Hα " + m.hueHa.toFixed(1) + "° ; ciel L " + m.skyL.toFixed(4) +
      " ; teinte cœur OIII " + m.hueCore.toFixed(1) + "° ; L Hα " + m.brightL.toFixed(3) +
      " ; L cœur " + m.coreL.toFixed(3) + " ; écrêté " + m.clipPct.toFixed(3) + " %";
}

// k qui redonnent les seuils absolus de la v3 sur nos canaux.
function calibDeriveK() {
   var ch = calibChannels();
   var ha = HOO.robustStats(ch.Ha_sl.mainView.image);
   var on = HOO.robustStats(ch.O_n.mainView.image);
   var os = HOO.robustStats(ch.O_smooth.mainView.image);
   var V3 = { noirHa: 0.11, blancHa: 0.74, seuilO: 0.131, ampO: 0.05, porteO: 0.127, largeurO: 0.012 };
   // Rang centile du point blanc 0,74 dans le Hα.
   var haS = sampledChannel(ch.Ha_sl.mainView.image, 0), below = 0;
   for (var i = 0; i < haS.length; i++) if (haS[i] < V3.blancHa) below++;
   return {
      stats: { Ha: ha, O_n: on, O_smooth: os },
      k: {
         kN: (V3.noirHa - ha.m) / ha.s,
         pW: 100 * below / haS.length,
         kO: (V3.seuilO - on.m) / on.s,
         kA: V3.ampO / on.s,
         kG: (V3.porteO - os.m) / os.s,
         wG: V3.largeurO / os.s
      }
   };
}

// Étage B + étoiles absentes : mesure du rendu sans étoiles face à la v3 sans étoiles.
function calibRun(params) {
   var ch = calibChannels();
   var masks = calibMasks(ch);
   var out = HOO.stageB(ch, HOO.withDefaults(params, HOO.PRESETS.orangeV3));
   try {
      var target = ImageWindow.windowById(CAL_TARGET);
      return {
         ours: measure(out.window.mainView, masks),
         target: measure(target.mainView, masks),
         thresholds: out.thresholds,
         n: { bright: masks.bright.length, sky: masks.sky.length, core: masks.core.length }
      };
   } finally {
      out.window.forceClose();
   }
}
