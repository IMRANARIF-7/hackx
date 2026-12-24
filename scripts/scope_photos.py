"""Run vision.scope.scope_job on every photo in demo/photos/ and print the drafts.

    python scripts/scope_photos.py [--note "text"]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from rich.console import Console  # noqa: E402
from rich.markup import escape  # noqa: E402
from rich.table import Table  # noqa: E402

from vision.scope import scope_job  # noqa: E402

PHOTOS = Path(__file__).resolve().parents[1] / "demo" / "photos"
SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
WANTED = ["a leaking kitchen tap (tap_leak.jpg)", "a damp or peeling wall (damp_wall.jpg)",
          "a messy, overgrown garden (messy_garden.jpg)"]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--note", default="", help="Customer note to send with every photo")
    args = parser.parse_args()
    console = Console(emoji=False)

    photos = sorted(p for p in PHOTOS.iterdir() if p.suffix.lower() in SUFFIXES) if PHOTOS.exists() else []
    if not photos:
        console.print(f"[yellow]No photos in {PHOTOS}.[/yellow] Add these three to try the vision step:")
        for w in WANTED:
            console.print(f"  - {w}")
        return 1

    table = Table(title="Photo drafts")
    for col in ("photo", "category", "title", "skill", "hours", "hardship", "fair_min", "flags", "source"):
        table.add_column(col)
    for photo in photos:
        draft = scope_job(photo.read_bytes(), args.note)
        table.add_row(photo.name, draft["category"], escape(draft["title"]), draft["skill"], f"{draft['hours']:g}",
                      ",".join(draft["hardship"]) or "-", f"Rs {draft['fair_min']}",
                      escape("; ".join(draft["safety_flags"])) or "-", draft["source"])
        console.print(f"[dim]{photo.name}[/dim]: {escape(draft['summary'])}")
    console.print(table)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
