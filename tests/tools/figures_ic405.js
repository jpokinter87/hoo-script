// Figures de la documentation (docs/HOO_Composer.pdf) : chaque étape de la chaîne sur IC 405,
// réduite d'un facteur FIG_BIN et enregistrée en JPEG.
// Nécessite les canaux de calibrage ouverts (calibPrepare). Inclure : assert.js, le bundle,
// fixtures.js, calib_ic405.js, ce fichier. Appel : figures("/chemin/docs/images").

var FIG_BIN = 8;

// Étirement d'affichage d'un canal linéaire (façon STF automatique : médiane → 0,25).
function displayStretch(w) {
   var img = w.mainView.image;
   var st = HOO.robustStats(img);
   var c0 = Math.max(0, st.m - 2.8 * st.s);
   var x = (st.m - c0) / (1 - c0);
   // Tons moyens m tels que mtf(m, x) = 0,25.
   var m = (0.25 - 1) * x / (2 * 0.25 * x - 0.25 - x);
   var pm = new PixelMath;
   pm.expression = "mtf(" + m + ", max(0, ($T - " + c0 + ")/(1 - " + c0 + ")))";
   pm.useSingleExpression = true;
   pm.truncate = true;
   pm.rescale = false;
   if (!pm.executeOn(w.mainView, false)) throw new Error("étirement d'affichage");
}

function saveFigure(w, dir, name) {
   HOO.binWindow(w, FIG_BIN);
   var path = dir + "/" + name + ".jpg";
   if (!w.saveAs(path, false, false, false, false)) throw new Error("JPEG non écrit : " + path);
   return name;
}

// Copie cachée d'un carré de côté S en (x0, y0).
function cropWindow(view, x0, y0, S) {
   var nc = view.image.numberOfChannels;
   var w = new ImageWindow(S, S, nc, 32, true, nc > 1, HOO.uid("crop"));
   var a = new Float32Array(S * S), r = new Rect(x0, y0, x0 + S, y0 + S);
   w.mainView.beginProcess();
   for (var c = 0; c < nc; c++) {
      view.image.getSamples(a, r, c);
      w.mainView.image.setSamples(a, new Rect(0, 0, S, S), c);
   }
   w.mainView.endProcess();
   return w;
}

function figures(dir) {
   var ch = calibChannels();
   var src = ImageWindow.open(IC405_LINEAR)[0];
   var made = [], temps = [];
   function fig(w, name, stretch) {
      temps.push(w);
      if (stretch) displayStretch(w);
      made.push(saveFigure(w, dir, name));
   }
   try {
      var p = HOO.PRESETS.orangeV3, a = HOO.DEFAULTS_A, n = HOO.num;
      fig(HOO.newImage(src.mainView, "$T", "f", 0), "01_rgb_lineaire", true);
      fig(HOO.newImage(src.mainView, "$T[0]", "f", 2), "02_ha_lineaire", true);
      fig(HOO.newImage(src.mainView, "($T[1] + $T[2])/2", "f", 2), "03_oiii_brut", true);
      var tmp = HOO.newImage(src.mainView, "$T[0]", "f", 2);
      temps.push(tmp);
      var fondHa = HOO.robustStats(tmp.mainView.image).m;
      fig(HOO.newImage(src.mainView, "max(0, ($T[1] + $T[2])/2 - " + a.kLeak + "*($T[0] - " + fondHa + "))",
         "f", 2), "04_oiii_corrige", true);

      fig(HOO.newImage(ch.Ha_sl.mainView, "$T", "f", 2), "05_ha_sans_etoiles", false);
      // OIII faible : contraste renforcé pour l'affichage (signalé dans la légende du PDF).
      fig(HOO.newImage(ch.O_smooth.mainView, "$T", "f", 2), "06_oiii_lisse", true);
      fig(HOO.newImage(ch.O_n.mainView, "$T", "f", 2), "07_oiii_fin", true);
      fig(HOO.newImage(ch.starsRGB.mainView, "$T", "f", 0), "08_etoiles", false);

      // h et O_g : mêmes formules que HOO.stageB.
      var t = HOO.thresholds({ Ha: ch.Ha_sl.mainView.image, O_n: ch.O_n.mainView.image,
         O_smooth: ch.O_smooth.mainView.image }, p);
      var idHa = ch.Ha_sl.mainView.id, idOn = ch.O_n.mainView.id, idOs = ch.O_smooth.mainView.id;
      var hExpr = "mtf(" + n(p.gammaHa) + ", min(1, max(0, (" + idHa + " - " + n(t.noirHa) + ")/" +
         n(t.blancHa - t.noirHa) + ")))";
      fig(HOO.newImage(ch.Ha_sl.mainView, hExpr, "f", 2), "09_h", false);
      fig(HOO.newImage(ch.Ha_sl.mainView,
         "mtf(" + n(p.gammaO) + ", min(1, max(0, (" + idOn + " - " + n(t.seuilO) + ")/" + n(t.ampO) + ")))" +
         " * min(1, max(0, (" + idOs + " - " + n(t.porteO) + ")/" + n(t.largeurO) + "))" +
         " * min(1, 2*" + hExpr + ")", "f", 2), "10_og", false);

      // Compositions sans étoiles puis finales, pour les deux préréglages.
      var names = ["orangeV3", "classic"];
      for (var i = 0; i < names.length; i++) {
         var b = HOO.stageB(ch, HOO.PRESETS[names[i]]);
         temps.push(b.window);
         if (i === 0) fig(HOO.newImage(b.window.mainView, "$T", "f", 0), "11_hoo_sans_etoiles", false);
         HOO.addStars(b.window.mainView, ch.starsRGB.mainView, HOO.DEFAULTS_OUT);
         if (i === 0) {
            // Détail autour d'AE Aurigae : 1200 px pleine résolution, réduits de moitié.
            var z = cropWindow(b.window.mainView, 1160, 1840, 1200);
            temps.push(z);
            HOO.binWindow(z, 2);
            if (!z.saveAs(dir + "/14_detail_ae_aurigae.jpg", false, false, false, false))
               throw new Error("JPEG non écrit : 14_detail_ae_aurigae");
            made.push("14_detail_ae_aurigae");
         }
         made.push(saveFigure(b.window, dir, i === 0 ? "12_hoo_orange_v3" : "13_hoo_classique"));
      }
      var txt = [];
      for (var k in t) txt.push(k + " " + t[k].toFixed(4));
      return made.join(", ") + "\nseuils : " + txt.join(", ");
   } finally {
      for (var j = 0; j < temps.length; j++) if (!temps[j].isNull) temps[j].forceClose();
      src.forceClose();
   }
}
