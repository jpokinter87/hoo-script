// Images de test tirées du master linéaire d'IC 405 (non versionné : lu sur le disque).
var IC405_LINEAR = "/media/data_nvme/Seestar/S50_Pro/IC 405 (Flaming Star)/output/ic405_gc_spcc_bxt_nxt_linear.xisf";

// Recadrage de 600 × 600 px autour d'AE Aurigae (cœur OIII + Hα), dans une fenêtre cachée.
// Rend l'ImageWindow ; à fermer avec forceClose().
function openIC405Crop(id) {
   var src = ImageWindow.open(IC405_LINEAR)[0];
   try {
      var x0 = 1460, y0 = 2140, S = 600;
      var r = new Rect(x0, y0, x0 + S, y0 + S);
      var w = new ImageWindow(S, S, 3, 32, true, true, id || "hoo_test_crop");
      try {
         var a = new Float32Array(S * S);
         w.mainView.beginProcess();
         for (var c = 0; c < 3; c++) {
            src.mainView.image.getSamples(a, r, c);
            w.mainView.image.setSamples(a, new Rect(0, 0, S, S), c);
         }
         w.mainView.endProcess();
         return w;
      } catch (e) {
         w.forceClose();
         throw e;
      }
   } finally {
      src.forceClose();
   }
}

function openWindowIds() {
   var ids = [];
   var ws = ImageWindow.windows;
   for (var i = 0; i < ws.length; i++)
      ids.push(ws[i].mainView.id);
   return ids;
}
