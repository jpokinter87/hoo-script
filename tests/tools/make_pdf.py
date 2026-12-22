"""Génère docs/HOO_Composer.pdf : concept et opérations du HOO Composer, illustrés sur IC 405.

Figures : docs/images/*.jpg, produites dans PixInsight par tests/tools/figures_ic405.js.
Usage : python3 tests/tools/make_pdf.py
"""

import os
import sys

sys.path.insert(0, os.path.expanduser("~/.claude/skills/pdf-report/scripts"))
from pdf_report import Report
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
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
        iw, ih = Image.open(os.path.join(IMG, items[0][0] + ".jpg")).size
        h = width * ih / iw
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
        subtitle="Concept et opérations",
        header_text="HOO Composer — concept et opérations",
    )
    pdf.title_page(
        summary=(
            "HOO Composer est un script PixInsight qui transforme un master RGB linéaire, "
            "pris avec un capteur couleur derrière un filtre bibande Hα/OIII, en une image HOO : "
            "Hα rouge-orangé, OIII bleu-gris, ciel neutre, étoiles RGB naturelles. Ce document "
            "explique d'où viennent les deux canaux, pourquoi la chaîne est coupée en deux étages, "
            "puis détaille chaque opération, formules et réglages compris, illustrée par les "
            "images intermédiaires réelles du script sur IC 405 (nébuleuse de l'Étoile flamboyante)."
        ),
        extra_lines=[
            "Script PixInsight (PJSR), version 0.1.0",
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
        "brutalement (préréglage « Classique »), cela donne une nébuleuse rouge et des zones OIII "
        "cyan. Le préréglage « Orange v3 », mis au point à la main sur IC 405 dans l'esprit des "
        "rendus d'AstroWizard, va plus loin :"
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
        "linéaire d'IC 405 (4318 × 7678 px), réduites 8 fois. Les images linéaires y sont "
        "étirées pour l'affichage seulement."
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
    pdf.h1("4. Étage B : la composition")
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
        ["Coefficient", "Rôle", "Orange v3", "Classique"],
        [
            ["γHα, γO", "Courbes du Hα et de l'OIII", "0,3 ; 0,5", "0,3 ; 0,5"],
            ["aR", "Baisse du rouge sous l'OIII (cœur plus bleu)", "0,15", "0"],
            ["gH", "Part du Hα dans le vert (teinte orangée)", "0,56", "0"],
            ["gA", "Baisse de ce vert sous l'OIII", "0,1", "0"],
            ["gO", "Part de l'OIII dans le vert", "0,26", "1"],
            ["bH", "Part du Hα dans le bleu", "0,07", "0"],
            ["bO", "Part de l'OIII dans le bleu", "1", "1"],
            ["aB", "Baisse du bleu de l'OIII là où le Hα est fort", "0,4", "0"],
            ["b", "Piédestal du ciel", "0,095", "0"],
            [
                "skyR, skyG, skyB",
                "Teinte du ciel (facteurs du piédestal)",
                "1 ; 0,97 ; 0,9",
                "1 ; 1 ; 1",
            ],
        ],
        col_widths=[32, 82, 30, 26],
    )
    pdf.body(
        "Avec gO = 0,26 et bO = 1, l'OIII est un bleu peu saturé, tiré vers le gris par le Hα "
        "qui le recouvre : c'est le cœur bleu-gris autour d'AE Aurigae. « Classique » revient à "
        "R = h et G = B = O_g."
    )

    pdf.h2("4.4 Contraste local")
    pdf.body(
        "Deux passes de LocalHistogramEqualization, chacune désactivable, relèvent les "
        "structures : la première à grande échelle (rayon 128 px, pente 1,5, quantité 0,35), "
        "la seconde à échelle moyenne (rayon 40 px, pente 1,4, quantité 0,25)."
    )

    # ------------------------------------------------------------------ 5
    pdf.h1("5. Le retour des étoiles")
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
            ("13_hoo_classique", "Même chaîne, préréglage Classique"),
        ],
        width=75,
    )
    pdf.figures(
        [
            (
                "14_detail_ae_aurigae",
                (
                    "Détail autour d'AE Aurigae (Orange v3, 1200 px pleine "
                    "résolution réduits de moitié) : cœur OIII bleu-gris, "
                    "Hα orangé, étoiles naturelles"
                ),
            )
        ],
        width=105,
    )

    # ------------------------------------------------------------------ 6
    pdf.h1("6. L'aperçu")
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
        "Le zoom (Ajusté, 1:4 à 4:1, molette, glisser) agit sur la copie réduite, sans "
        "aucun calcul."
    )
    pdf.bullet("« Appliquer » relance toute la chaîne en pleine résolution.")

    # ------------------------------------------------------------------ 7
    pdf.h1("7. Validation sur IC 405")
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

    # ------------------------------------------------------------------ 8
    pdf.h1("8. Limites")
    pdf.bullet(
        "Entrée RGB couleur seulement : un Hα et un OIII mono séparés ne sont pas pris "
        "en charge."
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


# Mesures de tests/run_ic405.js (2026-12-22, 184 s en pleine résolution).
VALIDATION = [
    ["Teinte du Hα brillant", "31,7°", "31,7°", "± 1,5°"],
    ["Luminance du ciel", "0,0898", "0,0898", "± 0,005"],
    ["Teinte du cœur OIII", "243,1°", "243,5°", "± 6°"],
    ["Luminance du Hα", "0,350", "0,346", "± 0,02"],
    ["Luminance du cœur", "0,648", "0,641", "± 0,02"],
    ["Pixels écrêtés hors étoiles", "0 %", "0 %", "< 0,01 %"],
]

if __name__ == "__main__":
    build()
