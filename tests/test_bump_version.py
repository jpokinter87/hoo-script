"""Tests du versionnement automatique (scripts/bump_version.py et .githooks/post-commit).

Usage : uv run --with pytest python3 -m pytest tests/test_bump_version.py
"""

import os
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from bump_version import (
    apply_bump,
    changed_scripts,
    detect_bump_level,
    next_version,
    read_version,
)

COMPOSER = 'var HOO = {};\n\nHOO.VERSION = "0.1.0";\n\nHOO.SETTINGS_VERSION = 2;\n'
PREP = 'var PREP = {};\n\nPREP.VERSION = "0.3.0";\n'
CHANGELOG = "# Versions\n\n| Script | Version | Date | Changements |\n| :--- | :--- | :--- | :--- |\n"


@pytest.fixture
def project(tmp_path):
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "HOOCore.js").write_text(COMPOSER, encoding="utf-8")
    (tmp_path / "src" / "HOOPrepCore.js").write_text(PREP, encoding="utf-8")
    (tmp_path / "CHANGELOG.md").write_text(CHANGELOG, encoding="utf-8")
    return tmp_path


def versions(root):
    return read_version(root, "composer"), read_version(root, "prep")


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("feat: aperçu", ("minor", "aperçu")),
        ("feat(prep): recadrage", ("minor", "[prep] recadrage")),
        ("fix: ciel", ("patch", "ciel")),
        ("refactor: dialogue", ("patch", "dialogue")),
        ("feat!: nouveau format", ("major", "nouveau format")),
        ("fix: x\n\nBREAKING CHANGE: réglages perdus", ("major", "x")),
        ("docs: README", ("none", "README")),
        ("chore(release): v0.2.0", ("none", "[release] v0.2.0")),
        ("message libre", ("none", "message libre")),
    ],
)
def test_detect_bump_level(message, expected):
    assert detect_bump_level(message) == expected


def test_next_version():
    assert next_version("0.1.4", "patch") == "0.1.5"
    assert next_version("0.1.4", "minor") == "0.2.0"
    assert next_version("0.2.3", "major") == "1.0.0"


@pytest.mark.parametrize(
    ("files", "expected"),
    [
        (["src/HOOComposer.js", "README.md"], ["composer"]),
        (["src/HOOCore.js"], ["composer"]),
        (["src/HOOPrep.js"], ["prep"]),
        (["src/HOOPrepCore.js", "src/HOOPrepDialog.js"], ["prep"]),
        (["src/HOOCore.js", "src/HOOPrepDialog.js"], ["composer", "prep"]),
        (["scripts/bump_version.py", "tests/test_prep.js"], []),
    ],
)
def test_changed_scripts(files, expected):
    assert changed_scripts(files) == expected


def test_apply_bump(project):
    assert apply_bump(project, "composer", "minor", "zoom | aperçu", date(2026, 12, 23)) == "0.2.0"
    assert apply_bump(project, "prep", "patch", "ciel", date(2026, 12, 24)) == "0.3.1"
    assert versions(project) == ("0.2.0", "0.3.1")
    core = (project / "src" / "HOOCore.js").read_text(encoding="utf-8")
    assert core == COMPOSER.replace('"0.1.0"', '"0.2.0"')
    rows = (project / "CHANGELOG.md").read_text(encoding="utf-8").splitlines()
    assert rows[4:] == [
        "| HOO Prep | **0.3.1** | 2026-12-24 | ciel |",
        r"| HOO Composer | **0.2.0** | 2026-12-23 | zoom \| aperçu |",
    ]


@pytest.mark.parametrize(("script", "name"), [("composer", "HOO Composer"), ("prep", "HOO Prep")])
def test_version_of_repository_matches_changelog(script, name):
    rows = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8").splitlines()
    first = next(r for r in rows if r.startswith(f"| {name} |"))
    assert first.startswith(f"| {name} | **{read_version(ROOT, script)}** |")


def git(project, *args):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env |= {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull}
    r = subprocess.run(["git", *args], cwd=project, env=env, capture_output=True, text=True, check=True)
    return r.stdout.strip()


def test_hook_bumps_only_functional_commits(project):
    for folder in ("scripts", ".githooks"):
        shutil.copytree(ROOT / folder, project / folder, ignore=shutil.ignore_patterns("__pycache__"))
    git(project, "init", "-q", "-b", "main")
    git(project, "config", "user.name", "test")
    git(project, "config", "user.email", "test@example.invalid")
    git(project, "add", ".")
    git(project, "commit", "-q", "-m", "chore: départ")
    git(project, "config", "core.hooksPath", ".githooks")

    def commit(message, *files):
        for name in files:
            with (project / name).open("a") as f:
                f.write("// x\n")
        git(project, "add", ".")
        git(project, "commit", "-q", "-m", message)
        return *versions(project), git(project, "log", "-1", "--format=%s")

    composer, prep = "src/HOOComposer.js", "src/HOOPrepDialog.js"
    assert commit("docs: rien", composer) == ("0.1.0", "0.3.0", "docs: rien")
    assert commit("fix: outil", "outil.py") == ("0.1.0", "0.3.0", "fix: outil")
    assert commit("feat: zoom", composer) == ("0.2.0", "0.3.0", "chore(release): HOO Composer 0.2.0")
    assert commit("fix: bord", prep) == ("0.2.0", "0.3.1", "chore(release): HOO Prep 0.3.1")
    both = "chore(release): HOO Composer 0.3.0, HOO Prep 0.4.0"
    assert commit("feat: lien", composer, prep) == ("0.3.0", "0.4.0", both)
    assert git(project, "status", "--porcelain") == ""
    git(project, "switch", "-q", "-c", "essai")
    assert commit("feat: essai", composer) == ("0.3.0", "0.4.0", "feat: essai")


def test_prep_dialog_avoids_imagesolver_macros():
    """ImageSolver.js, inclus par ce fichier, y remplace partout les mots VERSION et TITLE."""
    lines = (ROOT / "src" / "HOOPrepDialog.js").read_text(encoding="utf-8").splitlines()
    code = [line for line in lines if not line.lstrip().startswith("//")]
    assert [line for line in code if re.search(r"\b(VERSION|TITLE)\b", line)] == []
