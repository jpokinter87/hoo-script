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

// Entrée du mode NBN : copie de RGB_sl débruitée par NXT, calculée au premier besoin et
// gardée dans les canaux tant que nxtRGB ne change pas.
function checkNbnInput(ch, info) {
   var opened = openWindowIds().length;
   var a = HOO.nbnInput(ch, { nxtRGB: 0.7 });
   assertTrue(a !== ch.RGB_sl && a.mainView.image.isColor && a.visible === false, "entrée NBN : copie cachée en couleur");
   assertTrue(openWindowIds().length === opened + 1, "entrée NBN : une seule vue ajoutée");
   var rs = roughness(ch.RGB_sl.mainView.image), ra = roughness(a.mainView.image);
   info.push("rugosité RGB_sl " + rs.toExponential(2) + " débruitée " + ra.toExponential(2));
   assertTrue(ra < rs, "entrée NBN débruitée");
   assertTrue(HOO.nbnInput(ch, { nxtRGB: 0.7 }) === a, "entrée NBN gardée en cache");
   var b = HOO.nbnInput(ch, { nxtRGB: 0.3 });
   assertTrue(b !== a && a.isNull !== false, "nxtRGB changé : nouvelle copie, l'ancienne fermée");
   assertTrue(openWindowIds().length === opened + 1, "entrée NBN : toujours une seule vue ajoutée");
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

      var names = ["Ha_sl", "O_n", "O_smooth", "starsRGB", "RGB_sl"];
      for (var i = 0; i < names.length; i++) {
         var w = ch[names[i]];
         assertTrue(w && !w.isNull, names[i] + " existe");
         assertTrue(w.mainView.image.width === 600 && w.mainView.image.height === 600, names[i] + " fait 600 × 600");
         assertTrue(w.visible === false, names[i] + " reste cachée");
      }
      assertTrue(!ch.Ha_sl.mainView.image.isColor, "Ha_sl en niveaux de gris");
      assertTrue(!ch.O_n.mainView.image.isColor && !ch.O_smooth.mainView.image.isColor, "O_n et O_smooth en niveaux de gris");
      assertTrue(ch.starsRGB.mainView.image.isColor, "étoiles en couleur");
      assertTrue(ch.RGB_sl.mainView.image.isColor, "RGB_sl en couleur");

      // RGB_sl est la copie RGB sans étoiles : remise des étoiles en screen, son centile
      // haut remonte nettement.
      var g = channelSamples(ch.RGB_sl.mainView.image, 1);
      var sg = channelSamples(ch.starsRGB.mainView.image, 1);
      var withStars = new Float32Array(g.length);
      for (var j = 0; j < g.length; j++) withStars[j] = 1 - (1 - g[j]) * (1 - sg[j]);
      var pSl = sortedPercentile(g, 99.9), pAll = sortedPercentile(withStars, 99.9);
      info.push("RGB_sl P99.9 " + pSl.toFixed(3) + " / avec étoiles " + pAll.toFixed(3));
      assertTrue(pSl < pAll - 0.05, "RGB_sl sans étoiles");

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
   return pass("stageA") + " (" + info.join(" ; ") + ")";
}
