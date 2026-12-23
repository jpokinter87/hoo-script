// Test de l'étage A (canaux) sur un recadrage de 600 px d'IC 405.

// Écart médian entre pixels voisins horizontaux (canal 0) : mesure du grain fin.
function roughness(img) {
   var n = img.width * img.height;
   var a = new Float32Array(n);
   img.getSamples(a, img.bounds, 0);
   var d = new Float32Array(n - 1);
   for (var i = 0; i < n - 1; i++) d[i] = Math.abs(a[i + 1] - a[i]);
   d.sort();
   return d[Math.floor(d.length / 2)];
}
function channelSamples(img, c) {
   var a = new Float32Array(img.width * img.height);
   img.getSamples(a, img.bounds, c);
   return a;
}

function sortedPercentile(a, p) {
   var b = Float32Array.from(a).sort();
   return b[Math.min(b.length - 1, Math.floor(p / 100 * b.length))];
}

// Entrée du mode NBN : copie linéaire passée dans SXT, étirement lié (RGB_st), puis NXT
// (RGB_n). Calculée au premier besoin ; RGB_st gardée tant que nbnTarget ne change pas,
// RGB_n tant que nxtRGB ne change pas.
function checkNbnInput(ch, info) {
   var opened = openWindowIds().length;
   var a = HOO.nbnInput(ch, { nxtRGB: 0.7, nbnTarget: 0.15 });
   var st = ch.RGB_st;
   assertTrue(st && !st.isNull && st.visible === false && st.mainView.image.isColor, "RGB_st : copie cachée en couleur");
   assertTrue(a !== st && a.mainView.image.isColor && a.visible === false, "entrée NBN : copie cachée en couleur");
   assertTrue(st.mainView.image.width === ch.Ha_sl.mainView.image.width, "RGB_st à la taille des canaux");
   assertTrue(openWindowIds().length === opened + 2, "entrée NBN : deux vues ajoutées");
   var m = HOO.robustStats(st.mainView.image, 1).m;
   info.push("RGB_st médiane G " + m.toFixed(3));
   assertTrue(m > 0.05 && m < 0.6, "RGB_st étirée");
   var rs = roughness(st.mainView.image), ra = roughness(a.mainView.image);
   info.push("rugosité RGB_st " + rs.toExponential(2) + " débruitée " + ra.toExponential(2));
   assertTrue(ra < rs, "entrée NBN débruitée");
   assertTrue(HOO.nbnInput(ch, { nxtRGB: 0.7, nbnTarget: 0.15 }) === a, "entrée NBN gardée en cache");
   var b = HOO.nbnInput(ch, { nxtRGB: 0.3, nbnTarget: 0.15 });
   assertTrue(b !== a && a.isNull !== false && ch.RGB_st === st, "nxtRGB changé : NXT refait, RGB_st gardée");
   var c = HOO.nbnInput(ch, { nxtRGB: 0.3, nbnTarget: 0.25 });
   assertTrue(c !== b && ch.RGB_st !== st, "nbnTarget changé : étirement refait");
   assertTrue(HOO.robustStats(ch.RGB_st.mainView.image, 1).m > m, "nbnTarget plus haut : RGB_st plus claire");
   assertTrue(openWindowIds().length === opened + 2, "entrée NBN : toujours deux vues ajoutées");
}

// L'aperçu (bin > 1) doit avoir la luminosité du calcul complet : l'étirement lié prend son point
// noir au pixel minimum, que la réduction remonte ; il doit donc être fait avant elle.
function test_nbnInputBin() {
   var S = 512, m = [];
   var lin = new ImageWindow(S, S, 3, 32, true, true, "hoo_test_nbnbin");
   try {
      var seed = 12345;
      function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
      var a = new Float32Array(S * S), r = new Rect(0, 0, S, S);
      lin.mainView.beginProcess(UndoFlag.NoSwapFile);
      for (var c = 0; c < 3; c++) {
         for (var i = 0; i < a.length; i++) {
            var x = (i % S - S / 2) / 60, y = (Math.floor(i / S) - S / 2) / 60;
            var g = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
            a[i] = 0.0008 + 0.0004 * Math.exp(-(x * x + y * y) / 2) + 0.00005 * g;
         }
         lin.mainView.image.setSamples(a, r, c);
      }
      lin.mainView.endProcess();
      [1, 4].forEach(function (bin) {
         var ch = { RGB_lin: HOO.newImage(lin.mainView, "$T", "RGB_lin", 0), bin: bin };
         try {
            var img = HOO.nbnInput(ch, { nxtRGB: 0, nbnTarget: 0.15 }).mainView.image, s = S / bin;
            assertTrue(img.width === s, "entrée NBN réduite " + bin + " fois");
            // Moyenne, et non médiane : la réduction la conserve malgré le bruit.
            m.push(img.mean(new Rect(0.4375 * s, 0.4375 * s, 0.5625 * s, 0.5625 * s), 1, 1));
         } finally {
            HOO.disposeChannels(ch);
         }
      });
   } finally {
      lin.forceClose();
   }
   assertNear(m[1], m[0], 0.002, "nébuleuse aussi claire dans l'aperçu qu'au complet");
   return pass("nbnInput, aperçu fidèle") + " (" + m[0].toFixed(3) + " / " + m[1].toFixed(3) + ")";
}

// Étirement lié (synthétique 32 × 32) : lignes 0–3 sombres (0,004), 4–27 fond gris (0,02),
// 28–31 zone rouge. Le fond va à la cible avant normalisation par le maximum.
function test_stretchLinked() {
   var S = 32, zone = [[0.004, 0.004, 0.004], [0.02, 0.02, 0.02], [0.2, 0.05, 0.05]];
   var w = new ImageWindow(S, S, 3, 32, true, true, HOO.uid("test_lin"));
   try {
      w.mainView.beginProcess();
      for (var c = 0; c < 3; c++) {
         var a = new Float32Array(S * S);
         for (var y = 0; y < S; y++)
            for (var x = 0; x < S; x++) a[y * S + x] = zone[y < 4 ? 0 : (y < 28 ? 1 : 2)][c];
         w.mainView.image.setSamples(a, new Rect(0, 0, S, S), c);
      }
      w.mainView.endProcess();
      HOO.stretchLinked(w.mainView, 0.15);
      var img = w.mainView.image;
      function at(y) { return [img.sample(16, y, 0), img.sample(16, y, 1), img.sample(16, y, 2)]; }
      var dark = at(1), bg = at(16), red = at(30);
      // Valeur attendue du rouge avant normalisation : même calcul que la formule documentée.
      var bp = 0.004, md = (0.02 - bp) / (1 - bp), t = 0.15, b = 0.2;
      function mtf(m, x) { return ((m - 1) * t * x) / (m * (t + x - 1) - t * x); }
      var r = [(0.2 - bp) / (1 - bp), (0.05 - bp) / (1 - bp), (0.05 - bp) / (1 - bp)];
      var Y = 0.2126 * r[0] + 0.7152 * r[1] + 0.0722 * r[2];
      var f = mtf(md, Y) / Y, maxPre = (1 - b) * mtf(md, r[0]) + b * r[0] * f;
      for (var k = 0; k < 3; k++) {
         assertNear(dark[k], 0, 1e-5, "étirement lié : zone sombre au point noir, canal " + k);
         assertNear(bg[k], t / maxPre, 1e-4, "étirement lié : fond à la cible puis normalisé, canal " + k);
      }
      assertNear(Math.max(red[0], red[1], red[2]), 1, 1e-5, "étirement lié : maximum normalisé à 1");
      assertTrue(red[0] > red[1] && Math.abs(red[1] - red[2]) < 1e-5, "étirement lié : la zone rouge reste rouge");
      return pass("étirement lié (fond " + bg[0].toFixed(4) + ")");
   } finally {
      w.forceClose();
   }
}

function test_stageA() {
   var before = openWindowIds().length;
   var crop = openIC405Crop("hoo_test_crop");
   var ch = null;
   var info = [];
   try {
      var t0 = Date.now();
      ch = HOO.stageA(crop.mainView, {});
      var dt = (Date.now() - t0) / 1000;
      info.push("stageA 600 px : " + dt.toFixed(1) + " s");

      var names = ["Ha_sl", "O_n", "O_smooth", "starsRGB"];
      for (var i = 0; i < names.length; i++) {
         var w = ch[names[i]];
         assertTrue(w && !w.isNull, names[i] + " existe");
         assertTrue(w.mainView.image.width === 600 && w.mainView.image.height === 600, names[i] + " fait 600 × 600");
         assertTrue(w.visible === false, names[i] + " reste cachée");
      }
      assertTrue(!ch.Ha_sl.mainView.image.isColor, "Ha_sl en niveaux de gris");
      assertTrue(!ch.O_n.mainView.image.isColor && !ch.O_smooth.mainView.image.isColor, "O_n et O_smooth en niveaux de gris");
      assertTrue(ch.starsRGB.mainView.image.isColor, "étoiles en couleur");
      // RGB_lin : copie linéaire du master, pleine taille ; l'entrée NBN la réduit ensuite.
      assertTrue(ch.RGB_lin && !ch.RGB_lin.isNull && ch.RGB_lin.visible === false, "RGB_lin existe, cachée");
      assertTrue(ch.RGB_lin.mainView.image.isColor && ch.RGB_lin.mainView.image.width === 600, "RGB_lin en couleur, 600 px");
      assertNear(HOO.robustStats(ch.RGB_lin.mainView.image, 1).m, HOO.robustStats(crop.mainView.image, 1).m, 1e-6,
         "RGB_lin identique au master linéaire");
      assertTrue(ch.RGB_sl === undefined, "RGB_sl n'est plus gardée");

      // Hα étiré : fond proche de la cible MAS (0,12). Le recadrage est très nébuleux,
      // d'où une tolérance large.
      var ha = HOO.robustStats(ch.Ha_sl.mainView.image);
      info.push("Ha_sl médiane " + ha.m.toFixed(4) + " s " + ha.s.toFixed(4));
      assertTrue(ha.m > 0.08 && ha.m < 0.6, "médiane de Ha_sl plausible pour une image étirée");

      // Étoiles : couche presque noire, avec quelques points brillants.
      var st = ch.starsRGB.mainView.image;
      var stM = HOO.robustStats(st, 1).m;
      var stP = HOO.percentile(st, 99.9, 1);
      info.push("étoiles médiane " + stM.toFixed(4) + " P99.9 " + stP.toFixed(4));
      assertTrue(stM < 0.02, "fond de la couche d'étoiles quasi nul");
      assertTrue(stP > 0.1, "des étoiles brillantes dans la couche d'étoiles");

      // O_smooth (σ 12) est plus lisse que O_n (σ 2,5) : écart médian entre pixels voisins.
      var rn = roughness(ch.O_n.mainView.image);
      var rs = roughness(ch.O_smooth.mainView.image);
      info.push("rugosité O_n " + rn.toExponential(2) + " O_smooth " + rs.toExponential(2));
      assertTrue(rs < rn, "O_smooth plus lisse que O_n");

      checkNbnInput(ch, info);
   } finally {
      if (ch) HOO.disposeChannels(ch);
      crop.forceClose();
   }
   assertTrue(openWindowIds().length === before, "aucune fenêtre laissée ouverte (" + openWindowIds().join(",") + ")");
   return pass("stageA") + " (" + info.join(" ; ") + ")\n" + test_stretchLinked() + "\n" + test_nbnInputBin();
}
