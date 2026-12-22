// Mini-outil de test pour PJSR : lève une exception en cas d'échec.
function assertTrue(cond, msg) {
   if (!cond)
      throw new Error("FAIL " + msg);
}

function assertNear(actual, expected, tol, msg) {
   if (!(Math.abs(actual - expected) <= tol))
      throw new Error("FAIL " + msg + " : obtenu " + actual + ", attendu " + expected + " ± " + tol);
}

function pass(name) {
   console.writeln("PASS " + name);
   return "PASS " + name;
}
