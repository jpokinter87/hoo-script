"""Génère docs/Guide_installation.pdf : installation de HOO Prep et HOO Composer dans PixInsight.

Usage : uv run --with fpdf2 --with pillow python3 tests/tools/make_install_pdf.py
"""

import os

from make_pdf import ROOT, Doc

OUT = os.path.join(ROOT, "docs", "Guide_installation.pdf")
REPO = "https://github.com/jpokinter87/hoo-script"
ZIP = REPO + "/archive/refs/heads/main.zip"


class Guide(Doc):
    def _keep(self, needed):
        super()._keep(min(needed, 40))


def link(pdf, label, url):
    pdf.set_font("DejaVu", "", 9)
    pdf.set_text_color(30, 30, 30)
    pdf.write(5, label + " ")
    pdf.set_text_color(20, 80, 180)
    pdf.write(5, url, url)
    pdf.ln(7)


def steps(pdf, items):
    """Étapes numérotées, texte aligné après le numéro."""
    for i, text in enumerate(items, 1):
        pdf.set_text_color(30, 30, 30)
        pdf.set_x(pdf.l_margin + 5)
        pdf.set_font("DejaVu", "B", 9)
        pdf.cell(7, 5, f"{i}.")
        pdf.set_font("DejaVu", "", 9)
        pdf.multi_cell(0, 5, text, align="L", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)


def build():
    pdf = Guide(title="Guide d'installation", subtitle="HOO Prep et HOO Composer")
    pdf.set_top_margin(8)
    pdf.set_auto_page_break(auto=True, margin=14)
    pdf.add_page()
    pdf.set_font("DejaVu", "B", 20)
    pdf.set_text_color(30, 30, 30)
    pdf.cell(0, 11, "Guide d'installation", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("DejaVu", "", 12)
    pdf.set_text_color(90, 90, 90)
    pdf.cell(0, 8, "HOO Prep et HOO Composer, scripts pour PixInsight", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)
    pdf.body(
        "Ces deux scripts composent une image HOO à partir de poses prises avec un capteur couleur "
        "derrière un filtre bibande Hα/OIII. HOO Prep nettoie l'empilement ; HOO Composer en tire "
        "l'image finale."
    )

    pdf.h1("1. Vérifier les prérequis")
    pdf.table(
        ["Élément", "Nécessaire ?", "À quoi il sert"],
        [
            [
                "PixInsight 1.9.5 ou plus récent",
                "Obligatoire",
                "Les scripts refusent de démarrer sur une version antérieure",
            ],
            ["StarXTerminator", "Obligatoire", "HOO Composer : sépare les étoiles de la nébuleuse"],
            [
                "Base Gaia DR3/SP",
                "Obligatoire pour HOO Prep",
                "Position de l'image et étalonnage des couleurs",
            ],
            ["NoiseXTerminator", "Recommandé", "Réduction du bruit ; sans lui, l'étape est sautée"],
            ["BlurXTerminator", "Recommandé", "HOO Prep : netteté ; sans lui, l'étape est sautée"],
        ],
        [58, 42, 90],
    )
    pdf.h2("Installer les modules XTerminator")
    pdf.body("Modules payants de RC Astro. S'ils sont déjà dans votre PixInsight, passez à la suite.")
    steps(
        pdf,
        [
            (
                "Ouvrir Resources > Updates > Manage Repositories, cliquer sur Add et saisir "
                "https://www.rc-astro.com/PixInsight"
            ),
            (
                "Lancer Resources > Updates > Check for Updates, accepter les mises à jour, puis quitter "
                "et relancer PixInsight."
            ),
            "Activer chaque module avec sa licence, selon les instructions de rc-astro.com.",
        ],
    )
    pdf.h2("Installer la base Gaia DR3/SP")
    steps(
        pdf,
        [
            (
                "Se connecter à son compte sur pixinsight.com et télécharger les 20 fichiers "
                "gdr3sp-1.0.0-01.xpsd à gdr3sp-1.0.0-20.xpsd (environ 67 Go en tout)."
            ),
            "Les ranger dans un dossier durable, hors du dossier d'installation de PixInsight.",
            (
                "Ouvrir le process Gaia, puis ses préférences (icône en forme de clé). Choisir "
                "Gaia DR3/SP, sélectionner les 20 fichiers et valider."
            ),
        ],
    )
    pdf.warning_box(
        "Ne pas confondre avec la base « Gaia DR3 » (fichiers gdr3-…) : HOO Prep utilise la variante DR3/SP."
    )

    pdf.h1("2. Télécharger les scripts")
    link(pdf, "Archive ZIP :", ZIP)
    link(pdf, "Page du projet :", REPO)
    steps(
        pdf,
        [
            "Télécharger l'archive ZIP. Depuis la page du projet : bouton Code, puis Download ZIP.",
            (
                "La décompresser dans un dossier durable, par exemple Documents/PixInsight. On obtient le "
                "dossier hoo-script-main."
            ),
            "Vérifier que hoo-script-main/src contient bien ces cinq fichiers :",
        ],
    )
    pdf.code("HOOComposer.js   HOOCore.js   HOOPrep.js   HOOPrepCore.js   HOOPrepDialog.js")
    pdf.warning_box(
        "Garder les cinq fichiers ensemble : ils s'appellent les uns les autres. Ne pas déplacer le "
        "dossier après l'installation, PixInsight perdrait les scripts."
    )

    pdf.h1("3. Ajouter les scripts à PixInsight")
    steps(
        pdf,
        [
            "Ouvrir le menu Script > Feature Scripts…",
            "Cliquer sur Add et choisir le dossier hoo-script-main/src.",
            "HOOComposer et HOOPrep s'ajoutent à la liste. Cliquer sur Done.",
        ],
    )
    pdf.body(
        "Les scripts ne sont pas signés. Si PixInsight avertit qu'il va exécuter un script non signé "
        "(« unsigned script »), vérifier qu'il s'agit bien de l'un des deux, puis accepter."
    )

    pdf.h1("4. Vérifier l'installation")
    steps(
        pdf,
        [
            "Ouvrir une image couleur linéaire : un empilement (WBPP, AstroWizard, Seestar) ou un master.",
            "Lancer Script > Utilities > HOOComposer. Le dialogue s'ouvre et analyse l'image.",
            "Lire les deux lignes du bas : StarXTerminator et NoiseXTerminator doivent être « présent ».",
        ],
    )
    pdf.figures(
        [("30_composer_bouton_prep", "Haut du dialogue de HOO Composer, ici sur un empilement brut.")],
        width=100,
    )
    pdf.body(
        "Sur un empilement brut, le bouton « Préparer avec HOO Prep… » apparaît dans un cadre orange : "
        "il ouvre HOO Prep sans quitter HOO Composer. Un premier passage complet de HOO Prep confirme "
        "aussi que la base Gaia est bien déclarée."
    )

    pdf.h1("5. En cas de problème")
    pdf.table(
        ["Ce que vous voyez", "Que faire"],
        [
            [
                "Les scripts ne sont pas dans Script > Utilities",
                "Refaire l'étape 3 en choisissant le dossier src lui-même",
            ],
            [
                "PixInsight signale une version insuffisante",
                "Mettre PixInsight à jour en 1.9.5 ou plus récent",
            ],
            [
                "Un fichier HOO….js est introuvable",
                "Il manque un des cinq fichiers : décompresser à nouveau l'archive",
            ],
            ["« StarXTerminator absent »", "Installer le module (section 1), puis relancer PixInsight"],
            [
                "« La résolution astrométrique a échoué »",
                "Vérifier la base Gaia DR3/SP, puis les coordonnées et l'échelle dans HOO Prep",
            ],
            [
                "« L'étalonnage des couleurs (SPCC) a échoué »",
                "Vérifier que les 20 fichiers Gaia DR3/SP sont déclarés et accessibles",
            ],
        ],
        [80, 110],
    )

    pdf.h1("6. Mettre à jour ou désinstaller")
    pdf.bold_bullet(
        "Mettre à jour :",
        "télécharger la nouvelle archive et remplacer l'ancien dossier, au même endroit et sous le même "
        "nom. Relancer ensuite le script depuis le menu : sa version est dans la barre de titre.",
    )
    pdf.bold_bullet(
        "Désinstaller :",
        "dans Script > Feature Scripts…, sélectionner les deux scripts, cliquer sur Remove, puis Done. "
        "Le dossier peut ensuite être supprimé.",
    )
    pdf.ln(2)
    pdf.body(
        "Pour l'utilisation et les réglages, voir README.md et docs/HOO_Composer.pdf, fournis dans l'archive."
    )

    pdf.output(OUT)
    print("PDF écrit :", OUT, pdf.page_no(), "pages")


if __name__ == "__main__":
    build()
