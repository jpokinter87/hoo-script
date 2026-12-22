// Tests de la recombinaison des étoiles et de la chaîne complète HOO.process.

function rgbWindow(r, g, b, base) {
   var S = 16;
   var w = new ImageWindow(S, S, 3, 32, true, true, HOO.uid("test_" + base));
   var a = new Float32Array(S * S);
   var v = [r, g, b];
   w.mainView.beginProcess();
   for (var c = 0; c < 3; c++) {
      for (var i = 0; i < a.length; i++) a[i] = v[c];
      w.mainView.image.setSamples(a, new Rect(0, 0, S, S), c);
   }
   w.mainView.endProcess();
   return w;
}

function pixel(w) {
   var img = w.mainView.image;
   return [img.sample(8, 8, 0), img.sample(8, 8, 1), img.sample(8, 8, 2)];
}

function test_addStars() {
   var hoo = rgbWindow(0.2, 0.2, 0.2, "hoo");
   var st = rgbWindow(0.6, 0.3, 0.3, "stars");
   try {
      // Désaturation ×0,5 autour de la moyenne 0,4 → (0,5 ; 0,35 ; 0,35) ; screen avec f = 1.
      HOO.addStars(hoo.mainView, st.mainView, { starsSat: 0.5, starsF: 1 });
      var v = pixel(hoo);
      assertNear(v[0], 1 - 0.8 * (1 - 0.5), 1e-4, "screen R");
      assertNear(v[1], 1 - 0.8 * (1 - 0.35), 1e-4, "screen G");
      assertNear(v[2], 1 - 0.8 * (1 - 0.35), 1e-4, "screen B");
      var s = pixel(st);
      assertNear(s[0], 0.6, 1e-6, "la couche d'étoiles n'est pas modifiée");
   } finally {
      hoo.forceClose(); st.forceClose();
   }
   return pass("addStars");
}

function allSamples(img) {
   var n = img.width * img.height, out = [];
   for (var c = 0; c < img.numberOfChannels; c++) {
      var a = new Float32Array(n);
      img.getSamples(a, img.bounds, c);
      out.push(a);
   }
   return out;
}

function sameSamples(a, b) {
   if (a.length !== b.length) return false;
   for (var c = 0; c < a.length; c++)
      for (var i = 0; i < a[c].length; i++)
         if (a[c][i] !== b[c][i]) return false;
   return true;
}

function test_process_crop() {
   var crop = openIC405Crop("hoo_test_crop");
   var res = null;
   try {
      var before = allSamples(crop.mainView.image);
      res = HOO.process(crop.mainView, { keepStarless: true });
      assertTrue(res.hoo.mainView.id === "hoo_test_crop_HOO", "nom de la vue HOO (" + res.hoo.mainView.id + ")");
      assertTrue(res.starless.mainView.id === "hoo_test_crop_HOO_starless", "nom de la vue sans étoiles");
      assertTrue(res.hoo.mainView.image.isColor && res.hoo.mainView.image.width === 600, "HOO en RGB, 600 px");
      // Les étoiles ajoutées éclaircissent les pixels les plus brillants.
      var pH = HOO.percentile(res.hoo.mainView.image, 99.9, 1);
      var pS = HOO.percentile(res.starless.mainView.image, 99.9, 1);
      assertTrue(pH > pS + 0.05, "étoiles présentes dans le HOO (P99.9 G " + pH.toFixed(3) + " vs " + pS.toFixed(3) + ")");
      assertTrue(sameSamples(before, allSamples(crop.mainView.image)), "image source inchangée");
   } finally {
      if (res) { res.hoo.forceClose(); if (res.starless) res.starless.forceClose(); }
      crop.forceClose();
   }
   return pass("process (recadrage IC 405)");
}

function test_process_gray_refused() {
   var w = new ImageWindow(32, 32, 1, 32, true, false, HOO.uid("test_gray"));
   var msg = "";
   try {
      HOO.process(w.mainView, {});
   } catch (e) {
      msg = e.message;
   } finally {
      w.forceClose();
   }
   assertTrue(msg.indexOf("RGB") >= 0, "image en niveaux de gris refusée (message : '" + msg + "')");
   return pass("refus niveaux de gris");
}

// Une erreur (ou une annulation) au milieu de l'étage A ne laisse aucune vue ouverte.
function test_process_cleanup_on_error() {
   var crop = openIC405Crop("hoo_test_crop");
   var before = openWindowIds().length;
   var original = HOO.removeStars, calls = 0, msg = "";
   HOO.removeStars = function (view, wantStars) {
      if (++calls === 2) throw new Error("annulation simulée");
      return original(view, wantStars);
   };
   try {
      HOO.process(crop.mainView, { keepStarless: true });
   } catch (e) {
      msg = e.message;
   } finally {
      HOO.removeStars = original;
   }
   var after = openWindowIds();
   crop.forceClose();
   assertTrue(msg === "annulation simulée", "l'erreur remonte (" + msg + ")");
   assertTrue(after.length === before, "aucune vue temporaire laissée (" + after.join(",") + ")");
   return pass("nettoyage sur erreur");
}

function test_process() {
   var before = openWindowIds().length;
   var r = [test_addStars(), test_process_gray_refused(), test_process_cleanup_on_error(), test_process_crop()];
   assertTrue(openWindowIds().length === before, "aucune fenêtre laissée ouverte (" + openWindowIds().join(",") + ")");
   return r.join("\n");
}
