// HOOPrep.js : lancement de HOO Prep (Script > Utilities > HOOPrep).
// Les calculs sont dans HOOPrepCore.js, le dialogue dans HOOPrepDialog.js.

#engine v8
#feature-id    Utilities > HOOPrep
#feature-info  Prépare un empilement RGB linéaire pris sous filtre bibande Hα/OIII pour HOO Composer : \
               recadrage, astrométrie, gradient, couleurs, netteté, bruit. La vue source n'est pas modifiée.

CoreApplication.ensureMinimumVersion(1, 9, 5);

#include "HOOCore.js"
#include "HOOPrepCore.js"
#include "HOOPrepDialog.js"

function main() {
   (new HOOPrepDialog()).run();
}

main();
