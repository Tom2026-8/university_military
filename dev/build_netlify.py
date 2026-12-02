"""Build the ZIP served by the project's Netlify site."""

from __future__ import annotations

import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from build_quiz import assemble


HEADERS = """\
/
  Content-Type: text/html; charset=UTF-8
  Cache-Control: no-cache

/index.html
  Content-Type: text/html; charset=UTF-8
  Cache-Control: no-cache
"""


def build_archive(destination: Path) -> None:
    with ZipFile(destination, "w", compression=ZIP_DEFLATED, compresslevel=8) as archive:
        archive.writestr("index.html", assemble().encode("utf-8"))
        archive.writestr("_headers", HEADERS.encode("ascii"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Package the quiz and its HTML response headers for Netlify.")
    parser.add_argument("archive", type=Path, help="Destination ZIP file")
    destination = parser.parse_args().archive
    build_archive(destination)
    print(destination.resolve())

