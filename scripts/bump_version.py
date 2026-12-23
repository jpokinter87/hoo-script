"""Incrémente la version de HOO Composer ou de HOO Prep, et CHANGELOG.md, d'après un commit.

Le début du message donne le niveau :
- `feat!:`, `fix!:` ou `BREAKING CHANGE:` : majeure (X+1.0.0)
- `feat:`                                 : mineure (x.Y+1.0)
- `fix:`, `perf:`, `refactor:`            : correctif (x.y.Z+1)
- autres (`docs:`, `test:`, `chore:`…)    : version inchangée

Les fichiers modifiés donnent le script : src/HOOPrep*.js pour HOO Prep, les autres src/*.js pour HOO Composer.

Lancé par .githooks/post-commit. À la main :
    python3 scripts/bump_version.py --script composer --level major --summary "première version stable"
"""

import argparse
import re
import subprocess
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHANGELOG = "CHANGELOG.md"
# Pour chaque script : son nom et le fichier qui porte sa version.
SCRIPTS = {"composer": ("HOO Composer", "src/HOOCore.js"), "prep": ("HOO Prep", "src/HOOPrepCore.js")}
VERSION_RE = re.compile(r'^((?:HOO|PREP)\.VERSION = ")(\d+\.\d+\.\d+)(";)', re.MULTILINE)
COMMIT_RE = re.compile(r"^(?P<type>[a-z]+)(?:\((?P<scope>[^)]+)\))?(?P<breaking>!)?:\s*(?P<desc>.+)$")
LEVELS = {"feat": "minor", "fix": "patch", "perf": "patch", "refactor": "patch"}


def detect_bump_level(message: str) -> tuple[str, str]:
    """Rend le niveau (major, minor, patch ou none) et le résumé pour CHANGELOG.md."""
    subject, *rest = message.strip().splitlines() or [""]
    m = COMMIT_RE.match(subject)
    if not m:
        return "none", subject
    summary = f"[{m['scope']}] {m['desc']}" if m["scope"] else m["desc"]
    if m["breaking"] or any(line.startswith("BREAKING CHANGE:") for line in rest):
        return "major", summary
    return LEVELS.get(m["type"], "none"), summary


def changed_scripts(files: list[str]) -> list[str]:
    sources = [f for f in files if f.startswith("src/")]
    found = {"prep" if f.startswith("src/HOOPrep") else "composer" for f in sources}
    return sorted(found)


def next_version(current: str, level: str) -> str:
    major, minor, patch = map(int, current.split("."))
    if level == "major":
        return f"{major + 1}.0.0"
    if level == "minor":
        return f"{major}.{minor + 1}.0"
    return f"{major}.{minor}.{patch + 1}"


def read_version(root: Path, script: str) -> str:
    path = SCRIPTS[script][1]
    m = VERSION_RE.search((root / path).read_text(encoding="utf-8"))
    if not m:
        raise ValueError(f"Version introuvable dans {path}")
    return m[2]


def apply_bump(root: Path, script: str, level: str, summary: str, day: date) -> str:
    new = next_version(read_version(root, script), level)
    name, path = SCRIPTS[script]
    source, changelog = root / path, root / CHANGELOG
    text = source.read_text(encoding="utf-8")
    source.write_text(VERSION_RE.sub(rf"\g<1>{new}\g<3>", text, count=1), encoding="utf-8")
    lines = changelog.read_text(encoding="utf-8").splitlines()
    row = next(i for i, line in enumerate(lines) if line.startswith("| :---")) + 1
    lines.insert(row, f"| {name} | **{new}** | {day.isoformat()} | {summary.replace('|', chr(92) + '|')} |")
    changelog.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return new


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout


def main() -> None:
    parser = argparse.ArgumentParser(description="Incrémente la version de HOO Composer ou de HOO Prep.")
    parser.add_argument("--from-head", action="store_true", help="d'après le dernier commit")
    parser.add_argument("--script", choices=list(SCRIPTS))
    parser.add_argument("--level", choices=["major", "minor", "patch"])
    parser.add_argument("--summary", default="Mise à jour")
    args = parser.parse_args()
    if args.from_head:
        level, summary = detect_bump_level(git("log", "-1", "--format=%B"))
        scripts = changed_scripts(git("show", "--name-only", "--format=", "HEAD").splitlines())
    elif args.script and args.level:
        level, summary, scripts = args.level, args.summary, [args.script]
    else:
        parser.error("indiquer --from-head, ou --script et --level")
    if level != "none":
        print(
            ", ".join(f"{SCRIPTS[s][0]} {apply_bump(ROOT, s, level, summary, date.today())}" for s in scripts)
        )


if __name__ == "__main__":
    main()
