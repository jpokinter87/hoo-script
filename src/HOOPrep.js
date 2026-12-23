// HOOPrep.js : dialogue de HOO Prep (Script > Utilities > HOOPrep).
// Les calculs sont dans HOOPrepCore.js ; ce fichier n'est que l'interface.

#engine v8
#feature-id    Utilities > HOOPrep
#feature-info  Prépare un empilement RGB linéaire pris sous filtre bibande Hα/OIII pour HOO Composer : \
               recadrage, astrométrie, gradient, couleurs, netteté, bruit. La vue source n'est pas modifiée.

CoreApplication.ensureMinimumVersion(1, 9, 5);

// Avant ImageSolver.js, dont les macros VERSION et TITLE remplaceraient ces mots dans la suite.
#include "HOOCore.js"
#include "HOOPrepCore.js"

#define USE_SOLVER_LIBRARY true
#define SETTINGS_MODULE "HOOPrepSolver"
#include <../src/scripts/ImageSolver/ImageSolver.js>

var PREP_TITLE = "HOO Prep";

// Champs du groupe « Coordonnées » ; min et max : valeurs acceptées.
var COORD_FIELDS = [
   { key: "ra", label: "RA (degrés)", digits: 6, min: 0, max: 360 },
   { key: "dec", label: "DEC (degrés)", digits: 6, min: -90, max: 90 },
   { key: "scale", label: "Échelle (\"/px)", digits: 4, min: 0.01, max: 100 }
];

class HOOPrepDialog extends Dialog {
   constructor() {
      super();
      this.state = PREP.loadSettings();
      this.sensors = PREP.sensorNames();
      this.controls = {};       // clé de réglage → contrôle
      this.coordEdits = {};
      this.targetView = null;
      this.jd = null;           // date de prise de vue de l'image choisie
      this.labelWidth = this.font.width("Hα, longueur d'onde (nm) :") + 8;

      // --- Image ------------------------------------------------------------
      this.viewList = new ViewList(this);
      this.viewList.getMainViews();
      this.viewList.onViewSelected = (view) => this.setTarget(view.isNull ? null : view);

      // --- Filtre et capteur ------------------------------------------------
      this.controls.sensor = new ComboBox(this);
      this.sensors.forEach((name) => this.controls.sensor.addItem(name));
      this.controls.sensor.onItemSelected = (index) => { this.state.sensor = this.sensors[index]; };

      var filterBox = this.newGroup("Filtre et capteur", [
         this.newNumeric("ha", "Hα, longueur d'onde (nm)", 640, 680, 1),
         this.newNumeric("haWidth", "Hα, largeur (nm)", 1, 50, 1),
         this.newNumeric("oiii", "OIII, longueur d'onde (nm)", 480, 520, 1),
         this.newNumeric("oiiiWidth", "OIII, largeur (nm)", 1, 50, 1),
         this.newRow("Capteur", this.controls.sensor)
      ]);

      // --- Étapes -----------------------------------------------------------
      var stepsBox = this.newGroup("Étapes", [
         this.newCheck("crop", "Recadrage automatique des bords abîmés"),
         this.newCheck("gradient", "Correction du gradient (GradientCorrection)"),
         this.newCheck("sharpen", "Netteté (BlurXTerminator)", PREP.hasBXT()),
         this.newNumeric("stellar", "Étoiles", 0, 0.7, 2),
         this.newNumeric("nonstellar", "Nébuleuse", 0, 1, 2),
         this.newCheck("denoise", "Réduction du bruit (NoiseXTerminator)", HOO.hasNXT()),
         this.newNumeric("denoiseAmount", "Intensité", 0, 1, 2),
         this.newNumeric("denoiseDetail", "Détail", 0, 1, 2),
         this.newCheck("keepSteps", "Garder les étapes intermédiaires")
      ]);

      // --- Coordonnées ------------------------------------------------------
      this.coordSection = new Control(this);
      this.coordSection.sizer = new VerticalSizer;
      this.coordSection.sizer.spacing = 4;
      COORD_FIELDS.forEach((f) => {
         this.coordEdits[f.key] = new Edit(this);
         this.coordSection.sizer.add(this.newRow(f.label, this.coordEdits[f.key]));
      });
      this.coordBar = new SectionBar(this, "Coordonnées");
      this.coordBar.setSection(this.coordSection);
      this.coordBar.toolTip = "Position et échelle de départ de la résolution astrométrique, lues dans l'en-tête.";
      this.coordBar.onToggleSection = (bar, toggleBegin) => {
         if (toggleBegin) return;
         this.coordOpen = bar.isExpanded();
         this.fitToContents();
      };
      this.coordOpen = false;   // suivi ici : dialogue masqué, isExpanded() rend toujours faux
      this.coordSection.hide();

      // --- Boutons ----------------------------------------------------------
      this.resetButton = this.newButton("Réinitialiser", () => {
         PREP.settingsKeys().forEach((k) => { this.state[k] = PREP.DEFAULTS[k]; });
         this.updateControls();
         this.setTarget(this.targetView);
      });
      this.runButton = this.newButton("Exécuter", () => this.runProcess());
      this.runButton.defaultButton = true;
      this.closeButton = this.newButton("Fermer", () => this.cancel());

      var buttons = new HorizontalSizer;
      buttons.spacing = 6;
      buttons.add(this.resetButton);
      buttons.addStretch();
      buttons.add(this.runButton);
      buttons.add(this.closeButton);

      // --- Mise en page -----------------------------------------------------
      this.sizer = new VerticalSizer;
      this.sizer.margin = 8;
      this.sizer.spacing = 6;
      this.sizer.add(this.newRow("Empilement", this.viewList));
      this.sizer.add(filterBox);
      this.sizer.add(stepsBox);
      this.sizer.add(this.coordBar);
      this.sizer.add(this.coordSection);
      this.sizer.addStretch();
      this.sizer.add(buttons);

      this.windowTitle = PREP_TITLE + " " + HOO.version();

      this.updateControls();
      var aw = ImageWindow.activeWindow;
      if (!aw.isNull) this.viewList.currentView = aw.mainView;
      this.setTarget(aw.isNull ? null : aw.mainView);
   }

   // Affiche le dialogue et mémorise les réglages à la fermeture. Pas dans onClose : cancel()
   // ne l'appelle pas (PI 1.9.5).
   run() {
      try {
         return this.execute();
      } finally {
         PREP.saveSettings(this.state);
      }
   }

   newGroup(title, rows) {
      var g = new GroupBox(this);
      g.title = title;
      g.sizer = new VerticalSizer;
      g.sizer.margin = 6;
      g.sizer.spacing = 4;
      rows.forEach((r) => g.sizer.add(r));
      return g;
   }

   newRow(text, control) {
      var label = new Label(this);
      label.text = text + " :";
      label.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      label.minWidth = this.labelWidth;
      var row = new HorizontalSizer;
      row.spacing = 4;
      row.add(label);
      row.add(control, 100);
      return row;
   }

   newNumeric(key, label, min, max, prec) {
      var c = new NumericControl(this);
      c.label.text = label + " :";
      c.label.minWidth = this.labelWidth;
      c.setRange(min, max);
      c.slider.setRange(0, 1000);
      c.slider.minWidth = 200;
      c.setPrecision(prec);
      c.onValueUpdated = (value) => { this.state[key] = value; };
      return this.controls[key] = c;
   }

   // available : faux si le process de l'étape n'est pas installé (case grisée).
   newCheck(key, text, available = true) {
      var c = new CheckBox(this);
      c.text = available ? text : text + " : absent, étape sautée";
      c.enabled = available;
      c.onCheck = (checked) => {
         this.state[key] = checked;
         this.updateEnabled();
      };
      return this.controls[key] = c;
   }

   newButton(text, onClick) {
      var b = new PushButton(this);
      b.text = text;
      b.onClick = onClick;
      return b;
   }

   updateControls() {
      for (var key in this.controls) {
         var c = this.controls[key];
         if (key === "sensor") {
            if (this.sensors.indexOf(this.state.sensor) < 0) this.state.sensor = PREP.DEFAULTS.sensor;
            c.currentItem = this.sensors.indexOf(this.state.sensor);
         } else if (typeof this.state[key] === "boolean")
            c.checked = this.state[key] && c.enabled;
         else
            c.setValue(this.state[key]);
      }
      this.updateEnabled();
   }

   // Les réglages d'une étape décochée ou absente sont grisés.
   updateEnabled() {
      var p = this.processParams();
      this.controls.stellar.enabled = this.controls.nonstellar.enabled = p.sharpen;
      this.controls.denoiseAmount.enabled = this.controls.denoiseDetail.enabled = p.denoise;
   }

   // Réglages passés à PREP.process, sans les étapes dont le process est absent.
   processParams() {
      var p = HOO.withDefaults(this.state, {});
      p.sharpen = p.sharpen && PREP.hasBXT();
      p.denoise = p.denoise && HOO.hasNXT();
      return p;
   }

   // Choisit l'image et remplit les coordonnées ; le groupe s'ouvre si une valeur manque.
   setTarget(view) {
      this.targetView = view;
      var c = view ? PREP.readCoordinates(view.window) : null;
      this.jd = c ? c.jd : null;
      COORD_FIELDS.forEach((f) => {
         this.coordEdits[f.key].text = c && c[f.key] !== null ? c[f.key].toFixed(f.digits) : "";
      });
      this.coordOpen = c !== null && c.missing.length > 0;
      this.coordSection.visible = this.coordOpen;
      this.fitToContents();
   }

   // Valeurs des champs ; null si le champ est vide.
   coordinates() {
      var r = { jd: this.jd };
      COORD_FIELDS.forEach((f) => {
         var t = this.coordEdits[f.key].text.trim().replace(",", "."), v = Number(t);
         if (t !== "" && !(v >= f.min && v <= f.max))
            throw new Error("Valeur refusée pour " + PREP.COORD_LABELS[f.key] + " : « " + t +
               " ». Entrez un nombre décimal entre " + f.min + " et " + f.max + ".");
         r[f.key] = t === "" ? null : v;
      });
      return r;
   }

   // setVariableSize() : sans lui, le dialogue ne rétrécirait plus.
   fitToContents() {
      this.ensureLayoutUpdated();
      this.setVariableSize();
      this.adjustToContents();
   }

   showError(e) {
      console.criticalln(e.message);
      (new MessageBox(e.message, PREP_TITLE, StdIcon.Error, StdButton.Ok)).execute();
   }

   showReport(text) {
      (new MessageBox(text, PREP_TITLE, StdIcon.Information, StdButton.Ok)).execute();
   }

   runProcess() {
      PREP.saveSettings(this.state);
      console.show();
      console.abortEnabled = true;
      this.enabled = false;
      var text = null, error = null;
      try {
         if (!this.targetView || this.targetView.isNull) throw new Error("Choisissez une image.");
         var p = this.processParams();
         p.coords = this.coordinates();
         text = PREP.reportText(PREP.process(this.targetView, p).report);
         console.noteln("<end><cbr><br>" + PREP_TITLE + " : bilan");
         console.writeln(text);
      } catch (e) {
         error = e;
      } finally {
         console.abortEnabled = false;
         this.enabled = true;
      }
      if (error) this.showError(error);
      else this.showReport(text);
   }
}

function main() {
   (new HOOPrepDialog()).run();
}

main();
