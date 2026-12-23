// HOOComposer.js : dialogue du HOO Composer (Script > Utilities > HOOComposer).
// Les calculs sont dans HOOCore.js ; ce fichier n'est que l'interface.
// Runtime V8 (PixInsight 1.9.5 et plus) : classes, constantes TextAlignment, StdIcon…

#engine v8
#feature-id    Utilities > HOOComposer
#feature-info  Composition HOO (Hα rouge-orangé, OIII bleu-gris) depuis un master RGB \
               linéaire pris sous filtre bibande Hα/OIII. La vue source n'est pas modifiée.

CoreApplication.ensureMinimumVersion(1, 9, 5);

#include "HOOCore.js"
#include "HOOPrepCore.js"

#define TITLE "HOO Composer"

// Libellés des seuils imposables à la main (sinon calculés depuis le fond).
var THRESHOLD_LABELS = {
   noirHa: "Point noir Hα", blancHa: "Point blanc Hα",
   seuilO: "Seuil de l'OIII fin", ampO: "Rampe de l'OIII fin",
   porteO: "Porte de l'OIII lissé", largeurO: "Largeur de la porte",
   noirC: "Point noir (luminance)"
};

// Groupes repliables, dans l'ordre ; expanded : ouvert à l'ouverture du dialogue.
var GROUPS = [
   { id: "A", title: "Canaux (étage A)", expanded: false },
   { id: "T", title: "Seuils", expanded: false },
   { id: "N", title: "NarrowbandNormalization", expanded: true },
   { id: "B", title: "Couleurs (étage B)", expanded: true },
   { id: "K", title: "Couleur", expanded: true },
   { id: "C", title: "Contraste local", expanded: false },
   { id: "S", title: "Étoiles", expanded: true },
   { id: "O", title: "Sortie", expanded: true }
];

// Cadre du bouton « Préparer avec HOO Prep… » : il clignote 10 s, puis reste allumé.
var BLINK_COLOR = 0xffffa000, BLINK_INTERVAL = 0.5 /* s */, BLINK_COUNT = 20 /* pair : finit allumé */;

class HOODialog extends Dialog {
   constructor() {
      super();
      this.state = HOO.loadSettings();
      this.updating = false;    // vrai pendant une mise à jour des contrôles par le code
      this.controls = {};       // clé de réglage → contrôle
      this.rows = {};           // clé de réglage → ligne à masquer (niveau simplifié, autre mode)
      this.thresholdRows = {};  // seuil → ligne à masquer dans un autre mode
      this.groupBars = {};      // groupe → SectionBar
      this.groupSections = {};  // groupe → contenu repliable
      this.groupExpanded = {};  // groupe → ouvert (suivi ici : masqué, il ne se mesure plus)
      this.targetView = null;
      this.analysis = null;     // résultat de HOO.analyzeTarget pour l'image choisie
      this.analysisError = "";  // raison d'une analyse refusée
      this.previewCache = {};   // étage A de l'aperçu (HOO.previewUpdate)
      this.previewBitmap = null;
      this.zoomLevel = 0;       // indice dans HOO.ZOOM_LEVELS (0 : ajusté à la vue)
      this.drag = null;         // glisser en cours : souris et défilement au départ

      this.labelWidth = 0;
      for (var i = 0; i < HOO.PARAMS.length; i++)
         this.labelWidth = Math.max(this.labelWidth, this.font.width(HOO.PARAMS[i].label + " :"));
      this.labelWidth += 8;

      // --- Image cible ------------------------------------------------------
      this.viewList = new ViewList(this);
      this.viewList.getMainViews();
      this.viewList.onViewSelected = (view) => this.setTarget(view.isNull ? null : view);

      var viewLabel = new Label(this);
      viewLabel.text = "Image :";
      viewLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      viewLabel.minWidth = this.font.width("Préréglage :") + 8;

      var viewSizer = new HorizontalSizer;
      viewSizer.spacing = 4;
      viewSizer.add(viewLabel);
      viewSizer.add(this.viewList, 100);

      // --- Préréglage -------------------------------------------------------
      this.presetCombo = new ComboBox(this);
      for (var n = 0; n < HOO.PRESET_NAMES.length; n++)
         this.presetCombo.addItem(HOO.PRESET_LABELS[HOO.PRESET_NAMES[n]]);
      this.presetCombo.addItem(HOO.PRESET_LABELS.custom);
      this.presetCombo.toolTip = "Remplit tous les réglages. Toucher un réglage passe en « Personnalisé ».";
      this.presetCombo.onItemSelected = (index) => {
         if (this.updating) return;
         if (index < HOO.PRESET_NAMES.length)
            this.resetTo(HOO.PRESET_NAMES[index]);
         else
            this.updatePresetCombo(); // « Personnalisé » ne se choisit pas : il se constate
      };

      var presetLabel = new Label(this);
      presetLabel.text = "Préréglage :";
      presetLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      presetLabel.minWidth = viewLabel.minWidth;

      this.expertCheck = new CheckBox(this);
      this.expertCheck.text = "Mode expert";
      this.expertCheck.toolTip = "Montre tous les réglages. Décochée : les principaux seulement ; " +
         "les autres gardent leur valeur.";
      this.expertCheck.onCheck = (checked) => {
         if (this.updating) return;
         this.state.expert = checked;
         this.applyLevel();
      };

      var presetSizer = new HorizontalSizer;
      presetSizer.spacing = 4;
      presetSizer.add(presetLabel);
      presetSizer.add(this.presetCombo, 100);
      presetSizer.addSpacing(8);
      presetSizer.add(this.expertCheck);

      // --- Analyse de la cible ----------------------------------------------
      this.analysisLabel = new Label(this);
      this.analysisLabel.useRichText = true;
      this.analysisLabel.wordWrapping = true;

      this.suggestButton = new PushButton(this);
      this.suggestButton.onClick = () => {
         this.resetTo(this.analysis.suggestion);
         if (this.previewBitmap) this.preview();
      };

      this.prepareFrame = new Control(this);   // son fond, autour du bouton, forme le cadre
      this.prepareButton = new PushButton(this.prepareFrame);
      this.prepareButton.text = "Préparer avec HOO Prep…";
      this.prepareButton.toolTip = "Ouvre HOO Prep sur cette image. À sa fermeture, le master produit est choisi ici.";
      this.prepareButton.onClick = () => this.prepare();
      this.prepareFrame.sizer = new VerticalSizer;
      this.prepareFrame.sizer.margin = 4;
      this.prepareFrame.sizer.add(this.prepareButton);
      this.prepareLit = false;
      this.blinks = 0;
      this.blinkTimer = new Timer(BLINK_INTERVAL, true);
      this.blinkTimer.onTimeout = () => {
         this.lightPrepare(!this.prepareLit);
         if (++this.blinks >= BLINK_COUNT) this.blinkTimer.stop();
      };

      var analysisButtons = new VerticalSizer;
      analysisButtons.spacing = 4;
      analysisButtons.add(this.suggestButton);
      analysisButtons.add(this.prepareFrame);
      analysisButtons.addStretch();

      var analysisSizer = new HorizontalSizer;
      analysisSizer.spacing = 6;
      analysisSizer.add(this.analysisLabel, 100);
      analysisSizer.add(analysisButtons);

      // --- Outils détectés --------------------------------------------------
      this.toolsLabel = new Label(this);
      this.toolsLabel.useRichText = true;
      this.toolsLabel.wordWrapping = true;
      this.toolsLabel.text = [
         HOO.hasSXT() ? "StarXTerminator : présent" :
            "<b>StarXTerminator absent : la composition est impossible.</b>",
         HOO.hasNXT() ? "NoiseXTerminator : présent" :
            "<b>NoiseXTerminator absent : le débruitage sera sauté.</b>"
      ].join("<br/>");

      // --- Réglages, par groupe repliable -----------------------------------
      this.sections = [];
      for (var g = 0; g < GROUPS.length; g++) {
         var group = GROUPS[g];
         var section = new Control(this);
         var ss = new VerticalSizer;
         ss.spacing = 4;
         for (var k = 0; k < HOO.PARAMS.length; k++) {
            var d = HOO.PARAMS[k];
            if (d.group !== group.id) continue;
            if (d.type === "bool")
               this.addCheck(section, ss, d.key, d.label);
            else
               this.addNumeric(section, ss, d.key, d.label, d.min, d.max, d.prec);
         }
         if (group.id === "T") {
            // Seuils imposés : visibles en mode expert seulement.
            this.thresholdBlock = new Control(section);
            var ts = new VerticalSizer;
            ts.spacing = 4;
            var note = new Label(this.thresholdBlock);
            note.text = "Seuils imposés (cases cochées ; sinon calculés depuis le fond) :";
            ts.addSpacing(6);
            ts.add(note);
            for (var m = 0; m < HOO.MANUAL_THRESHOLDS.length; m++)
               this.addThreshold(this.thresholdBlock, ts, HOO.MANUAL_THRESHOLDS[m]);
            this.thresholdBlock.sizer = ts;
            ss.add(this.thresholdBlock);
         }
         section.sizer = ss;
         var bar = new SectionBar(this, group.title);
         bar.setSection(section);
         bar.groupId = group.id;
         bar.onToggleSection = (bar, toggleBegin) => {
            if (toggleBegin) return;
            this.groupExpanded[bar.groupId] = bar.isExpanded();
            this.fitToContents();
         };
         if (!group.expanded) section.hide();
         this.groupBars[group.id] = bar;
         this.groupSections[group.id] = section;
         this.groupExpanded[group.id] = group.expanded;
         this.sections.push(bar, section);
      }

      // --- Boutons ----------------------------------------------------------
      this.defaultsButton = new PushButton(this);
      this.defaultsButton.text = "Valeurs par défaut";
      this.defaultsButton.toolTip = "Remet toutes les valeurs du préréglage courant.";
      this.defaultsButton.onClick = () => this.resetTo(this.state.preset);

      // --- Aperçu -----------------------------------------------------------
      this.previewButton = new PushButton(this);
      this.previewButton.text = "Aperçu";
      this.previewButton.toolTip = "Calcule l'aperçu sur une copie réduite (" + HOO.PREVIEW_MAX +
         " px au plus). Le premier aperçu, ou un réglage des canaux (étage A), prend du temps ; " +
         "les autres réglages sont rapides.";
      this.previewButton.enabled = HOO.hasSXT();
      this.previewButton.onClick = () => this.preview();

      this.zoomCombo = new ComboBox(this);
      for (var z = 0; z < HOO.ZOOM_LABELS.length; z++)
         this.zoomCombo.addItem(HOO.ZOOM_LABELS[z]);
      this.zoomCombo.toolTip = "Zoom de l'aperçu (copie réduite ; au-delà de 1:1, pixels agrandis). " +
         "Aussi à la molette, sur le point visé ; bouton gauche maintenu pour déplacer l'image.";
      this.zoomCombo.onItemSelected = (index) => {
         var vp = this.previewBox.viewport;
         this.setZoom(index, vp.width / 2, vp.height / 2);
      };

      this.previewInfo = new Label(this);
      this.previewInfo.text = "Pas encore d'aperçu.";

      this.previewBox = new ScrollBox(this);
      this.previewBox.autoScroll = true;
      this.previewBox.tracking = true;
      this.previewBox.setMinSize(560, 560);
      this.previewBox.viewport.onPaint = (x0, y0, x1, y1) => this.paintPreview(x0, y0, x1, y1);
      this.previewBox.viewport.onResize = () => this.updatePreviewView();
      this.previewBox.onHorizontalScrollPosUpdated = () => this.previewBox.viewport.update();
      this.previewBox.onVerticalScrollPosUpdated = () => this.previewBox.viewport.update();
      var vpw = this.previewBox.viewport;
      vpw.onMouseWheel = (x, y, dy) => {
         if (!this.previewBitmap || dy === 0) return;
         this.setZoom(HOO.zoomStep(this.zoomLevel, dy, this.fitFactor()), x, y);
      };
      vpw.onMousePress = (x, y, button) => {
         if (button !== MouseButton.Left || !this.previewBitmap) return;
         var pos = this.previewBox.scrollPosition;
         this.drag = { x: x, y: y, sx: pos.x, sy: pos.y };
         vpw.cursor = new Cursor(StdCursor.ClosedHand);
      };
      vpw.onMouseMove = (x, y) => {
         if (!this.drag) return;
         this.scrollTo(this.drag.sx - (x - this.drag.x), this.drag.sy - (y - this.drag.y));
      };
      vpw.onMouseRelease = () => {
         this.drag = null;
         vpw.cursor = new Cursor(StdCursor.Arrow);
      };

      var previewBar = new HorizontalSizer;
      previewBar.spacing = 6;
      previewBar.add(this.previewButton);
      previewBar.add(this.zoomCombo);
      previewBar.addStretch();
      previewBar.add(this.previewInfo);

      var previewSizer = new VerticalSizer;
      previewSizer.spacing = 6;
      previewSizer.add(previewBar);
      previewSizer.add(this.previewBox, 100);

      this.applyButton = new PushButton(this);
      this.applyButton.text = "Appliquer";
      this.applyButton.defaultButton = true;
      this.applyButton.enabled = HOO.hasSXT();
      this.applyButton.onClick = () => this.apply();

      this.closeButton = new PushButton(this);
      this.closeButton.text = "Fermer";
      this.closeButton.onClick = () => this.cancel();

      var buttons = new HorizontalSizer;
      buttons.spacing = 6;
      buttons.add(this.defaultsButton);
      buttons.addStretch();
      buttons.add(this.applyButton);
      buttons.add(this.closeButton);

      // --- Mise en page -----------------------------------------------------
      var left = new VerticalSizer;
      left.spacing = 6;
      left.add(viewSizer);
      left.add(presetSizer);
      left.add(analysisSizer);
      left.add(this.toolsLabel);
      for (var s = 0; s < this.sections.length; s++)
         left.add(this.sections[s]);
      left.addStretch();
      left.addSpacing(4);
      left.add(buttons);

      this.sizer = new HorizontalSizer;
      this.sizer.margin = 8;
      this.sizer.spacing = 10;
      this.sizer.add(left);
      this.sizer.add(previewSizer, 100);

      this.windowTitle = TITLE + " " + HOO.VERSION;

      this.updateControls();
      this.ensureLayoutUpdated();
      this.adjustToContents();
      var aw = ImageWindow.activeWindow;
      this.setTarget(aw.isNull ? null : aw.mainView);   // en dernier : ajuste la taille du dialogue
   }

   // Affiche le dialogue ; à la fermeture (Fermer, Échap ou croix), mémorise les réglages
   // et libère l'aperçu. Pas dans onClose : cancel() ne l'appelle pas (PI 1.9.5).
   run() {
      try {
         return this.execute();
      } finally {
         this.blinkTimer.stop();
         HOO.saveSettings(this.state);
         HOO.disposePreview(this.previewCache);
      }
   }

   addNumeric(parent, sizer, key, label, min, max, prec) {
      var c = this.newNumeric(parent, label, min, max, prec, this.labelWidth);
      c.onValueUpdated = (value) => {
         if (this.updating) return;
         this.state[key] = value;
         this.updatePresetCombo();
      };
      sizer.add(c);
      this.controls[key] = this.rows[key] = c;
   }

   newNumeric(parent, label, min, max, prec, labelWidth) {
      var c = new NumericControl(parent);
      c.label.text = label + " :";
      c.label.minWidth = labelWidth;
      c.setReal(prec > 0);
      c.setRange(min, max);
      c.slider.setRange(0, 1000);
      c.slider.minWidth = 200;
      c.setPrecision(prec);
      c.edit.minWidth = parent.font.width("0000.0000") + 8;
      return c;
   }

   addCheck(parent, sizer, key, label) {
      var row = new Control(parent);
      var c = new CheckBox(row);
      c.text = label;
      c.onCheck = (checked) => {
         if (this.updating) return;
         this.state[key] = checked;
         if (key === "nbnO3Auto") this.controls.nbnO3Boost.enabled = !checked;
         this.updatePresetCombo();
      };
      row.sizer = new HorizontalSizer;
      row.sizer.addSpacing(this.labelWidth + 4);
      row.sizer.add(c);
      row.sizer.addStretch();
      sizer.add(row);
      this.controls[key] = c;
      this.rows[key] = row;
   }

   // Seuil imposé : case « imposer » et valeur (sinon : valeur calculée au dernier « Appliquer »).
   addThreshold(parent, sizer, t) {
      var row = new Control(parent);
      var check = new CheckBox(row);
      check.toolTip = "Cochée : la valeur est imposée. Sinon elle est calculée depuis le fond " +
         "(la valeur affichée est celle du dernier « Appliquer »).";
      var num = this.newNumeric(row, THRESHOLD_LABELS[t], 0, 1, 4,
         this.labelWidth - parent.font.width("MM"));
      check.onCheck = (checked) => {
         if (this.updating) return;
         this.state[t + "_on"] = checked;
         num.enabled = checked;
         this.updatePresetCombo();
      };
      num.onValueUpdated = (value) => {
         if (this.updating) return;
         this.state[t + "_val"] = value;
      };
      row.sizer = new HorizontalSizer;
      row.sizer.spacing = 4;
      row.sizer.add(check);
      row.sizer.add(num, 100);
      sizer.add(row);
      this.thresholdRows[t] = row;
      this.controls[t + "_on"] = check;
      this.controls[t + "_val"] = num;
   }

   // Renfort automatique : montre la valeur trouvée dans le curseur (grisé).
   showBoost(boost) {
      if (this.state.method !== "nbn" || !this.state.nbnO3Auto) return;
      this.state.nbnO3Boost = boost;
      this.updating = true;
      this.controls.nbnO3Boost.setValue(boost);
      this.updating = false;
   }

   updatePresetCombo() {
      var index = HOO.PRESET_NAMES.indexOf(HOO.matchPreset(this.state));
      this.updating = true;
      this.presetCombo.currentItem = index >= 0 ? index : HOO.PRESET_NAMES.length;
      this.updating = false;
   }

   updateControls() {
      this.updating = true;
      try {
         for (var key in this.controls) {
            var c = this.controls[key];
            if (typeof this.state[key] === "boolean")
               c.checked = this.state[key];
            else
               c.setValue(this.state[key]);
         }
         for (var i = 0; i < HOO.MANUAL_THRESHOLDS.length; i++) {
            var t = HOO.MANUAL_THRESHOLDS[i];
            this.controls[t + "_val"].enabled = this.state[t + "_on"];
         }
         this.controls.nbnO3Boost.enabled = !this.state.nbnO3Auto;
         this.expertCheck.checked = this.state.expert;
      } finally {
         this.updating = false;
      }
      this.updatePresetCombo();
      this.updateAnalysis();
      this.applyLevel();
   }

   // Montre ou masque les lignes selon le niveau ; les valeurs ne changent pas.
   // Lignes visibles selon le niveau (expert ou simplifié) et le mode du préréglage.
   applyLevel() {
      var expert = this.state.expert, method = this.state.method, shown = {};
      for (var i = 0; i < HOO.PARAMS.length; i++) {
         var d = HOO.PARAMS[i], on = (expert || !!d.simple) && HOO.paramInMode(d, method);
         this.rows[d.key].visible = on;
         if (on) shown[d.group] = true;
      }
      var mine = HOO.thresholdNames(method);
      for (var t in this.thresholdRows)
         this.thresholdRows[t].visible = mine.indexOf(t) >= 0;
      this.thresholdBlock.visible = expert;
      for (var g = 0; g < GROUPS.length; g++) {
         var id = GROUPS[g].id;
         this.groupBars[id].visible = !!shown[id];
         this.groupSections[id].visible = !!shown[id] && this.groupExpanded[id];
      }
      this.fitToContents();
   }

   // adjustToContents() fixe la taille minimale à la taille atteinte : sans setVariableSize(),
   // le dialogue grandirait mais ne rétrécirait plus quand des lignes disparaissent.
   fitToContents() {
      this.setVariableSize();
      this.adjustToContents();
   }

   // Remet toutes les valeurs d'un préréglage ; l'option de sortie et le niveau sont gardés.
   resetTo(name) {
      var keepStarless = this.state.keepStarless, expert = this.state.expert;
      this.state = HOO.presetParams(name);
      this.state.keepStarless = keepStarless;
      this.state.expert = expert;
      this.updateControls();
   }

   // Une image est-elle choisie ? Sinon, le dit.
   checkTarget() {
      if (this.targetView && !this.targetView.isNull) return true;
      (new MessageBox("Choisissez une image.", TITLE, StdIcon.Warning, StdButton.Ok)).execute();
      return false;
   }

   showError(e) {
      console.criticalln(e.message);
      (new MessageBox(e.message, TITLE, StdIcon.Error, StdButton.Ok)).execute();
   }

   // Choisit l'image et l'analyse. currentView affecté par le code ne déclenche pas onViewSelected.
   setTarget(view) {
      this.targetView = view;
      if (view) this.viewList.currentView = view;
      this.analyze();
   }

   // Ouvre HOO Prep sur l'image choisie ; s'il a produit un master, le choisit.
   prepare() {
      this.blinkTimer.stop();
      this.lightPrepare(true);
      var d = new HOOPrepDialog(this.targetView);
      d.run();
      if (d.resultView) this.setTarget(d.resultView);
   }

   lightPrepare(lit) {
      this.prepareLit = lit;
      this.prepareFrame.backgroundColor = lit ? BLINK_COLOR : this.backgroundColor;
   }

   // Analyse l'image choisie ; les réglages ne changent pas. Une image refusée le dit dans la ligne d'analyse.
   analyze() {
      this.analysis = null;
      this.analysisError = "";
      if (this.targetView) {
         try {
            this.analysis = HOO.analyzeTarget(this.targetView);
         } catch (e) {
            this.analysisError = "Analyse impossible : " + e.message;
         }
      }
      this.updateAnalysis();
      this.blinkTimer.stop();
      if (this.analysis && this.analysis.rawStack) {
         this.blinks = 0;
         this.lightPrepare(true);
         this.blinkTimer.start();
      }
      // Le texte peut prendre plus de lignes : agrandir au besoin, sans réduire le dialogue.
      var w = this.width, h = this.height;
      this.fitToContents();
      this.resize(Math.max(w, this.width), Math.max(h, this.height));
   }

   // Ligne d'analyse, bouton du conseil s'il diffère du préréglage choisi, bouton HOO Prep si l'image semble brute.
   updateAnalysis() {
      var a = this.analysis;
      this.analysisLabel.text = a ? HOO.analysisText(a) : this.analysisError;
      var show = a !== null && a.suggestion !== null && a.suggestion !== this.state.preset;
      if (show) this.suggestButton.text = "Appliquer : " + HOO.PRESET_LABELS[a.suggestion];
      this.suggestButton.visible = show;
      this.prepareFrame.visible = a !== null && a.rawStack;
   }

   // Aperçu : étage A en cache (copie réduite), étage B et étoiles recalculés.
   preview() {
      if (!this.checkTarget()) return;
      console.abortEnabled = true;
      this.enabled = false;
      var w = null;
      try {
         var r = HOO.previewUpdate(this.previewCache, this.targetView, HOO.toProcessParams(this.state));
         w = r.window;
         this.showBoost(r.o3Boost);
         this.previewBitmap = w.mainView.image.render();
         var times = (r.timeA > 0 ? "canaux " + r.timeA.toFixed(1) + " s, " : "") +
            "composition " + r.timeB.toFixed(1) + " s";
         this.previewInfo.text = this.previewBitmap.width + " × " + this.previewBitmap.height +
            " px (1/" + Math.round(1 / r.scale) + ") — " + times;
         console.writeln(TITLE + " : aperçu " + this.targetView.id + ", " + times);
         this.updatePreviewView();
      } catch (e) {
         this.showError(e);
      } finally {
         if (w && !w.isNull) w.forceClose();
         console.abortEnabled = false;
         this.enabled = true;
      }
   }

   // Facteur d'affichage du niveau courant (ou d'un autre niveau).
   zoomK(level) {
      var vp = this.previewBox.viewport, b = this.previewBitmap;
      return HOO.zoomFactor(level === undefined ? this.zoomLevel : level, b.width, b.height,
         vp.width, vp.height);
   }

   fitFactor() {
      return this.zoomK(0);
   }

   // Change de niveau en gardant fixe le point écran (mx, my).
   setZoom(level, mx, my) {
      var b = this.previewBitmap, vp = this.previewBox.viewport;
      var sx = 0, sy = 0;
      if (b) {
         var pos = this.previewBox.scrollPosition, k = this.zoomK(), k2 = this.zoomK(level);
         sx = HOO.zoomAt(pos.x, mx, k, k2, b.width, vp.width);
         sy = HOO.zoomAt(pos.y, my, k, k2, b.height, vp.height);
      }
      this.zoomLevel = level;
      this.zoomCombo.currentItem = level;
      this.updatePreviewView();
      this.scrollTo(sx, sy);
   }

   // Défilement borné à l'image affichée.
   scrollTo(x, y) {
      var b = this.previewBitmap, vp = this.previewBox.viewport;
      if (!b) return;
      var k = this.zoomK();
      this.previewBox.scrollPosition = new Point(
         HOO.clampScroll(x, Math.round(b.width * k), vp.width),
         HOO.clampScroll(y, Math.round(b.height * k), vp.height));
      vp.update();
   }

   // Plages de défilement du niveau courant ; la position est gardée (bornée) et redessinée.
   updatePreviewView() {
      var vp = this.previewBox.viewport, b = this.previewBitmap;
      if (!b) {
         vp.update();
         return;
      }
      var k = this.zoomK(), pos = this.previewBox.scrollPosition;
      this.previewBox.setHorizontalScrollRange(0, Math.max(0, Math.round(b.width * k) - vp.width));
      this.previewBox.setVerticalScrollRange(0, Math.max(0, Math.round(b.height * k) - vp.height));
      this.scrollTo(pos.x, pos.y);
   }

   // Dessine la seule partie visible du bitmap, à l'échelle du niveau ; pixels nets au-delà de 1:1.
   paintPreview(x0, y0, x1, y1) {
      var vp = this.previewBox.viewport, b = this.previewBitmap;
      var g = new Graphics(vp);
      try {
         g.fillRect(x0, y0, x1, y1, new Brush(0xff202020));
         if (!b) return;
         var k = this.zoomK(), pos = this.previewBox.scrollPosition;
         var ox = HOO.zoomOrigin(pos.x, Math.round(b.width * k), vp.width);
         var oy = HOO.zoomOrigin(pos.y, Math.round(b.height * k), vp.height);
         var sx0 = Math.max(0, Math.floor((x0 - ox) / k)), sx1 = Math.min(b.width, Math.ceil((x1 - ox) / k));
         var sy0 = Math.max(0, Math.floor((y0 - oy) / k)), sy1 = Math.min(b.height, Math.ceil((y1 - oy) / k));
         if (sx1 <= sx0 || sy1 <= sy0) return;
         g.smoothInterpolation = k < 1;
         g.drawScaledBitmapRect(
            new Rect(Math.round(ox + sx0 * k), Math.round(oy + sy0 * k),
               Math.round(ox + sx1 * k), Math.round(oy + sy1 * k)),
            b, new Rect(sx0, sy0, sx1, sy1));
      } finally {
         g.end();
      }
   }

   apply() {
      if (!this.checkTarget()) return;
      HOO.saveSettings(this.state);
      var t0 = Date.now();
      console.show();
      console.writeln("<end><cbr><br><b>" + TITLE + "</b> : " + this.targetView.id + ", préréglage " +
         HOO.PRESET_LABELS[HOO.matchPreset(this.state)]);
      console.abortEnabled = true;
      this.enabled = false;
      try {
         var r = HOO.process(this.targetView, HOO.toProcessParams(this.state));
         var t = r.thresholds, txt = [], names = HOO.thresholdNames(this.state.method);
         for (var i = 0; i < names.length; i++) {
            var name = names[i];
            txt.push(name + " " + t[name].toFixed(4));
            // Seuil non imposé : on affiche la valeur calculée, prête à être imposée.
            if (!this.state[name + "_on"])
               this.state[name + "_val"] = Math.max(0, Math.min(1, t[name]));
         }
         console.writeln("Seuils : " + txt.join(", "));
         if (this.state.method === "nbn")
            console.writeln("Renfort de l'OIII : " + r.o3Boost.toFixed(3) + (this.state.nbnO3Auto ? " (automatique)" : ""));
         this.showBoost(r.o3Boost);
         console.writeln("Vue produite : " + r.hoo.mainView.id +
            (r.starless ? " et " + r.starless.mainView.id : "") +
            " (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
         this.updateControls();
         HOO.saveSettings(this.state);
      } catch (e) {
         this.showError(e);
      } finally {
         console.abortEnabled = false;
         this.enabled = true;
      }
   }
}

// En dernier : ce fichier inclut ImageSolver.js, dont les macros TITLE et VERSION remplacent ces mots dans la suite.
#undef TITLE
#include "HOOPrepDialog.js"

function main() {
   (new HOODialog()).run();
}

main();
