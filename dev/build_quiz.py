from __future__ import annotations

import base64
import json
from pathlib import Path
import tempfile


DEV = Path(__file__).resolve().parent
PROJECT = DEV.parent
DESTINATION = PROJECT / "university_military.html"
ASSETS = {
    "STYLE": "quiz.css",
    "CORE": "quiz-core.js",
    "PROGRESS": "progress-store.js",
    "APP": "quiz-app.js",
    "QUESTIONS": "bank.json",
}


def assemble() -> str:
    template = (DEV / "index.template.html").read_text(encoding="utf-8")
    logo = base64.b64encode((DEV / "brand-star.png").read_bytes()).decode("ascii")
    assert template.count("@@LOGO@@") == 1
    template = template.replace("@@LOGO@@", "data:image/png;base64," + logo)
    bank = json.loads((DEV / "bank.json").read_text(encoding="utf-8"))
    questions = bank["questions"]
    assert [item["id"] for item in questions] == list(range(1, 1001))
    assert sum(len(item["options"]) for item in questions) == 3582
    for question in questions:
        options = {option["key"] for option in question["options"]}
        assert question["correct"] and set(question["correct"]) <= options, question["id"]
    assert sum(item["review"] for item in questions) == 36
    for name, filename in ASSETS.items():
        placeholder = f"@@{name}@@"
        assert template.count(placeholder) == 1, placeholder
        asset = (DEV / filename).read_text(encoding="utf-8")
        if name == "QUESTIONS":
            assert "<" not in asset, "Unsafe unescaped markup in the embedded question data"
        template = template.replace(placeholder, asset)
    return template


def publish(document: str) -> None:
    with tempfile.NamedTemporaryFile(
        mode="w", dir=PROJECT, prefix=".quiz-", suffix=".tmp",
        encoding="utf-8", newline="\n", delete=False,
    ) as file:
        temp = Path(file.name)
        file.write(document)
    temp.replace(DESTINATION)


if __name__ == "__main__":
    publish(assemble())
    print(DESTINATION)
