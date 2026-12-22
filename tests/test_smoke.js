// Test de fumée : le cœur se charge et une image RGB temporaire est créée puis fermée.
function test_smoke() {
   var before = ImageWindow.windows.length;
   var w = new ImageWindow(64, 64, 3, 32, true, true, "hoo_test_smoke");
   try {
      assertTrue(typeof HOO === "object", "HOO défini");
      assertTrue(typeof HOO.version() === "string" && HOO.version().length > 0, "HOO.version()");
   } finally {
      w.forceClose();
   }
   assertTrue(ImageWindow.windows.length === before, "aucune fenêtre laissée ouverte");
   return pass("smoke");
}
