// Tests du calcul du zoom de l'aperçu (fonctions pures, sans image ni dialogue).

function test_zoomLevels() {
   assertTrue(HOO.ZOOM_LABELS.join(",") === "Ajusté,1:4,1:2,1:1,2:1,4:1", "niveaux proposés");
   assertNear(HOO.zoomFactor(0, 600, 400, 300, 300), 0.5, 1e-12, "Ajusté : limité par la largeur");
   assertNear(HOO.zoomFactor(0, 600, 1200, 300, 300), 0.25, 1e-12, "Ajusté : limité par la hauteur");
   assertNear(HOO.zoomFactor(3, 600, 400, 300, 300), 1, 0, "1:1");
   assertNear(HOO.zoomFactor(5, 600, 400, 300, 300), 4, 0, "4:1");

   assertTrue(HOO.zoomStep(3, 1, 0.5) === 4 && HOO.zoomStep(3, -1, 0.5) === 2, "niveau voisin");
   assertTrue(HOO.zoomStep(5, 1, 0.5) === 5 && HOO.zoomStep(1, -1, 0.5) === 1, "bornes");
   assertTrue(HOO.zoomStep(0, 1, 0.4) === 2 && HOO.zoomStep(0, -1, 0.4) === 1, "depuis Ajusté (0,4)");
   assertTrue(HOO.zoomStep(0, 1, 0.5) === 3 && HOO.zoomStep(0, -1, 0.5) === 1, "depuis Ajusté (0,5)");
   assertTrue(HOO.zoomStep(0, -1, 0.2) === 1 && HOO.zoomStep(0, 1, 5) === 5, "Ajusté hors des niveaux");
   return pass("zoom : niveaux");
}

function test_zoomScroll() {
   assertTrue(HOO.clampScroll(-5, 1000, 300) === 0, "défilement ≥ 0");
   assertTrue(HOO.clampScroll(900, 1000, 300) === 700, "défilement borné à la fin");
   assertTrue(HOO.clampScroll(50, 200, 300) === 0, "image plus petite que la vue");
   assertTrue(HOO.zoomOrigin(120, 1000, 300) === -120, "origine : défilement");
   assertTrue(HOO.zoomOrigin(120, 200, 300) === 50, "origine : image centrée");

   // Le point de l'image sous la souris reste sous la souris, hors butée.
   var cases = [
      { s: 100, m: 200, k: 1, k2: 2 }, { s: 300, m: 50, k: 2, k2: 4 },
      { s: 0, m: 100, k: 0.4, k2: 1 }, { s: 900, m: 150, k: 4, k2: 2 }
   ];
   var b = 1000, v = 400;
   for (var i = 0; i < cases.length; i++) {
      var c = cases[i];
      var u = (c.m - HOO.zoomOrigin(c.s, Math.round(b * c.k), v)) / c.k;
      var s2 = HOO.zoomAt(c.s, c.m, c.k, c.k2, b, v);
      var u2 = (c.m - HOO.zoomOrigin(s2, Math.round(b * c.k2), v)) / c.k2;
      assertNear(u2, u, 1 / c.k2, "point fixe, cas " + i);
   }
   // Vers un niveau plus petit que la vue : image centrée, défilement nul.
   assertTrue(HOO.zoomAt(500, 200, 2, 0.25, 1000, 400) === 0, "dézoom : butée");
   // Dézoom au bord droit, souris à gauche : le défilement est borné à la fin.
   assertTrue(HOO.zoomAt(1600, 0, 2, 1, 1000, 400) === 600, "dézoom au bord : butée");
   return pass("zoom : défilement");
}

function test_zoom() {
   return [test_zoomLevels(), test_zoomScroll()].join("\n");
}
