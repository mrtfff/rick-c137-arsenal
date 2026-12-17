#!/usr/bin/env python3
"""Build the static GitHub Pages dataset and optimized images.

Reads the canonical archive in ``data/`` and converts the original PNG captures
under ``assets/`` into lightweight WebP files for ``docs/img/``. It also writes
``docs/data/gadgets.js`` so the static site can run without a build step or a
server (even from file://).

Usage:
    python scripts/build_web_assets.py
    python scripts/build_web_assets.py --source /path/to/assets --skip-images
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover - Pillow is only needed for images
    Image = None

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = REPO_ROOT / "data"
DEFAULT_DOCS_DIR = REPO_ROOT / "docs"

# (kind, max width in px, WebP quality)
IMAGE_SPECS = (
    ("full", 1200, 76),
    ("focus", 760, 80),
)


def parse_timestamp_to_seconds(ts_str: str | None) -> int:
    if not ts_str or not isinstance(ts_str, str):
        return 0
    parts = ts_str.strip().split(":")
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
        if len(parts) == 2:
            return int(parts[0]) * 60 + int(parts[1])
        if len(parts) == 1:
            return int(parts[0])
    except ValueError:
        return 0
    return 0


def gadget_sort_key(gadget: dict) -> tuple:
    return (
        gadget.get("season", 0) or 0,
        gadget.get("episode", 0) or 0,
        parse_timestamp_to_seconds(gadget.get("timestamp")),
        gadget.get("id", ""),
    )


def web_image_rel(gadget: dict, kind: str) -> str | None:
    """Return the docs-relative WebP path for an existing capture."""
    rel = (gadget.get("images") or {}).get(kind)
    if not rel:
        return None
    parts = rel.replace("\\", "/").split("/")
    if len(parts) < 4 or parts[0] != "assets":
        return None
    # '#' must not appear in a URL; tag#003 -> tag003
    stem = os.path.splitext(parts[-1])[0].replace("#", "")
    return "/".join(["img", *parts[1:-1], f"{stem}.webp"])


def build_images(gadgets: list[dict], source_dir: Path, out_dir: Path) -> tuple[int, int]:
    if Image is None:
        raise SystemExit("Pillow is required to convert images. Install with: pip install Pillow")
    written = 0
    missing: list[str] = []
    for gadget in gadgets:
        for kind, max_width, quality in IMAGE_SPECS:
            rel = (gadget.get("images") or {}).get(kind)
            if not rel:
                continue
            src = source_dir / rel
            web_rel = web_image_rel(gadget, kind)
            if not web_rel:
                continue
            dst = out_dir / web_rel
            if not src.is_file():
                missing.append(rel)
                if dst.exists():
                    dst.unlink()
                continue
            dst.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(src) as img:
                if img.mode not in ("RGB", "RGBA"):
                    img = img.convert("RGB")
                width, height = img.size
                if width > max_width:
                    img = img.resize(
                        (max_width, round(height * max_width / width)), Image.LANCZOS
                    )
                img.save(dst, "WEBP", quality=quality, method=6)
            written += 1
    for rel in sorted(set(missing)):
        print(f"  missing source capture: {rel}", file=sys.stderr)
    return written, len(missing)


def build_dataset(data_dir: Path, docs_dir: Path, source_dir: Path) -> dict:
    with open(data_dir / "gadgets.json", "r", encoding="utf-8") as f:
        gadgets = json.load(f)
    with open(data_dir / "categories.json", "r", encoding="utf-8") as f:
        categories = json.load(f).get("categories", [])
    with open(data_dir / "threat_levels.json", "r", encoding="utf-8") as f:
        threat_levels = json.load(f).get("threat_levels", [])

    gadgets = sorted(gadgets, key=gadget_sort_key)
    web_gadgets = []
    for gadget in gadgets:
        images = {}
        for kind, _max_width, _quality in IMAGE_SPECS:
            rel = (gadget.get("images") or {}).get(kind)
            web_rel = web_image_rel(gadget, kind)
            images[kind] = (
                web_rel
                if web_rel and (source_dir / rel).is_file()
                else None
            )
        if not images.get("full") and not images.get("focus"):
            images = None
        web_gadgets.append(
            {
                "id": gadget.get("id", ""),
                "name": gadget.get("name") or "Unnamed",
                "season": gadget.get("season"),
                "episode": gadget.get("episode"),
                "timestamp": gadget.get("timestamp") or "00:00",
                "categoryId": gadget.get("category_id"),
                "threatLevel": gadget.get("threat_level", 99),
                "c137Confirmed": bool(gadget.get("c137_confirmed")),
                "description": gadget.get("description") or None,
                "images": images,
            }
        )

    payload = {
        "generator": "scripts/build_web_assets.py",
        "gadgets": web_gadgets,
        "categories": categories,
        "threatLevels": threat_levels,
    }
    data_out = docs_dir / "data" / "gadgets.js"
    data_out.parent.mkdir(parents=True, exist_ok=True)
    with open(data_out, "w", encoding="utf-8") as f:
        f.write("/* Generated by scripts/build_web_assets.py - do not edit by hand. */\n")
        f.write("window.ARSENAL_DATA = ")
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    return payload


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA_DIR, help="Archive data directory")
    parser.add_argument("--docs", type=Path, default=DEFAULT_DOCS_DIR, help="Static site directory")
    parser.add_argument("--source", type=Path, default=REPO_ROOT / "assets", help="Original PNG assets directory")
    parser.add_argument("--skip-images", action="store_true", help="Only regenerate docs/data/gadgets.js")
    args = parser.parse_args()

    with open(args.data / "gadgets.json", "r", encoding="utf-8") as f:
        gadgets = json.load(f)

    if not args.skip_images:
        written, missing = build_images(gadgets, args.source, args.docs)
        print(f"Images: {written} WebP files written, {missing} source captures missing")

    payload = build_dataset(args.data, args.docs, args.source)
    with_images = sum(1 for g in payload["gadgets"] if g["images"])
    print(
        f"Dataset: {len(payload['gadgets'])} gadgets "
        f"({with_images} with captures) -> {args.docs / 'data' / 'gadgets.js'}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
