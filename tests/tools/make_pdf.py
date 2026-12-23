"""Génère docs/HOO_Composer.pdf : concept et opérations du HOO Composer, illustrés sur IC 405 et SH2-142,
et préparation du master avec HOO Prep.

Figures : docs/images/*.jpg, produites dans PixInsight par figures_ic405.js, figures_sh2142.js
et figures_ngc_prep.js (tests/tools), sauf la 30 : capture du dialogue (HOODialog.render()).
Usage : python3 tests/tools/make_pdf.py
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.expanduser("~/.claude/skills/pdf-report/scripts"))
from pdf_report import Report
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from bump_version import read_version

IMG = os.path.join(ROOT, "docs", "images")
OUT = os.path.join(ROOT, "docs", "HOO_Composer.pdf")
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"

# Seuils calculés par le script sur IC 405 (image entière, préréglage Orange v3),
# relevés par figures_ic405.js.
SEUILS = {
    "noirHa": "0,1372",
    "blancHa": "0,7348",
    "seuilO": "0,1340",
    "ampO": "0,0502",
    "porteO": "0,1268",
    "largeurO": "0,0121",
}

# Point noir du Classique sur SH2-142 (image entière), relevé par figures_sh2142.js.
SEUIL_NOIRC = "0,0999"


class Doc(Report):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.add_font("Mono", "", MONO)

    def _keep(self, needed):
        if self.get_y() + needed > self.h - self.b_margin:
            self.add_page()

    def h1(self, text):
        self._keep(70)
        super().h1(text)

    def h2(self, text):
        self._keep(35)
        super().h2(text)

    def table(self, headers, rows, col_widths=None):
        """Tableau gardé d'un seul tenant (estimation : une ligne de 7,5 mm par rangée)."""
        self._keep(7.5 * (len(rows) + 1) + 4)
        super().table(headers, rows, col_widths)

    def bold_bullet(self, label, text, indent=10):
        """Puce à libellé gras ; les lignes suivantes s'alignent sous le libellé."""
        self.set_text_color(30, 30, 30)
        self.set_x(self.l_margin + indent)
        self.set_font("DejaVu", "", 9)
        self.cell(4, 5, "\u2022")
        saved = self.l_margin
        self.set_left_margin(saved + indent + 4)
        self.set_font("DejaVu", "B", 9)
        self.write(5, label + " ")
        self.set_font("DejaVu", "", 9)
        self.write(5, text)
        self.set_left_margin(saved)
        self.ln(6)

    def code(self, text):
        self.ln(1)
        self.set_font("Mono", "", 7.5)
        self.set_fill_color(244, 244, 244)
        self.set_text_color(30, 30, 30)
        self.multi_cell(0, 4.2, text, fill=True)
        self.ln(2)

    def figures(self, items, width=58):
        """items : [(fichier, légende)], côte à côte, sur une même page."""
        gap = 4
        total = len(items) * width + (len(items) - 1) * gap
        x0 = (self.w - total) / 2
        sizes = [Image.open(os.path.join(IMG, n + ".jpg")).size for n, _ in items]
        h = max(width * ih / iw for iw, ih in sizes)
        if self.get_y() + h + 12 > self.h - self.b_margin:
            self.add_page()
        y = self.get_y()
        for i, (name, caption) in enumerate(items):
            x = x0 + i * (width + gap)
            self.image(os.path.join(IMG, name + ".jpg"), x=x, y=y, w=width)
            self.set_xy(x, y + h + 1)
            self.set_font("DejaVu", "I", 7.5)
            self.set_text_color(60, 60, 60)
            self.multi_cell(width, 3.8, caption, align="C")
        self.set_y(y + h + 12)


def build():
    pdf = Doc(
        title="HOO Composer",
        subtitle="Concept et opérations, avec HOO Prep",
        header_text="HOO Composer — concept et opérations",
    )
    pdf.title_page(
        summary=(
            "HOO Composer est un script PixInsight qui transforme un master RGB linéaire, "
            "pris avec un capteur couleur derrière un filtre bibande Hα/OIII, en une image HOO aux "
            "étoiles RGB naturelles. Il propose deux préréglages, « Orange v3 » pour les cibles "
            "dominées par le Hα et « Classique » pour celles riches en OIII, et conseille l'un ou "
            "l'autre après analyse de l'image. Ce document explique d'où viennent les deux canaux, "
            "pourquoi la chaîne est coupée en deux étages, puis détaille chaque opération, "
            "illustrée par les images intermédiaires réelles du script sur IC 405 (l'Étoile "
            "flamboyante) et SH2-142 (le Sorcier). La section 10 présente HOO Prep, le script "
            "compagnon qui prépare ce master à partir d'un empilement."
        ),
        extra_lines=[
            f"HOO Composer {read_version(Path(ROOT), 'composer')}, HOO Prep {read_version(Path(ROOT), 'prep')}",
            "Données : Seestar S50 Pro, filtre SVBony SV220 Hα/OIII 7 nm",
            "Décembre 2026",
        ],
    )

    # ------------------------------------------------------------------ 1
    pdf.add_page()
    pdf.h1("1. Le concept")
    pdf.h2("1.1 Deux raies dans une image couleur")
    pdf.body(
        "Un filtre bibande ne laisse passer que deux bandes étroites : la raie Hα de l'hydrogène "
        "(656 nm, rouge profond) et la raie OIII de l'oxygène doublement ionisé (496 et 501 nm, "
        "bleu-vert). Derrière ce filtre, la matrice de Bayer d'un capteur couleur trie les deux "
        "raies d'elle-même : les pixels rouges ne voient que le Hα ; les pixels verts et bleus "
        "voient l'OIII, qui tombe à la frontière de leurs deux bandes. On en tire donc deux "
        "canaux à partir du seul master RGB :"
    )
    pdf.code("Hα   = R\nOIII = (G + B) / 2")
    pdf.body(
        "Ce tri n'est pas parfait : les filtres verts et bleus du capteur gardent une petite "
        "sensibilité à 656 nm. Une partie du Hα, très intense, se retrouve dans G et B et "
        "contamine l'OIII : sans correction, toute la nébuleuse Hα paraît contenir de l'OIII. "
        "La première opération du script retire cette fuite."
    )

    pdf.h2("1.2 La palette HOO")
    pdf.body(
        "Une image HOO met le Hα dans le rouge et l'OIII dans le vert et le bleu. Fait "
        "brutalement, cela donne une nébuleuse rouge pur et des zones OIII cyan. Les deux "
        "préréglages vont plus loin, chacun à sa façon. « Classique » (§ 5) confie la couleur au "
        "process NarrowbandNormalization : bord rouge pâle, cœur bleu, ciel bleu nuit. "
        "« Orange v3 » (§ 4), mis au point à la main sur IC 405, donne :"
    )
    pdf.bold_bullet(
        "Hα rouge-orangé :",
        "une part du Hα (56 %) passe aussi dans le vert, ce qui "
        "tourne la teinte vers 32° au lieu du rouge pur.",
    )
    pdf.bold_bullet(
        "OIII bleu-gris et contenu :",
        "l'OIII n'est coloré que là où il est réellement "
        "présent (deux portes, voir § 4) et seulement au sein de la nébuleuse.",
    )
    pdf.bold_bullet(
        "Ciel neutre relevé :",
        "un piédestal légèrement chaud évite un fond noir bouché, sans dominante.",
    )
    pdf.bold_bullet(
        "Étoiles naturelles :",
        "elles sont retirées avant la composition, puis "
        "remises avec leurs couleurs RGB d'origine, adoucies.",
    )

    pdf.h2("1.3 Deux étages")
    pdf.body(
        "Certaines opérations sont lentes (étirement adaptatif, StarXTerminator, "
        "NoiseXTerminator : plusieurs minutes en pleine résolution) mais ne dépendent que des "
        "réglages des canaux. Les autres, purement arithmétiques (PixelMath), prennent moins "
        "d'une seconde sur l'aperçu. La chaîne est donc coupée en deux :"
    )
    pdf.bold_bullet(
        "Étage A, canaux :",
        "extraction, correction de la fuite, étirement, "
        "séparation des étoiles, débruitage, flous. Calculé une fois, gardé en cache.",
    )
    pdf.bold_bullet(
        "Étage B, composition :",
        "seuils automatiques, mise en couleur, contraste "
        "local, puis retour des étoiles. Refait à chaque aperçu.",
    )
    pdf.code(
        "master RGB linéaire\n"
        "  └─ étage A ─┬─ Hα sans étoiles (Ha_sl)\n"
        "              ├─ OIII lissé (O_smooth) ─┐\n"
        "              ├─ OIII fin (O_n) ────────┼─ étage B : seuils → h, O_g → R, G, B → LHE\n"
        "              └─ étoiles RGB ───────────┴──────────────────── recombinaison → <image>_HOO"
    )
    pdf.info_box(
        "Les figures qui suivent sont les images intermédiaires du script sur le master "
        "linéaire d'IC 405 (4318 × 7678 px), réduites 8 fois ; celles des § 5 et 7 "
        "viennent du master de SH2-142 (1692 × 1692 px), sauf mention contraire. Les images linéaires y sont étirées pour "
        "l'affichage seulement."
    )

    # ------------------------------------------------------------------ 2
    pdf.add_page()
    pdf.h1("2. Étage A : les canaux")
    pdf.h2("2.1 Extraction et fuite du Hα")
    pdf.body(
        "Le Hα est le canal R du master. Le script mesure la médiane de son fond (fond_Hα). "
        "L'OIII est la moyenne de G et B, dont on retire la part du Hα qui y a fui, au-dessus "
        "du fond seulement, pour ne pas assombrir le ciel :"
    )
    pdf.code("OIII_c = max(0, (G + B)/2 − kLeak · (Hα − fond_Hα))        kLeak = 0,22")
    pdf.figures(
        [
            ("01_rgb_lineaire", "Master RGB linéaire"),
            ("02_ha_lineaire", "Hα = R"),
            ("03_oiii_brut", "OIII brut = (G+B)/2 : la nébuleuse Hα y apparaît"),
            (
                "04_oiii_corrige",
                "OIII corrigé de la fuite : il reste l'OIII réel, autour d'AE Aurigae",
            ),
        ],
        width=43,
    )

    pdf.h2("2.2 Étirement")
    pdf.body(
        "Le Hα et l'OIII corrigé sont étirés séparément avec MultiscaleAdaptiveStretch (MAS), "
        "sans saturation : fond visé 0,12, agressivité 0,7, compression 0,4, récupération du "
        "contraste 1. MAS se cale sur une région de fond : par défaut, le script cherche la tuile "
        "de 400 px dont la médiane est la plus basse (bords ignorés) et la donne aux deux canaux, "
        "qui partagent ainsi le même ciel. C'est ce réglage qui a permis de retrouver le rendu "
        "fait à la main : l'estimation du fond par MAS seul était la cause des écarts initiaux."
    )

    pdf.h2("2.3 Étoiles")
    pdf.body(
        "Une copie du master RGB est étirée de la même façon, saturation active, puis "
        "StarXTerminator en extrait la couche d'étoiles (mode unscreen) : ce seront les étoiles "
        "finales, avec leurs vraies couleurs. StarXTerminator retire ensuite les étoiles du Hα "
        "et de l'OIII étirés : la composition se fait sans étoiles, sinon elles prendraient la "
        "couleur de la nébuleuse."
    )

    pdf.h2("2.4 Débruitage et deux versions de l'OIII")
    pdf.body(
        "L'OIII est faible et bruité. Le script en garde deux versions aux rôles différents :"
    )
    pdf.bold_bullet(
        "OIII fin (O_n) :",
        "NoiseXTerminator fort (0,95, détail 0,1), puis flou "
        "gaussien de σ 2,5 px. Il donne la forme et le détail de l'OIII.",
    )
    pdf.bold_bullet(
        "OIII lissé (O_smooth) :",
        "NoiseXTerminator 0,7, puis flou de σ 12 px. Il "
        "ne sert qu'à décider où l'OIII est réel (porte, § 4.2).",
    )
    pdf.body("Le Hα sans étoiles reçoit un NoiseXTerminator de 0,5.")
    pdf.figures(
        [
            ("05_ha_sans_etoiles", "Hα étiré, sans étoiles, débruité (Ha_sl)"),
            ("06_oiii_lisse", "OIII lissé (O_smooth), contraste renforcé"),
            (
                "07_oiii_fin",
                "OIII fin (O_n), contraste renforcé : le fond reste marbré de bruit",
            ),
            (
                "08_etoiles",
                (
                    "Étoiles RGB (SXT) ; réduites, seules les plus brillantes "
                    "restent visibles"
                ),
            ),
        ],
        width=43,
    )

    # ------------------------------------------------------------------ 3
    pdf.h1("3. Seuils automatiques")
    pdf.body(
        "Cette section et la suivante décrivent « Orange v3 ». "
        "La composition a besoin de points noirs, de points blancs et de seuils. Faits à la main "
        "sur IC 405, ils ne valaient que pour cette image. Le script les déduit des statistiques "
        "robustes du fond de chaque canal étiré, mesurées sur l'image entière : m, la médiane, et "
        "s = 1,4826 × MAD, l'écart-type robuste (insensible aux étoiles et à la nébuleuse "
        "brillante)."
    )
    pdf.table(
        ["Seuil", "Formule", "Défaut", "IC 405"],
        [
            ["Point noir Hα", "m(Hα) + kN·s(Hα)", "kN = −0,5", SEUILS["noirHa"]],
            [
                "Point blanc Hα",
                "noir + fW·(centile pW − noir)",
                "pW = 99,99 ; fW = 1,24",
                SEUILS["blancHa"],
            ],
            ["Seuil de l'OIII fin", "m(O_n) + kO·s(O_n)", "kO = 1,3", SEUILS["seuilO"]],
            ["Rampe de l'OIII fin", "kA·s(O_n)", "kA = 7,3", SEUILS["ampO"]],
            [
                "Porte de l'OIII lissé",
                "m(O_smooth) + kG·s(O_smooth)",
                "kG = 0,3",
                SEUILS["porteO"],
            ],
            ["Largeur de la porte", "wG·s(O_smooth)", "wG = 1,75", SEUILS["largeurO"]],
        ],
        col_widths=[38, 62, 42, 28],
    )
    pdf.body(
        "Les coefficients par défaut ont été calibrés pour que le script reproduise le rendu fait "
        "à la main. Le point blanc a besoin de la marge fW : celui de la version manuelle (0,74) "
        "dépassait le maximum des données, aucun centile seul ne pouvait l'atteindre. Chaque "
        "seuil peut aussi être imposé à la main (mode expert, groupe « Seuils ») ; après "
        "« Appliquer », le dialogue affiche les valeurs calculées, prêtes à être reprises."
    )
    pdf.warning_box(
        "Sur un champ entièrement occupé par la nébuleuse, la médiane mesure la nébuleuse et non "
        "le ciel : les seuils automatiques sont alors faussés. Il faut les imposer à la main."
    )

    # ------------------------------------------------------------------ 4
    pdf.h1("4. Étage B : la composition Orange v3")
    pdf.h2("4.1 Le Hα normalisé, h")
    pdf.body(
        "Le Hα est ramené entre son point noir et son point blanc, puis courbé par une fonction "
        "de transfert des tons moyens (mtf) : γ < 0,5 éclaircit les tons faibles."
    )
    pdf.code(
        "h = mtf(γHα, clamp((Ha_sl − noirHa) / (blancHa − noirHa)))        γHα = 0,3"
    )

    pdf.h2("4.2 L'OIII retenu, O_g")
    pdf.body("L'OIII coloré est le produit de trois facteurs, chacun entre 0 et 1 :")
    pdf.code(
        "O_g = mtf(γO, clamp((O_n − seuilO) / ampO))            forme : l'OIII fin, en rampe\n"
        "    · clamp((O_smooth − porteO) / largeurO)            porte : là où l'OIII lissé existe\n"
        "    · min(1, 2h)                                       dans la nébuleuse Hα seulement\n"
        "                                                       γO = 0,5"
    )
    pdf.body(
        "La rampe ne garde que l'OIII nettement au-dessus du fond ; la porte, calculée sur la "
        "version très lissée, élimine les grains de bruit isolés qui franchiraient la rampe ; le "
        "dernier facteur empêche l'OIII de colorer le ciel hors de la nébuleuse."
    )
    pdf.figures(
        [
            ("09_h", "h : Hα normalisé et courbé"),
            ("10_og", "O_g : OIII retenu"),
            ("11_hoo_sans_etoiles", "Composition Orange v3, sans étoiles, après LHE"),
        ]
    )

    pdf.h2("4.3 Mise en couleur")
    pdf.body("Avec b le piédestal du ciel et k = 0,95·(1 − b) :")
    pdf.code(
        "R = skyR·b + k · h · (1 − aR·O_g)\n"
        "G = skyG·b + k · (gH · h · (1 − gA·O_g) + gO · O_g)\n"
        "B = skyB·b + k · (bH · h + bO · O_g · (1 − aB·h))"
    )
    pdf.table(
        ["Coefficient", "Rôle", "Valeur"],
        [
            ["γHα, γO", "Courbes du Hα et de l'OIII", "0,3 ; 0,5"],
            ["aR", "Baisse du rouge sous l'OIII (cœur plus bleu)", "0,15"],
            ["gH", "Part du Hα dans le vert (teinte orangée)", "0,56"],
            ["gA", "Baisse de ce vert sous l'OIII", "0,1"],
            ["gO", "Part de l'OIII dans le vert", "0,26"],
            ["bH", "Part du Hα dans le bleu", "0,07"],
            ["bO", "Part de l'OIII dans le bleu", "1"],
            ["aB", "Baisse du bleu de l'OIII là où le Hα est fort", "0,4"],
            ["b", "Piédestal du ciel", "0,095"],
            [
                "skyR, skyG, skyB",
                "Teinte du ciel (facteurs du piédestal)",
                "1 ; 0,97 ; 0,9",
            ],
        ],
        col_widths=[36, 98, 36],
    )
    pdf.body(
        "Avec gO = 0,26 et bO = 1, l'OIII est un bleu peu saturé, tiré vers le gris par le Hα "
        "qui le recouvre : c'est le cœur bleu-gris autour d'AE Aurigae."
    )

    pdf.h2("4.4 Contraste local")
    pdf.body(
        "Deux passes de LocalHistogramEqualization, chacune désactivable, relèvent les "
        "structures : la première à grande échelle (rayon 128 px, pente 1,5, quantité 0,35), "
        "la seconde à échelle moyenne (rayon 40 px, pente 1,4, quantité 0,25). Le Classique "
        "utilise les mêmes."
    )

    # ------------------------------------------------------------------ 5
    pdf.h1("5. Étage B : le Classique (NarrowbandNormalization)")
    pdf.body(
        "Sur une cible riche en OIII, Orange v3 étouffe le bleu : il n'admet l'OIII que là où le "
        "Hα est présent. Le Classique suit une autre voie, inspirée de la chaîne d'AstroWizard et "
        "calibrée sur son rendu de SH2-142. Il ne sépare pas les canaux : il part de l'image RGB "
        "sans étoiles, et c'est NarrowbandNormalization (NBN), process natif de PixInsight, qui "
        "équilibre le Hα et l'OIII."
    )
    pdf.h2("5.1 L'entrée")
    pdf.body(
        "StarXTerminator retire les étoiles du master encore linéaire. L'image est ensuite étirée "
        "de façon liée : une seule fonction de transfert pour les trois canaux, qui amène leur "
        "médiane moyenne vers 0,15, puis une courbe qui éclaircit les tons moyens, et NXT à 0,9. "
        "L'étirement lié est essentiel : étirer avec MAS aplatissait le rapport OIII/Hα d'une "
        "zone à l'autre, et NBN rendait alors toute la nébuleuse d'une seule teinte. Cette entrée "
        "n'est calculée qu'au premier usage du Classique, puis gardée en cache."
    )
    pdf.h2("5.2 Point noir et NBN")
    pdf.body(
        "Un seul seuil automatique, le point noir, mesuré sur la luminance L. Il est décalé pour "
        "chaque canal de l'écart entre sa médiane et celle de L : le fond entre neutre dans NBN, "
        "sinon il en sortirait bleu."
    )
    pdf.code(
        "noirC = m(L) + kNc · min(s(L), 0,03)                 kNc = −2,5 ; SH2-142 : "
        + SEUIL_NOIRC
        + "\nnoir du canal c = noirC + m(c) − m(L)"
    )
    pdf.body(
        "La borne 0,03 sert aux champs remplis de nébulosité, où s(L) mesure la nébuleuse et non "
        "le ciel. NBN est ensuite appliqué avec la palette HOO, mode de mélange 1, luminosité sur "
        "Off :"
    )
    pdf.table(
        ["Réglage du dialogue", "Rôle", "Valeur"],
        [
            ["Mélange du Hα", "Part du Hα mêlée à l'OIII", "0,529"],
            ["Renfort de l'OIII", "Règle le partage entre rouge et bleu", "auto (§ 5.4)"],
            ["Point d'ombre", "Point noir propre à NBN", "1"],
            ["Réduction hautes lumières", "Retient les tons vifs", "1,25"],
            ["Luminosité", "Luminosité d'ensemble", "0,92"],
        ],
        col_widths=[56, 84, 30],
    )
    pdf.h2("5.3 Couleur, fond et ciel")
    pdf.body(
        "NBN sépare bien les deux gaz, mais le rendu reste terne. Une dernière étape reprend "
        "chaque pixel selon sa luminance : g monte en douceur de 0 à 1 entre les luminances 0,12 "
        "(fond) et 0,5 (nébuleuse)."
    )
    pdf.bold_bullet(
        "Teinte du Hα :", "rotation de −15°, sur les tons rouges seulement."
    )
    pdf.bold_bullet(
        "Saturation :",
        "de 1 dans le fond à 5 dans la nébuleuse ; plafonnée (0,5) et bornée "
        "pixel par pixel pour ne rien écrêter.",
    )
    pdf.bold_bullet(
        "Assombrissement du fond :",
        "les tons faibles sont multipliés par 1 − 0,6·(1 − g). Les volutes s'effacent, la "
        "nébuleuse brillante ne change pas.",
    )
    pdf.bold_bullet(
        "Hα faible conservé :",
        "cet assombrissement éteindrait aussi le Hα étendu. Là où le rouge dépasse nettement le "
        "vert et le bleu avant NBN, il ne s'applique pas, et la saturation part de 3 au lieu "
        "de 1 (réglage de 0 à 1, 1 par défaut).",
    )
    pdf.bold_bullet("Ciel :", "piédestal bleu nuit, R 0,03, V 0,043, B 0,072.")
    pdf.ln(2)
    pdf.figures(
        [
            ("15_sh2142_lineaire", "Master RGB linéaire"),
            ("16_sh2142_entree_nbn", "Entrée de NBN : sans étoiles, étirement lié"),
            ("17_sh2142_nbn_seul", "Après point noir et NBN"),
            ("18_sh2142_sans_etoiles", "Après couleur, ciel et LHE"),
        ],
        width=43,
    )
    pdf.figures(
        [
            ("19_sh2142_classique", "HOO Composer, Classique, sans rien toucher"),
            ("20_sh2142_astrowizard", "Référence du calibrage, faite avec AstroWizard"),
        ],
        width=66,
    )
    pdf.figures(
        [
            ("22_ngc2264_sans_ha_faible", "NGC 2264, « Hα faible conservé » à 0"),
            ("23_ngc2264_ha_faible", "NGC 2264, à 1 (défaut) : le Hα étendu reparaît"),
        ],
        width=58,
    )
    pdf.body(
        "L'excès de rouge est mesuré avant NBN, et non après : dans les tons faibles, la teinte "
        "rendue par NBN bascule d'un pixel à l'autre, ce qui donnait des bords déchiquetés. Si "
        "le bord des nuages faibles paraît trop net, baisser le réglage vers 0,8."
    )

    pdf.h2("5.4 Le renfort automatique de l'OIII")
    pdf.body(
        "Un même renfort ne convient pas à toutes les cibles : celui de SH2-142 (1,45) donne trop "
        "de bleu sur NGC 6992 et pas assez sur NGC 281. Le script le cherche donc pour chaque "
        "image : sur une copie réduite à 480 px, il essaie plusieurs renforts par dichotomie, "
        "jusqu'à retrouver l'équilibre de SH2-142."
    )
    pdf.code(
        "équilibre = moyenne de (B − R) sur les pixels de luminance > 0,15      visé : 0,012\n"
        "renfort cherché entre 1 et 1,7"
    )
    pdf.table(
        ["Cible", "Renfort trouvé", "Effet par rapport à 1,45"],
        [
            ["NGC 281", "1,55", "cœur plus bleu"],
            ["SH2-142", "1,44", "presque aucun"],
            ["Sh2-132", "1,31", "un peu moins de bleu"],
            ["NGC 6992", "1,28", "plus de rouge dans les filaments"],
            ["NGC 2264", "1,13", "Hα plus présent, bleu resserré sur le cœur"],
        ],
        col_widths=[40, 40, 90],
    )
    pdf.figures(
        [
            ("24_ngc6992_renfort_fixe", "NGC 6992, renfort fixe de 1,45"),
            ("25_ngc6992_renfort_auto", "NGC 6992, renfort automatique"),
        ],
        width=58,
    )
    pdf.body(
        "La recherche prend environ une seconde et se fait avec les couleurs du préréglage : le "
        "renfort ne dépend que de la cible, et les autres curseurs gardent leur effet. La valeur "
        "trouvée s'affiche dans le curseur, grisé. Décocher « Renfort de l'OIII automatique » "
        "rend la main, à partir de cette valeur."
    )
    pdf.info_box(
        "Ce renfort est un point de départ équilibré, pas un verdict : l'écart avec un réglage "
        "fait à l'œil atteignait 0,15. Chaque cible garde aussi sa teinte propre. Pour un Hα plus "
        "orangé, comme AstroWizard le rend sur Sh2-132, mettre « Teinte du Hα » à −5 (mode expert)."
    )

    # ------------------------------------------------------------------ 6
    pdf.h1("6. Le retour des étoiles")
    pdf.body(
        "Les étoiles RGB de l'étage A sont d'abord désaturées autour de leur luminance moyenne "
        "(facteur 0,45), pour ne pas jurer avec la palette, puis ajoutées en mode « screen », "
        "qui éclaircit sans jamais écrêter :"
    )
    pdf.code(
        "étoiles' = max(0, moy + starsSat · (étoiles − moy))      moy = (R + G + B)/3, starsSat = 0,45\n"
        "HOO      = 1 − (1 − HOO_sans_étoiles) · (1 − starsF · étoiles')       starsF = 1"
    )
    pdf.body(
        "L'intensité starsF reste à 1 par défaut : une réduction à 0,6 avait été jugée trop pâle. "
        "Le résultat est une nouvelle vue <image>_HOO, en 32 bits ; l'image source n'est jamais "
        "modifiée. En option, la version sans étoiles est gardée (<image>_HOO_starless)."
    )
    pdf.figures(
        [
            ("12_hoo_orange_v3", "Résultat, préréglage Orange v3"),
            (
                "14_detail_ae_aurigae",
                (
                    "Détail autour d'AE Aurigae (Orange v3, 1200 px pleine "
                    "résolution réduits de moitié) : cœur OIII bleu-gris, "
                    "Hα orangé, étoiles naturelles"
                ),
            ),
        ],
        width=80,
    )

    # ------------------------------------------------------------------ 7
    pdf.h1("7. Choisir le préréglage : l'analyse")
    pdf.body(
        "Aucun préréglage ne convient à toutes les cibles : Orange v3 noie l'OIII de SH2-142, et "
        "le Classique rend IC 405 presque entièrement bleue. Le dialogue analyse donc l'image, dès "
        "l'ouverture et à chaque choix d'image, et affiche un conseil. Rien ne change "
        "sans un clic sur « Appliquer : … »."
    )
    pdf.figures(
        [
            ("21_sh2142_orange_v3", "SH2-142 en Orange v3 : le cœur OIII s'efface"),
            ("19_sh2142_classique", "SH2-142 en Classique, le préréglage conseillé"),
        ],
        width=62,
    )
    pdf.h2("7.1 La mesure")
    pdf.body(
        "Elle se fait sur le master linéaire, un pixel sur quatre, en moins d'une seconde d'ordinaire. La "
        "nébuleuse est l'ensemble des pixels où le Hα dépasse le fond de 5 s, moins les 0,5 % les "
        "plus brillants (étoiles). On y compare la somme de l'OIII, corrigé de la fuite, à celle "
        "du Hα :"
    )
    pdf.table(
        ["Rapport OIII/Hα", "Conseil"],
        [
            ["0,17 ou moins", "Orange v3"],
            ["entre 0,17 et 0,20", "le plus proche ; les deux peuvent convenir"],
            ["0,20 ou plus", "Classique"],
            ["moins de 0,3 % de nébuleuse", "aucun : à choisir à l'œil"],
        ],
        col_widths=[70, 100],
    )
    pdf.table(
        ["Image mesurée", "OIII/Hα", "Conseil"],
        [
            ["IC 405, master", "0,163", "Orange v3"],
            ["SH2-142, master", "0,264", "Classique"],
            ["SH2-142, empilement brut", "0,212", "Classique, fond élevé signalé"],
            ["NGC 281, master", "0,297", "Classique"],
            ["Sh2-132, master", "0,353", "Classique"],
            ["NGC 2264, master", "0,425", "Classique"],
            ["NGC 6992, master", "0,494", "Classique"],
        ],
        col_widths=[70, 30, 70],
    )
    pdf.warning_box(
        "Ces seuils sont provisoires : ils reposent sur très peu de cibles jugées à l'œil. Sur un "
        "recadrage serré, où la nébuleuse remplit le champ, l'analyse ne conseille rien."
    )
    pdf.h2("7.2 Le contrôle de l'entrée")
    pdf.body(
        "Si la médiane d'un canal dépasse 0,01, le dialogue signale un fond élevé : c'est le signe "
        "d'un empilement brut (0,029 au moins sur ceux mesurés, contre 0,002 au plus pour les "
        "masters nettoyés). Le script attend un master dont le gradient est retiré, passé par "
        "SPCC, BXT et NXT, comme ceux que produit HOO Prep (§ 10). L'avertissement ne bloque rien."
    )
    pdf.body(
        "Le bouton « Préparer avec HOO Prep… » apparaît alors, dans un cadre orange qui clignote dix "
        "secondes puis reste allumé. Il ouvre HOO Prep sur l'image choisie : « Exécuter », lire le "
        "bilan, puis « Fermer ». HOO Composer choisit et analyse le dernier master produit, sans "
        "changer les réglages ni lancer d'aperçu. Si rien n'a été produit, rien ne change."
    )
    pdf.figures(
        [("30_composer_bouton_prep", "Empilement brut de SH2-142 : avertissement et bouton encadré")],
        width=120,
    )
    pdf.body(
        "Une image déjà étirée déclenche aussi cet avertissement, mais HOO Prep ne lui convient pas : "
        "il attend une image linéaire."
    )

    # ------------------------------------------------------------------ 8
    pdf.h1("8. L'aperçu")
    pdf.body(
        "L'aperçu travaille sur une copie réduite d'un facteur entier, 1200 px au plus sur le "
        "grand côté. Un point a été déterminant : MAS adapte son étirement au bruit du fond. "
        "Étirer une copie déjà réduite, donc moins bruitée, donnait un rendu bien plus étiré que "
        "l'image complète. Le script étire donc toujours en pleine résolution, puis réduit les "
        "canaux ; les rayons (flous, LHE) sont mis à l'échelle de la réduction, avec un minimum "
        "de 16 px pour LHE."
    )
    pdf.bullet(
        "Le premier aperçu calcule l'étage A (plusieurs minutes) ; il reste en cache tant "
        "que ni l'image ni un réglage des canaux ne change."
    )
    pdf.bullet(
        "Les aperçus suivants ne refont que l'étage B et les étoiles : moins d'une "
        "seconde."
    )
    pdf.bullet(
        "Le premier passage au Classique ajoute quelques secondes, le temps de préparer "
        "l'entrée de NBN (§ 5.1) et de chercher le renfort de l'OIII (§ 5.4)."
    )
    pdf.bullet(
        "Le zoom (Ajusté, 1:4 à 4:1, molette, glisser) agit sur la copie réduite, sans "
        "aucun calcul."
    )
    pdf.bullet("« Appliquer » relance toute la chaîne en pleine résolution.")

    # ------------------------------------------------------------------ 9
    pdf.h1("9. Validation")
    pdf.h2("9.1 Orange v3 sur IC 405")
    pdf.body(
        "Le test tests/run_ic405.js applique le préréglage Orange v3, sans rien toucher, au "
        "master linéaire d'IC 405, et compare la version sans étoiles à la version faite à la "
        "main, sur les mêmes pixels :"
    )
    pdf.table(
        ["Mesure", "Script", "Version manuelle", "Tolérance"],
        VALIDATION,
        col_widths=[55, 35, 45, 35],
    )
    pdf.h2("9.2 Classique sur SH2-142")
    pdf.body(
        "Le test tests/run_sh2142.js applique le Classique, sans rien toucher, au master de "
        "SH2-142, et mesure de la même façon sa version sans étoiles et celle d'AstroWizard. "
        "Hα, OIII et répartition sont mesurés sur les pixels de luminance supérieure à 0,3 :"
    )
    pdf.table(
        ["Mesure", "Script", "AstroWizard", "Tolérance"],
        VALIDATION_NBN,
        col_widths=[65, 35, 35, 35],
    )

    # ------------------------------------------------------------------ 10
    pdf.h1("10. Préparer le master : HOO Prep")
    pdf.body(
        "HOO Composer attend un master linéaire propre. HOO Prep le produit à partir d'un "
        "empilement bibande déjà fait (WBPP, AstroWizard ou Seestar) : Script > Utilities > "
        "HOOPrep, vérifier le filtre et le capteur, puis « Exécuter ». La chaîne se déroule d'une "
        "traite sur une copie ; l'empilement n'est jamais modifié. Le résultat, <image>_master, "
        "est à choisir ensuite dans HOO Composer. Lancé par le bouton de HOO Composer (§ 7.2), le même "
        "dialogue s'ouvre, et ce choix se fait tout seul à sa fermeture."
    )
    pdf.h2("10.1 Les étapes")
    pdf.table(
        ["Étape", "Rôle", "Défaut"],
        [
            ["1. Recadrage *", "Retire les bords bruités ou vides", "automatique"],
            ["2. Astrométrie", "Position exacte, nécessaire à SPCC", "en-tête + Gaia"],
            ["3. Gradient *", "GradientCorrection", "réglages PixInsight"],
            ["4. Piédestal", "Ciel de chaque canal ramené à", "0,002"],
            ["5. SPCC", "Couleurs d'après les étoiles, bande étroite", "SV220, IMX585"],
            ["6. Netteté *", "BlurXTerminator : étoiles ; nébuleuse", "0,4 ; 0,5"],
            ["7. Bruit *", "NoiseXTerminator : intensité ; détail", "0,7 ; 0,15"],
            ["8. Ciel neutre", "Même niveau de ciel en R, V et B", "—"],
        ],
        col_widths=[42, 84, 44],
    )
    pdf.body("* Étape que l'on peut décocher.")
    pdf.figures(
        [
            ("26_prep_empilement", "Empilement AstroWizard de SH2-142 (365 poses)"),
            ("27_prep_gradient", "Après recadrage et gradient"),
            ("28_prep_spcc", "Après piédestal et SPCC"),
            ("29_prep_master", "Master final : netteté, bruit, ciel neutre"),
        ],
        width=43,
    )
    pdf.body(
        "Ces images sont linéaires ; l'étirement d'affichage, très poussé, exagère le fond. Le "
        "recadrage compare le bruit de chaque bande du bord à celui de la même zone plus en "
        "profondeur, et la retire au-delà de 1,3 fois. Le ciel est la médiane des 16 tuiles de "
        "240 px les plus sombres."
    )
    pdf.h2("10.2 Le bilan")
    pdf.body(
        "Il s'affiche à la fin et reste dans la console. Exemple, sur l'empilement ci-dessus "
        "(2160 px de large, 55 s) :"
    )
    pdf.table(
        ["Ligne du bilan", "SH2-142", "À vérifier"],
        [
            ["Recadrage (px)", "32 / 56 / 72 / 0", "bords très abîmés si élevé"],
            ["Échelle ; contrôle", "2,247\"/px ; 4092", "échelle attendue, points nombreux"],
            ["Gradient retiré", "16 %", "avertissement au-delà de 50 %"],
            ["Ciel final", "0,00072 (R, V, B)", "trois valeurs presque égales"],
            ["Pixels écrêtés à 0", "0 %", "proche de 0 %"],
        ],
        col_widths=[48, 50, 72],
    )
    pdf.warning_box(
        "Un gradient élevé signale des poses large bande mêlées aux poses bande étroite, un ciel "
        "très inégal, ou une nébuleuse prise pour un gradient. Comparer alors avec un essai sans "
        "cette étape."
    )
    pdf.h2("10.3 Besoins et limites")
    pdf.bullet("PixInsight 1.9.5 et la base Gaia DR3/SP (astrométrie et SPCC).")
    pdf.bullet("Sans BlurXTerminator ou NoiseXTerminator, l'étape correspondante est sautée.")
    pdf.bullet(
        "Position, focale et taille des pixels sont lues dans l'en-tête ; si l'une manque, le "
        "groupe « Coordonnées » s'ouvre pour la saisir."
    )
    pdf.bullet(
        "Ni tri des poses, ni empilement ; mosaïques non testées ; images bibande seulement."
    )
    pdf.bullet(
        "Validation : sur Sh2-132, le ciel est identique à celui du master préparé à la main, et "
        "les différences restent inférieures au bruit."
    )

    # ------------------------------------------------------------------ 11
    pdf.h1("11. Limites de HOO Composer")
    pdf.bullet(
        "Entrée RGB couleur seulement : un Hα et un OIII mono séparés ne sont pas pris "
        "en charge."
    )
    pdf.bullet(
        "Classique calibré sur deux cibles (SH2-142 et Sh2-132), essayé sur trois autres ; "
        "seuils de l'analyse provisoires."
    )
    pdf.bullet("Seuils automatiques faussés sur un champ sans ciel visible (voir § 3).")
    pdf.bullet(
        "StarXTerminator est indispensable ; sans NoiseXTerminator, le débruitage est "
        "sauté."
    )
    pdf.bullet(
        "SXT et NXT ne sont pas strictement reproductibles : deux calculs identiques "
        "diffèrent de moins de 0,01."
    )
    pdf.bullet("L'aperçu donne les couleurs et l'équilibre, pas le détail fin.")

    pdf.output(OUT)
    print("PDF écrit :", OUT, pdf.page_no(), "pages")


# Mesures de tests/run_ic405.js (2026-12-23, 185 s en pleine résolution).
VALIDATION = [
    ["Teinte du Hα brillant", "31,7°", "31,7°", "± 1,5°"],
    ["Luminance du ciel", "0,0898", "0,0898", "± 0,005"],
    ["Teinte du cœur OIII", "243,1°", "243,5°", "± 6°"],
    ["Luminance du Hα", "0,350", "0,346", "± 0,02"],
    ["Luminance du cœur", "0,648", "0,641", "± 0,02"],
    ["Pixels écrêtés hors étoiles", "0 %", "0 %", "< 0,01 %"],
]

# Mesures de tests/run_sh2142.js (2026-12-23, 29 s en pleine résolution).
VALIDATION_NBN = [
    ["Luminance du ciel", "0,062", "0,069", "± 0,010"],
    ["Hα : teinte", "14,3°", "11,6°", "± 4°"],
    ["Hα : saturation ; luminance", "0,35 ; 0,42", "0,35 ; 0,44", "± 0,07 ; ± 0,06"],
    ["OIII : teinte", "212,3°", "213,5°", "± 6°"],
    ["OIII : saturation ; luminance", "0,34 ; 0,53", "0,33 ; 0,52", "± 0,07 ; ± 0,06"],
    ["Pixels blancs / rouges / bleus", "34/33/32 %", "32/31/37 %", "± 8 points"],
    ["Pixels écrêtés hors étoiles", "0,091 %", "0 %", "< 0,1 %"],
]

if __name__ == "__main__":
    build()
