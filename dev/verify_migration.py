from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import tempfile

from build_quiz import DESTINATION, DEV


CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
FIXTURE = DEV / "fixtures" / "progress.json"
APP_END = "  render();\n})();"


def chrome(file: Path, profile: Path) -> str:
    args = [
        str(CHROME), "--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run",
        "--disable-background-networking", "--disable-component-update", "--no-default-browser-check",
        "--window-size=1440,880", "--virtual-time-budget=1200", "--dump-dom",
        "--user-data-dir=" + str(profile), file.as_uri(),
    ]
    result = subprocess.run(
        args, capture_output=True, text=True, encoding="utf-8", errors="replace",
        timeout=24, creationflags=subprocess.CREATE_NO_WINDOW,
    )
    assert result.returncode == 0, result.stderr[-1000:]
    return result.stdout


def snapshot_matches(markup: str, seen: int, wrong: int) -> None:
    assert re.search(r'data-screen="home"', markup)
    assert re.search(fr'<div class="bank-progress-number"><strong>{seen}</strong>', markup)
    assert re.search(fr'<span class="review-card-count">{wrong}<small>题</small></span>', markup)


def run_fixture(folder: Path, profile: Path, document: str, script: str, test: str) -> None:
    fixture = folder / f"{test}.html"
    assert document.count(APP_END) == 1
    fixture.write_text(document.replace(APP_END, "  render();\n" + script + "\n})();"), encoding="utf-8")
    markup = chrome(fixture, profile)
    tag = re.search(r"<html\b[^>]*>", markup)
    assert tag and f'data-migration-test="{test}"' in tag[0], tag[0] if tag else markup[:240]


def main() -> None:
    backup = FIXTURE.read_text(encoding="utf-8")
    original = json.loads(backup)["state"]
    expected = len(original["seen"]), len(original["reviewSets"][0])
    assert expected == (6, 2)
    document = DESTINATION.read_text(encoding="utf-8")
    raw = json.dumps(original, ensure_ascii=True, separators=(",", ":"))
    expected_script = f"  const expectedSeen = {expected[0]}, expectedWrong = {expected[1]};\n"
    with tempfile.TemporaryDirectory(prefix="university-military-verify-") as folder_name:
        folder = Path(folder_name).resolve()
        assert folder.parent == Path(tempfile.gettempdir()).resolve()
        profile = folder / "isolated-chrome"
        old = folder / "legacy-entry.html"
        old.write_text(
            '<!doctype html><meta charset="utf-8"><script>'
            f'localStorage.setItem("university-military-quiz:v1", {json.dumps(raw)});'
            'localStorage.setItem("other-progress-test", "kept");</script>',
            encoding="utf-8",
        )
        chrome(old, profile)
        snapshot_matches(chrome(DESTINATION, profile), *expected)
        print("PASS — the HTML restored the previous Chrome record")

        reset_test = r"""
  try {
    function check(value, name) { if (!value) throw new Error(name); }
    const legacyKey = "university-military-quiz:v1";
    const old = localStorage.getItem(legacyKey);
    check(state.seen.length === expectedSeen && state.reviewSets[0].length === expectedWrong, "legacy counts differ");
    const expected = state.runs[state.last].position;
    begin(quiz.open(state.last));
    check(quiz.current(view.run) && view.run.position === expected, "resume location differs");
    check(stored.key !== legacyKey && !!stored.savedAt, "first save did not migrate");
    check(localStorage.getItem(legacyKey) === old, "legacy record overwritten during save");
    go("home");
    openProgressDialog();
    const empty = QuizCore.create(bank.questions).state;
    prepareProgressChange("import", state);
    prepareProgressChange("reset", empty);
    check(state.seen.length === expectedSeen, "confirmation reset the live state");
    const summary = document.getElementById("progress-confirm-summary");
    check(summary.hidden && !summary.textContent, "reset confirmation displayed a progress summary");
    cancelProgressChange();
    check(state.seen.length === expectedSeen, "cancelled reset changed progress");
    prepareProgressChange("reset", empty);
    confirmProgressChange();
    check(state.seen.length === 0 && state.reviewSets.every(list => list.length === 0), "reset is incomplete");
    check(localStorage.getItem("other-progress-test") === "kept", "reset affected unrelated storage");
    localStorage.setItem(legacyKey, old);
    check(storage.read().state.seen.length === 0, "stale legacy page revived the reset record");
    document.documentElement.dataset.migrationTest = "reset";
  } catch (error) {
    document.documentElement.dataset.error = error.message;
  }
"""
        run_fixture(folder, profile, document, expected_script + reset_test, "reset")
        snapshot_matches(chrome(DESTINATION, profile), 0, 0)
        print("PASS — cancel preserved records, and confirmed reset remained empty when opened again")

        import_test = r"""
  (async () => {
    try {
      openProgressDialog();
      const file = new File([BACKUP_TEXT], "quiz-progress.json", { type: "application/json" });
      await prepareBackupImport(file);
      if (!pendingChange || state.seen.length !== 0) throw new Error("import was not staged");
      const summary = document.getElementById("progress-confirm-summary");
      if (summary.hidden || !summary.textContent.includes(`V1 ${expectedWrong} 题`)) {
        throw new Error("import confirmation omitted the backup counts");
      }
      confirmProgressChange();
      if (state.seen.length !== expectedSeen || state.reviewSets[0].length !== expectedWrong) throw new Error("backup counts differ");
      document.documentElement.dataset.migrationTest = "import";
    } catch (error) {
      document.documentElement.dataset.error = error.message;
    }
  })();
"""
        import_test = import_test.replace("BACKUP_TEXT", json.dumps(backup))
        run_fixture(folder, profile, document, expected_script + import_test, "import")
        snapshot_matches(chrome(DESTINATION, profile), *expected)
        print("PASS — the synthetic backup restored answers and V1 items after reopening")


if __name__ == "__main__":
    main()
