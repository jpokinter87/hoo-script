// Tests de HOO Prep, sur images synthétiques (bruit gaussien à germe fixe).
// Inclure avant : assert.js, HOOCore.js, HOOPrepCore.js, fixtures.js, test_stats.js (noiseImage).

// Fenêtre RGB W × H cachée : fond bg, bruit sigma ; edit(a, W, H, c) modifie les pixels d'un canal.
function prepWindow(W, H, bg, sigma, edit, bits) {
   var w = new ImageWindow(W, H, 3, bits || 32, bits !== 16, true, HOO.uid("test_prep"));
   try {
      var v = w.mainView, r = new Rect(0, 0, W, H), a = new Float32Array(W * H);
      v.beginProcess(UndoFlag.NoSwapFile);
      for (var c = 0; c < 3; c++) {
         var img = noiseImage(W, H, bg, sigma, 200 + c);
         img.getSamples(a, r, 0);
         img.free();
         if (edit) edit(a, W, H, c);
         v.image.setSamples(a, r, c);
      }
      v.endProcess();
      return w;
   } catch (e) {
      w.forceClose();
      throw e;
   }
}

function edgeMarginsOf(W, H, edit) {
   var w = prepWindow(W, H, 0.03, 1e-4, edit);
   try {
      return PREP.edgeMargins(w.mainView.image);
   } finally {
      w.forceClose();
   }
}

function marginsText(m) { return [m.top, m.bottom, m.left, m.right].join("/"); }

function test_prep_edges_clean() {
   var m = edgeMarginsOf(900, 1000, null);
   assertTrue(marginsText(m) === "0/0/0/0", "image saine non recadrée : " + marginsText(m));
   // Bruit quantifié (pas proche du bruit, comme les empilements Seestar 16 bits).
   m = edgeMarginsOf(900, 1000, function (a) {
      for (var i = 0; i < a.length; i++) a[i] = Math.round(a[i] / 8e-5) * 8e-5;
   });
   assertTrue(marginsText(m) === "0/0/0/0", "bruit quantifié non recadré : " + marginsText(m));
   return pass("prep : image saine non recadrée");
}

function test_prep_edges_noisy() {
   // Bords bruités (× 2) : haut 40, gauche 64 ; bord vide : droite 24 ; bas sain.
   var m = edgeMarginsOf(900, 1000, function (a, W, H) {
      for (var y = 0; y < H; y++)
         for (var x = 0; x < W; x++) {
            var i = y * W + x;
            if (x >= W - 24) a[i] = 0;
            else if (y < 40 || x < 64) a[i] = 0.03 + 2 * (a[i] - 0.03);
         }
   });
   assertNear(m.top, 40, 8, "haut");
   assertNear(m.left, 64, 8, "gauche");
   assertNear(m.right, 24, 8, "droite");
   assertTrue(m.bottom === 0, "bas : " + m.bottom);
   return pass("prep : bords bruités et vides retrouvés");
}

function test_prep_edges_corner() {
   // Coin haut gauche abîmé, hors des 60 % centraux : 150 px de large, 32 de haut.
   var m = edgeMarginsOf(900, 1000, function (a, W) {
      for (var y = 0; y < 32; y++)
         for (var x = 0; x < 150; x++) {
            var i = y * W + x;
            a[i] = 0.03 + 3 * (a[i] - 0.03);
         }
   });
   assertTrue(m.top >= 24 && m.top <= 40, "coin retiré par le haut : " + marginsText(m));
   assertTrue(m.bottom === 0 && m.right === 0 && m.left === 0, "autres côtés intacts : " + marginsText(m));
   return pass("prep : coin abîmé retiré");
}

function test_prep_edges_nebula() {
   // Bruit qui croît lentement vers le bas (nébuleuse) : ce n'est pas un bord abîmé.
   var m = edgeMarginsOf(900, 1000, function (a, W, H) {
      for (var y = 0; y < H; y++)
         for (var x = 0; x < W; x++) {
            var i = y * W + x, k = y / H;
            a[i] = 0.03 + 0.01 * k + (1 + 0.6 * k) * (a[i] - 0.03);
         }
   });
   assertTrue(marginsText(m) === "0/0/0/0", "nébuleuse gardée : " + marginsText(m));
   return pass("prep : bruit de nébuleuse non pris pour un bord");
}

function test_prep_edges_too_wide() {
   var msg = "";
   try {
      edgeMarginsOf(900, 1000, function (a, W) {
         for (var i = 0; i < 200 * W; i++) a[i] = 0;
      });
   } catch (e) {
      msg = e.message;
   }
   assertTrue(msg.indexOf("Bord haut") === 0, "bord trop large refusé : " + msg);
   return pass("prep : bord trop large refusé");
}

function test_prep_crop() {
   var w = prepWindow(300, 200, 0.03, 1e-4, null);
   try {
      var ref = w.mainView.image.sample(30, 20, 1);
      PREP.crop(w, { top: 20, bottom: 8, left: 30, right: 16 });
      var img = w.mainView.image;
      assertTrue(img.width === 254 && img.height === 172, "dimensions " + img.width + " × " + img.height);
      assertTrue(img.sample(0, 0, 1) === ref, "pixels non décalés");
   } finally {
      w.forceClose();
   }
   return pass("prep : recadrage");
}

function test_prep_copy() {
   var before = openWindowIds().length;
   var w = prepWindow(64, 48, 0.03, 1e-4, null, 16), c = null;
   try {
      w.keywords = [new FITSKeyword("RA", "334.95", "")];
      c = PREP.workCopy(w);
      var a = w.mainView.image, b = c.mainView.image;
      assertTrue(b.bitsPerSample === 32 && b.isReal, "copie en 32 bits flottants : " + b.bitsPerSample);
      assertNear(b.sample(10, 10, 2), a.sample(10, 10, 2), 1e-6, "pixels copiés");
      assertTrue(c.keywords.length === 1 && c.keywords[0].name === "RA", "en-têtes copiés");
      var ref = a.sample(10, 10, 0);
      PREP.crop(c, { top: 8, bottom: 0, left: 0, right: 0 });
      assertTrue(a.height === 48 && a.bitsPerSample === 16 && a.sample(10, 10, 0) === ref, "source intacte");
   } finally {
      if (c) c.forceClose();
      w.forceClose();
   }
   assertTrue(openWindowIds().length === before, "aucune fenêtre laissée ouverte");
   return pass("prep : copie de travail");
}

function test_prep_sky() {
   // Ciel différent par canal, nébuleuse centrale couvrant environ 20 % de l'image.
   var sky = [0.0012, 0.0015, 0.0011];
   var w = prepWindow(1700, 1700, 0, 0, function (a, W, H, c) {
      var n = noiseImage(W, H, sky[c], 5e-5, 300 + c);
      n.getSamples(a, new Rect(0, 0, W, H), 0);
      n.free();
      for (var y = 0; y < H; y++)
         for (var x = 0; x < W; x++) {
            var d = Math.sqrt((x - W / 2) * (x - W / 2) + (y - H / 2) * (y - H / 2));
            if (d < 450) a[y * W + x] += 0.003 * (1 - d / 450);
         }
   });
   try {
      var s = PREP.skyLevels(w.mainView.image);
      for (var c = 0; c < 3; c++)
         assertNear(s[c], sky[c], 3e-6, "ciel du canal " + c);
   } finally {
      w.forceClose();
   }
   return pass("prep : niveau du ciel");
}

function prepError(f) {
   try { f(); } catch (e) { return e.message; }
   return "";
}

function test_prep_coordinates() {
   var w = prepWindow(64, 48, 0.03, 1e-4, null);
   try {
      function read(list) {
         w.keywords = list.map(function (k) { return new FITSKeyword(k[0], k[1], ""); });
         return PREP.readCoordinates(w);
      }
      var c = read([["RA", "334.9375"], ["DEC", "-56.2825"], ["XPIXSZ", "1.45"], ["FOCALLEN", "260."],
         ["DATE-OBS", "'2026-09-21T12:00:00.000'"]]);
      assertNear(c.ra, 334.9375, 1e-9, "RA");
      assertNear(c.dec, -56.2825, 1e-9, "DEC");
      assertNear(c.scale, 1.1503, 1e-4, "échelle");
      assertNear(c.jd, 2461305.0, 1e-6, "date julienne, lue en temps universel");
      assertTrue(c.missing.length === 0, "rien ne manque : " + c.missing);

      c = read([["RA", "0"], ["XPIXSZ", "1.45"]]);
      assertTrue(c.ra === 0 && c.jd === null, "RA nulle acceptée, date absente");
      assertTrue(c.missing.join() === "dec,scale", "manque : " + c.missing);
      // Angle sexagésimal : non lu, plutôt que tronqué à 22.
      c = read([["RA", "'22 19 45'"]]);
      assertTrue(c.ra === null, "RA sexagésimale signalée manquante : " + c.ra);

      var msg = prepError(function () { PREP.solve(w, c); });
      assertTrue(msg.indexOf("Coordonnées absentes") === 0 && msg.indexOf("DEC") > 0, "erreur claire : " + msg);
   } finally {
      w.forceClose();
   }
   return pass("prep : coordonnées de l'en-tête");
}

function test_prep_sensors() {
   var names = PREP.sensorNames();
   assertTrue(names.length >= 16 && names.indexOf("Sony IMX585") >= 0, "capteurs : " + names.join(", "));
   var v = PREP.sensorCurve("Sony IMX585").split(",").map(Number);
   assertTrue(v.length % 2 === 0 && v.every(isFinite) && v[0] === 400 && v[1] === 0.917, "courbe IMX585");
   var msg = prepError(function () { PREP.sensorCurve("Capteur X"); });
   assertTrue(msg.indexOf("Capteur inconnu") === 0, "capteur inconnu refusé : " + msg);
   return pass("prep : courbes des capteurs");
}

function test_prep_gradient() {
   // Rampe horizontale de 1e-3 sur toute la largeur. GradientCorrection n'en retire qu'une partie
   // (82 % ici) : on contrôle la mesure, retiré + restant = rampe, et que l'essentiel est parti.
   var W = 1700, slope = 1e-3;
   var w = prepWindow(W, W, 0.028, 5e-5, function (a, W, H) {
      for (var y = 0; y < H; y++)
         for (var x = 0; x < W; x++) a[y * W + x] += slope * x / W;
   });
   try {
      var g = PREP.gradient(w);
      var expected = slope * 5 * PREP.SKY.tile / W;   // entre les centres de la 1re et de la 6e tuile
      for (var c = 0; c < 3; c++) {
         var m = PREP.skyTiles(w.mainView.image).map(function (t) { return t.m[c]; });
         var left = Math.max.apply(null, m) - Math.min.apply(null, m);
         assertNear(g.removed[c] + left, expected, 0.1 * expected, "retiré + restant, canal " + c);
         assertTrue(g.removed[c] > 0.7 * expected, "gradient retiré, canal " + c + " : " + g.removed[c]);
         assertTrue(g.nebula[c] >= 0 && g.nebula[c] <= left, "nébuleuse, canal " + c + " : " + g.nebula[c]);
      }
   } finally {
      w.forceClose();
   }
   return pass("prep : gradient");
}

function test_prep_pedestal() {
   // Troisième canal déjà sous la cible : il est relevé.
   var sky = [0.0281, 0.0267, 0.0015];
   var w = prepWindow(1300, 1300, 0, 0, function (a, W, H, c) {
      var n = noiseImage(W, H, sky[c], 5e-5, 400 + c);
      n.getSamples(a, new Rect(0, 0, W, H), 0);
      n.free();
      if (c === 0) for (var i = 0; i < 1690; i++) a[i] = 0;   // 0,1 % du canal
   });
   try {
      var p = PREP.pedestal(w), s = PREP.skyLevels(w.mainView.image);
      for (var c = 0; c < 3; c++) {
         assertNear(p.removed[c], sky[c] - 0.002, 3e-6, "piédestal du canal " + c);
         assertNear(s[c], 0.002, 1e-6, "ciel du canal " + c);
      }
      assertNear(p.clipped, 0.001 / 3, 1e-9, "part écrêtée : les pixels déjà vides seulement");
   } finally {
      w.forceClose();
   }
   return pass("prep : piédestal");
}

function test_prep_neutral_sky() {
   var sky = [0.00195, 0.0020, 0.00208];
   var w = prepWindow(1300, 1300, 0, 0, function (a, W, H, c) {
      var n = noiseImage(W, H, sky[c], 5e-5, 500 + c);
      n.getSamples(a, new Rect(0, 0, W, H), 0);
      n.free();
   });
   try {
      var o = PREP.neutralSky(w), s = PREP.skyLevels(w.mainView.image);
      assertNear(o[0], 5e-5, 2e-6, "décalage de R");
      assertTrue(o[1] === 0, "V inchangé");
      assertNear(o[2], -8e-5, 2e-6, "décalage de B");
      assertNear(s[0], s[1], 5e-7, "ciel R = V");
      assertNear(s[2], s[1], 5e-7, "ciel B = V");
   } finally {
      w.forceClose();
   }
   return pass("prep : ciel neutre");
}

function test_prep_process_errors() {
   var before = openWindowIds().sort().join();
   var gray = new ImageWindow(64, 48, 1, 32, true, false, HOO.uid("test_gray"));
   try {
      var msg = prepError(function () { PREP.process(gray.mainView, {}); });
      assertTrue(msg.indexOf("L'image doit être") === 0, "niveaux de gris refusés : " + msg);
   } finally {
      gray.forceClose();
   }
   // Bord haut abîmé, donc recadrage, puis arrêt faute de coordonnées ; étape 1 gardée si demandé.
   var w = prepWindow(900, 1000, 0.03, 1e-4, function (a, W) {
      for (var i = 0; i < 40 * W; i++) a[i] = 0;
   });
   try {
      var id = w.mainView.id, ref = w.mainView.image.sample(400, 500, 1);
      msg = prepError(function () { PREP.process(w.mainView, { sensor: "Capteur X" }); });
      assertTrue(msg.indexOf("Capteur inconnu") === 0, "capteur contrôlé d'abord : " + msg);
      msg = prepError(function () { PREP.process(w.mainView, {}); });
      assertTrue(msg.indexOf("Coordonnées absentes") === 0, "coordonnées absentes : " + msg);
      assertTrue(openWindowIds().sort().join() === before.split(",").filter(String).concat([id]).sort().join(),
         "copie de travail fermée : " + openWindowIds());
      msg = prepError(function () { PREP.process(w.mainView, { keepSteps: true, show: false }); });
      var step = ImageWindow.windowById(id + "_1_recadrage");
      assertTrue(step && !step.isNull, "étape 1 gardée après l'erreur");
      assertTrue(step.mainView.image.height === 960, "étape 1 recadrée : " + step.mainView.image.height);
      step.forceClose();
      assertTrue(w.mainView.image.height === 1000 && w.mainView.image.sample(400, 500, 1) === ref, "source intacte");
   } finally {
      w.forceClose();
   }
   assertTrue(openWindowIds().sort().join() === before, "aucune vue oubliée : " + openWindowIds());
   return pass("prep : erreurs de la chaîne");
}

function test_prep_report() {
   var r = {
      source: "M", result: "M_master", width: 4134, height: 7438,
      margins: { top: 104, bottom: 40, left: 40, right: 24 },
      solution: { scale: 1.12346, controlPoints: 3863, reused: false },
      gradient: { removed: [4.4e-4, 2.2e-4, 3.3e-4], nebula: [2.43e-3, 5.4e-4, 4.8e-4] },
      pedestal: [0.028052, 0.028252, 0.026699], offsets: [2.8e-5, 0, 4.9e-5],
      sky: [0.0012436, 0.0012436, 0.0012436], clipped: 1.2e-7,
      times: [["Recadrage", 2.2], ["SPCC", 3.3]]
   };
   var t = PREP.reportText(r);
   ["4134 × 7438", "104 / 40 / 40 / 24", "1,123", "3863", "18 %", "0,02805", "SPCC : 3,3 s", "Total : 5,5 s"].forEach(function (k) {
      assertTrue(t.indexOf(k) >= 0, "bilan sans « " + k + " » : " + t);
   });
   assertTrue(t.indexOf("Attention") < 0, "aucun avertissement : " + t);
   r.gradient.removed[0] = 2e-3;
   assertTrue(PREP.reportText(r).indexOf("Attention") >= 0, "avertissement de gradient");
   r.gradient = r.margins = null;
   r.solution = { scale: 1.12346, controlPoints: null, reused: true };
   t = PREP.reportText(r);
   assertTrue(t.indexOf("Recadrage : non demandé") >= 0 && t.indexOf("Gradient : non corrigé") >= 0 &&
      t.indexOf("déjà présente") >= 0 && t.indexOf("null") < 0, "étapes décochées : " + t);
   return pass("prep : texte du bilan");
}

function test_prep() {
   return [test_prep_edges_clean(), test_prep_edges_noisy(), test_prep_edges_corner(),
      test_prep_edges_nebula(), test_prep_edges_too_wide(), test_prep_crop(), test_prep_copy(),
      test_prep_sky(), test_prep_coordinates(), test_prep_sensors(), test_prep_gradient(),
      test_prep_pedestal(), test_prep_neutral_sky(), test_prep_process_errors(), test_prep_report()].join("\n");
}
