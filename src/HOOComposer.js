// HOOComposer.js : dialogue du HOO Composer (Script > Utilities > HOOComposer).
// Les calculs sont dans HOOCore.js ; ce fichier n'est que l'interface.
// Runtime V8 (PixInsight 1.9.4 et plus) : classes, constantes TextAlignment, StdIcon…

#engine v8
#feature-id    Utilities > HOOComposer
#feature-info  Composition HOO (Hα rouge-orangé, OIII bleu-gris) depuis un master RGB \
               linéaire pris sous filtre bibande Hα/OIII. La vue source n'est pas modifiée.

CoreApplication.ensureMinimumVersion(1, 9, 4);

#include "HOOCore.js"

#define TITLE "HOO Composer"

// Libellés des seuils imposables à la main (sinon calculés depuis le fond).
var THRESHOLD_LABELS = {
   noirHa: "Point noir Hα", blancHa: "Point blanc Hα",
   seuilO: "Seuil de l'OIII fin", ampO: "Rampe de l'OIII fin",
   porteO: "Porte de l'OIII lissé", largeurO: "Largeur de la porte"
};

// Groupes repliables, dans l'ordre ; expanded : ouvert à l'ouverture du dialogue.
var GROUPS = [
   { id: "A", title: "Canaux (étage A)", expanded: false },
   { id: "T", title: "Seuils", expanded: false },
   { id: "B", title: "Couleurs (étage B)", expanded: true },
   { id: "C", title: "Contraste local", expanded: false },
   { id: "S", title: "Étoiles", expanded: true },
   { id: "O", title: "Sortie", expanded: true }
];

class HOODialog extends Dialog {
   constructor() {
      super();
      this.state = HOO.loadSettings();
      this.updating = false;    // vrai pendant une mise à jour des contrôles par le code
      this.controls = {};       // clé de réglage → contrôle
      this.targetView = null;
      this.previewCache = {};   // étage A de l'aperçu (HOO.previewUpdate)
      this.previewBitmap = null;
      this.previewFit = true;   // ajusté à la fenêtre, sinon 1:1

      this.labelWidth = 0;
      for (var i = 0; i < HOO.PARAMS.length; i++)
         this.labelWidth = Math.max(this.labelWidth, this.font.width(HOO.PARAMS[i].label + " :"));
      this.labelWidth += 8;

      // --- Image cible ------------------------------------------------------
      this.viewList = new ViewList(this);
      this.viewList.getMainViews();
      var aw = ImageWindow.activeWindow;
      if (!aw.isNull) {
         this.targetView = aw.mainView;
         this.viewList.currentView = aw.mainView;
      }
      this.viewList.onViewSelected = (view) => {
         this.targetView = view.isNull ? null : view;
      };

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

      var presetSizer = new HorizontalSizer;
      presetSizer.spacing = 4;
      presetSizer.add(presetLabel);
      presetSizer.add(this.presetCombo, 100);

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
            this.controls[d.key] = d.type === "bool" ?
               this.addCheck(section, ss, d.key, d.label) :
               this.addNumeric(section, ss, d.key, d.label, d.min, d.max, d.prec);
         }
         if (group.id === "T") {
            var note = new Label(section);
            note.text = "Seuils imposés (cases cochées ; sinon calculés depuis le fond) :";
            ss.addSpacing(6);
            ss.add(note);
            for (var m = 0; m < HOO.MANUAL_THRESHOLDS.length; m++)
               this.addThreshold(section, ss, HOO.MANUAL_THRESHOLDS[m]);
         }
         section.sizer = ss;
         var bar = new SectionBar(this, group.title);
         bar.setSection(section);
         bar.onToggleSection = (bar, toggleBegin) => {
            if (!toggleBegin) this.adjustToContents();
         };
         if (!group.expanded) section.hide();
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

      this.fitCheck = new CheckBox(this);
      this.fitCheck.text = "Ajuster à la fenêtre";
      this.fitCheck.toolTip = "Décochée : affichage 1:1 de la copie réduite, avec défilement.";
      this.fitCheck.checked = this.previewFit;
      this.fitCheck.onCheck = (checked) => {
         this.previewFit = checked;
         this.updatePreviewView();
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

      var previewBar = new HorizontalSizer;
      previewBar.spacing = 6;
      previewBar.add(this.previewButton);
      previewBar.add(this.fitCheck);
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
      this.onClose = () => {
         HOO.saveSettings(this.state);
         HOO.disposePreview(this.previewCache);
      };

      this.updateControls();
      this.ensureLayoutUpdated();
      this.adjustToContents();
   }

   addNumeric(parent, sizer, key, label, min, max, prec) {
      var c = this.newNumeric(parent, label, min, max, prec, this.labelWidth);
      c.onValueUpdated = (value) => {
         if (this.updating) return;
         this.state[key] = value;
         this.updatePresetCombo();
      };
      sizer.add(c);
      return c;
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
      var c = new CheckBox(parent);
      c.text = label;
      c.onCheck = (checked) => {
         if (this.updating) return;
         this.state[key] = checked;
         this.updatePresetCombo();
      };
      var row = new HorizontalSizer;
      row.addSpacing(this.labelWidth + 4);
      row.add(c);
      row.addStretch();
      sizer.add(row);
      return c;
   }

   // Seuil imposé : case « imposer » et valeur (sinon : valeur calculée au dernier « Appliquer »).
   addThreshold(parent, sizer, t) {
      var check = new CheckBox(parent);
      check.toolTip = "Cochée : la valeur est imposée. Sinon elle est calculée depuis le fond " +
         "(la valeur affichée est celle du dernier « Appliquer »).";
      var num = this.newNumeric(parent, THRESHOLD_LABELS[t], 0, 1, 4,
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
      var row = new HorizontalSizer;
      row.spacing = 4;
      row.add(check);
      row.add(num, 100);
      sizer.add(row);
      this.controls[t + "_on"] = check;
      this.controls[t + "_val"] = num;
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
      } finally {
         this.updating = false;
      }
      this.updatePresetCombo();
   }

   // Remet toutes les valeurs d'un préréglage ; l'option de sortie est gardée.
   resetTo(name) {
      var keep = this.state.keepStarless;
      this.state = HOO.presetParams(name);
      this.state.keepStarless = keep;
      this.updateControls();
   }

   // Aperçu : étage A en cache (copie réduite), étage B et étoiles recalculés.
   preview() {
      if (!this.targetView || this.targetView.isNull) {
         (new MessageBox("Choisissez une image.", TITLE, StdIcon.Warning, StdButton.Ok)).execute();
         return;
      }
      console.abortEnabled = true;
      this.enabled = false;
      var w = null;
      try {
         var r = HOO.previewUpdate(this.previewCache, this.targetView, HOO.toProcessParams(this.state));
         w = r.window;
         this.previewBitmap = w.mainView.image.render();
         var times = (r.timeA > 0 ? "canaux " + r.timeA.toFixed(1) + " s, " : "") +
            "composition " + r.timeB.toFixed(1) + " s";
         this.previewInfo.text = this.previewBitmap.width + " × " + this.previewBitmap.height +
            " px (1/" + Math.round(1 / r.scale) + ") — " + times;
         console.writeln(TITLE + " : aperçu " + this.targetView.id + ", " + times);
         this.updatePreviewView();
      } catch (e) {
         console.criticalln(e.message);
         (new MessageBox(e.message, TITLE, StdIcon.Error, StdButton.Ok)).execute();
      } finally {
         if (w && !w.isNull) w.forceClose();
         console.abortEnabled = false;
         this.enabled = true;
      }
   }

   // Plages de défilement (1:1 seulement) et nouveau dessin.
   updatePreviewView() {
      var vp = this.previewBox.viewport, b = this.previewBitmap;
      var fit = this.previewFit || !b;
      this.previewBox.setHorizontalScrollRange(0, fit ? 0 : Math.max(0, b.width - vp.width));
      this.previewBox.setVerticalScrollRange(0, fit ? 0 : Math.max(0, b.height - vp.height));
      vp.update();
   }

   paintPreview(x0, y0, x1, y1) {
      var vp = this.previewBox.viewport, b = this.previewBitmap;
      var g = new Graphics(vp);
      try {
         g.fillRect(x0, y0, x1, y1, new Brush(0xff202020));
         if (!b) return;
         if (this.previewFit) {
            var k = Math.min(vp.width / b.width, vp.height / b.height);
            var w = Math.max(1, Math.round(b.width * k)), h = Math.max(1, Math.round(b.height * k));
            var x = Math.round((vp.width - w) / 2), y = Math.round((vp.height - h) / 2);
            g.drawScaledBitmap(new Rect(x, y, x + w, y + h), b);
         } else {
            var pos = this.previewBox.scrollPosition;
            g.drawBitmap(-pos.x, -pos.y, b);
         }
      } finally {
         g.end();
      }
   }

   apply() {
      if (!this.targetView || this.targetView.isNull) {
         (new MessageBox("Choisissez une image.", TITLE, StdIcon.Warning, StdButton.Ok)).execute();
         return;
      }
      HOO.saveSettings(this.state);
      var t0 = Date.now();
      console.show();
      console.writeln("<end><cbr><br><b>" + TITLE + "</b> : " + this.targetView.id + ", préréglage " +
         HOO.PRESET_LABELS[HOO.matchPreset(this.state)]);
      console.abortEnabled = true;
      this.enabled = false;
      try {
         var r = HOO.process(this.targetView, HOO.toProcessParams(this.state));
         var t = r.thresholds, txt = [];
         for (var i = 0; i < HOO.MANUAL_THRESHOLDS.length; i++) {
            var name = HOO.MANUAL_THRESHOLDS[i];
            txt.push(name + " " + t[name].toFixed(4));
            // Seuil non imposé : on affiche la valeur calculée, prête à être imposée.
            if (!this.state[name + "_on"])
               this.state[name + "_val"] = Math.max(0, Math.min(1, t[name]));
         }
         console.writeln("Seuils : " + txt.join(", "));
         console.writeln("Vue produite : " + r.hoo.mainView.id +
            (r.starless ? " et " + r.starless.mainView.id : "") +
            " (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
         this.updateControls();
         HOO.saveSettings(this.state);
      } catch (e) {
         console.criticalln(e.message);
         (new MessageBox(e.message, TITLE, StdIcon.Error, StdButton.Ok)).execute();
      } finally {
         console.abortEnabled = false;
         this.enabled = true;
      }
   }
}

function main() {
   (new HOODialog()).execute();
}

main();
