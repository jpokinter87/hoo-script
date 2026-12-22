// Critère de succès du Classique (NBN) : HOO.process, préréglage Classique, sur le master
// propre de SH2-142 en pleine résolution, se rapproche du rendu d'AstroWizard.
// Lent : à lancer en tâche de fond. Inclure : assert.js, HOOCore.js, fixtures.js,
// calib_ic405.js, measure_hoo.js.
// boardPath (facultatif) : planche JPEG, à gauche la référence, à droite le script.

function sh2142Board(hooWindow, boardPath) {
   var ref = new Bitmap(SH2142_REF_JPEG);
   var ours = hooWindow.mainView.image.render();
   var w = Math.floor(ref.width / 2), h = Math.floor(ref.height / 2);
   var board = new Bitmap(2 * w, h);
   board.fill(0xff000000);
   var g = new Graphics(board);
   try {
      g.drawBitmap(0, 0, ref.scaledTo(w, h));
      g.drawBitmap(w, 0, ours.scaledTo(w, h));
   } finally {
      g.end();
   }
   board.save(boardPath);
}

function run_sh2142(boardPath) {
   var refWin = ImageWindow.open(SH2142_REF_STARLESS)[0];
   var ref;
   try {
      ref = hooMeasures(refWin.mainView, 2);
   } finally {
      refWin.forceClose();
   }
   var src = ImageWindow.open(SH2142_MASTER)[0];
   var res = null;
   try {
      var t0 = Date.now();
      res = HOO.process(src.mainView, { preset: "classic", keepStarless: true, show: false });
      var dt = (Date.now() - t0) / 1000;
      if (boardPath)
         sh2142Board(res.hoo, boardPath);
      var ours = hooMeasures(res.starless.mainView, 2);
      var report = checkHoo(ours, ref);
      return pass("SH2-142 en Classique proche d'AstroWizard") + "\nprocess pleine résolution : " +
         dt.toFixed(0) + " s" + report;
   } finally {
      if (res) { res.hoo.forceClose(); if (res.starless) res.starless.forceClose(); }
      src.forceClose();
   }
}
