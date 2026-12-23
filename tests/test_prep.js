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

function test_prep() {
   return [test_prep_edges_clean(), test_prep_edges_noisy(), test_prep_edges_corner(),
      test_prep_edges_nebula(), test_prep_edges_too_wide(), test_prep_crop(), test_prep_copy(),
      test_prep_sky()].join("\n");
}
