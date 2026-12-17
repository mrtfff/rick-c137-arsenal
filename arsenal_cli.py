#!/usr/bin/env python3
"""Rick C-137 Multiverse Arsenal — command-line search tool.

Works both from the repository (``python arsenal_cli.py``) and as a packaged
Windows executable built by ``.github/workflows/build-exe.yml``.

Examples:
    arsenal_cli.py list --season 1 --threat 2
    arsenal_cli.py search portal
    arsenal_cli.py show tag#003
    arsenal_cli.py stats
    arsenal_cli.py random --category 0
    arsenal_cli.py export --format csv --output arsenal.csv
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import random
import sys
from pathlib import Path

VERSION = "1.0.0"


def default_data_dir() -> Path:
    """Locate the archive data in source checkouts and PyInstaller bundles."""
    if getattr(sys, "frozen", False):
        bundle_dir = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
        candidates = [bundle_dir / "data", Path(sys.executable).resolve().parent / "data"]
    else:
        repo_root = Path(__file__).resolve().parent
        candidates = [repo_root / "data"]
    for candidate in candidates:
        if (candidate / "gadgets.json").is_file():
            return candidate
    return candidates[0]


def parse_timestamp(ts_str: str | None) -> int:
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


def chrono_key(gadget: dict) -> tuple:
    return (
        gadget.get("season", 0) or 0,
        gadget.get("episode", 0) or 0,
        parse_timestamp(gadget.get("timestamp")),
        gadget.get("id", ""),
    )


class Archive:
    def __init__(self, data_dir: Path):
        self.data_dir = data_dir
        gadgets_file = data_dir / "gadgets.json"
        categories_file = data_dir / "categories.json"
        threats_file = data_dir / "threat_levels.json"
        if not gadgets_file.is_file():
            raise SystemExit(f"Archive data not found: {gadgets_file}")
        with open(gadgets_file, "r", encoding="utf-8") as f:
            self.gadgets: list[dict] = json.load(f)
        with open(categories_file, "r", encoding="utf-8") as f:
            self.categories: list[dict] = json.load(f).get("categories", [])
        with open(threats_file, "r", encoding="utf-8") as f:
            self.threat_levels: list[dict] = json.load(f).get("threat_levels", [])
        self.category_map = {c["id"]: c["name"] for c in self.categories}
        self.threat_map = {t["id"]: t["name"] for t in self.threat_levels}
        self.gadgets.sort(key=chrono_key)

    def code(self, gadget: dict) -> str:
        return f"S{gadget.get('season', 0):02d}E{gadget.get('episode', 0):02d}"

    def category_name(self, gadget: dict) -> str:
        return self.category_map.get(gadget.get("category_id"), "Unclassified / Unknown")

    def threat_name(self, gadget: dict) -> str:
        return self.threat_map.get(gadget.get("threat_level", 99), "Unclassified / Unknown")

    def resolve_id(self, value: str, mapping: dict[int, str], label: str) -> int | None:
        value = value.strip()
        if value.isdigit():
            ident = int(value)
            if ident not in mapping:
                raise SystemExit(f"Unknown {label} id: {ident}")
            return ident
        lowered = value.lower()
        matches = [ident for ident, name in mapping.items() if lowered in name.lower()]
        if not matches:
            raise SystemExit(f"No {label} matches '{value}'")
        if len(matches) > 1:
            options = ", ".join(f"[{m}] {mapping[m]}" for m in matches)
            raise SystemExit(f"'{value}' matches multiple {label}s: {options}")
        return matches[0]

    def filter(
        self,
        season: int | None = None,
        episode: int | None = None,
        category: str | None = None,
        threat: str | None = None,
        search: str | None = None,
        confirmed: bool | None = None,
    ) -> list[dict]:
        category_id = self.resolve_id(category, self.category_map, "category") if category else None
        threat_id = self.resolve_id(threat, self.threat_map, "threat level") if threat else None
        tokens = [t for t in (search or "").lower().split() if t]
        results = []
        for gadget in self.gadgets:
            if season is not None and gadget.get("season") != season:
                continue
            if episode is not None and gadget.get("episode") != episode:
                continue
            if category_id is not None and gadget.get("category_id") != category_id:
                continue
            if threat_id is not None and gadget.get("threat_level") != threat_id:
                continue
            if confirmed is not None and bool(gadget.get("c137_confirmed")) != confirmed:
                continue
            if tokens:
                haystack = " ".join(
                    str(v)
                    for v in (
                        gadget.get("id", ""),
                        gadget.get("name") or "",
                        self.code(gadget),
                        gadget.get("timestamp") or "",
                        gadget.get("description") or "",
                        self.category_name(gadget),
                        self.threat_name(gadget),
                    )
                ).lower()
                if not all(token in haystack for token in tokens):
                    continue
            results.append(gadget)
        return results

    def sort(self, gadgets: list[dict], sort: str) -> list[dict]:
        if sort == "threat":
            return sorted(
                gadgets,
                key=lambda g: (
                    -(g.get("threat_level", 99) if g.get("threat_level", 99) != 99 else -1),
                    chrono_key(g),
                ),
            )
        if sort == "name":
            return sorted(gadgets, key=lambda g: ((g.get("name") or "").lower(), g.get("id", "")))
        if sort == "season":
            return sorted(gadgets, key=chrono_key, reverse=True)
        return sorted(gadgets, key=chrono_key)

    def stats(self) -> dict:
        seasons = sorted({g.get("season") for g in self.gadgets if g.get("season") is not None})
        episodes = 0
        for season in seasons:
            eps = [g.get("episode", 0) or 0 for g in self.gadgets if g.get("season") == season]
            if eps:
                episodes += max(eps)
        confirmed = sum(1 for g in self.gadgets if g.get("c137_confirmed"))
        category_counts = {c["id"]: 0 for c in self.categories}
        threat_counts = {t["id"]: 0 for t in self.threat_levels}
        for g in self.gadgets:
            cid = g.get("category_id")
            category_counts[cid] = category_counts.get(cid, 0) + 1
            tid = g.get("threat_level", 99)
            threat_counts[tid] = threat_counts.get(tid, 0) + 1
        return {
            "total": len(self.gadgets),
            "seasons": seasons,
            "episodes": episodes,
            "confirmed": confirmed,
            "confirmed_pct": int((confirmed / len(self.gadgets)) * 100) if self.gadgets else 0,
            "category_counts": category_counts,
            "threat_counts": threat_counts,
        }


def line_for(archive: Archive, gadget: dict) -> str:
    gid = gadget.get("id", "")
    name = gadget.get("name") or "(unnamed)"
    return (
        f"{gid:<8} {archive.code(gadget):<6} {gadget.get('timestamp', '00:00'):>5}  "
        f"t{gadget.get('threat_level', 99):<2} {name}"
    )


def print_list(archive: Archive, gadgets: list[dict], as_json: bool, limit: int | None) -> None:
    if limit is not None:
        gadgets = gadgets[:limit]
    if as_json:
        print(json.dumps(gadgets, ensure_ascii=True, indent=2))
        return
    if not gadgets:
        print("No gadgets match those filters.")
        return
    for gadget in gadgets:
        print(line_for(archive, gadget))
    print(f"\n{len(gadgets)} gadget(s)")


def print_detail(archive: Archive, gadget: dict, as_json: bool) -> None:
    if as_json:
        print(json.dumps(gadget, ensure_ascii=True, indent=2))
        return
    images = gadget.get("images") or {}
    print(f"ID:          {gadget.get('id', '-')}")
    print(f"Name:        {gadget.get('name') or '(unnamed)'}")
    print(f"Episode:     {archive.code(gadget)}")
    print(f"Timestamp:   {gadget.get('timestamp', '00:00')}")
    print(f"Category:    [{gadget.get('category_id')}] {archive.category_name(gadget)}")
    print(f"Threat:      [{gadget.get('threat_level', 99)}] {archive.threat_name(gadget)}")
    print(f"C-137:       {'confirmed' if gadget.get('c137_confirmed') else 'unconfirmed'}")
    print(f"Description: {gadget.get('description') or '(none recorded)'}")
    print("Captures:")
    print(f"  full:  {images.get('full') or '(not on file)'}")
    print(f"  focus: {images.get('focus') or '(not on file)'}")


def print_stats(archive: Archive, as_json: bool) -> None:
    stats = archive.stats()
    if as_json:
        print(json.dumps(stats, ensure_ascii=True, indent=2))
        return
    seasons = stats["seasons"]
    season_text = f"{len(seasons)} (Season {min(seasons):02d} - {max(seasons):02d})" if seasons else "0"
    print("Rick C-137 Multiverse Arsenal")
    print(f"Total gadgets:    {stats['total']}")
    print(f"Seasons analyzed: {season_text}")
    print(f"Episodes scanned: {stats['episodes']}")
    print(f"C-137 confirmed:  {stats['confirmed']} / {stats['total']} ({stats['confirmed_pct']}%)")
    print("\nCategories:")
    for category in sorted(archive.categories, key=lambda c: c["id"]):
        count = stats["category_counts"].get(category["id"], 0)
        print(f"  [{category['id']}] {category['name']:<46} {count:>3}")
    print("\nThreat levels:")
    for threat in sorted(archive.threat_levels, key=lambda t: t["id"]):
        count = stats["threat_counts"].get(threat["id"], 0)
        print(f"  [{threat['id']:>2}] {threat['name']:<40} {count:>3}")


def add_filter_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("-s", "--season", type=int, help="Season number (e.g. 1)")
    parser.add_argument("-e", "--episode", type=int, help="Episode number (e.g. 5)")
    parser.add_argument("-c", "--category", help="Category id or name fragment")
    parser.add_argument("-t", "--threat", help="Threat level id or name fragment")
    parser.add_argument("-q", "--search", help="Free-text search across names, IDs and descriptions")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--confirmed", action="store_true", help="Only confirmed C-137 entries")
    group.add_argument("--unconfirmed", action="store_true", help="Only unconfirmed entries")
    parser.add_argument("--sort", choices=["chrono", "threat", "name", "season"], default="chrono", help="Sort order")
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON")


def filters_from_args(args: argparse.Namespace) -> dict:
    confirmed = True if getattr(args, "confirmed", False) else False if getattr(args, "unconfirmed", False) else None
    return {
        "season": args.season,
        "episode": args.episode,
        "category": args.category,
        "threat": args.threat,
        "search": args.search,
        "confirmed": confirmed,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="rick-c137-arsenal-cli",
        description="Search, inspect and export the Rick C-137 Multiverse Arsenal archive.",
        epilog="Examples: list --season 1 --threat 2 | search portal | show tag#003 | stats | random | export --format csv",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {VERSION}")
    parser.add_argument("--data-dir", type=Path, default=None, help="Directory containing gadgets.json (defaults to bundled data)")
    sub = parser.add_subparsers(dest="command")

    list_parser = sub.add_parser("list", aliases=["search", "ls"], help="List or search gadgets")
    add_filter_args(list_parser)
    list_parser.add_argument("terms", nargs="*", help="Optional search words (same as --search)")
    list_parser.add_argument("--limit", type=int, help="Maximum number of results")

    show_parser = sub.add_parser("show", help="Show one gadget by ID")
    show_parser.add_argument("id", help="Gadget ID, e.g. tag#003")
    show_parser.add_argument("--json", action="store_true", help="Print machine-readable JSON")

    stats_parser = sub.add_parser("stats", help="Print archive metrics and breakdowns")
    stats_parser.add_argument("--json", action="store_true", help="Print machine-readable JSON")

    random_parser = sub.add_parser("random", help="Show a random gadget (filters optional)")
    add_filter_args(random_parser)

    export_parser = sub.add_parser("export", help="Export gadgets as JSON or CSV")
    add_filter_args(export_parser)
    export_parser.add_argument("--format", choices=["json", "csv"], default="json", help="Output format")
    export_parser.add_argument("-o", "--output", help="Write to a file instead of stdout")

    return parser


def export_gadgets(archive: Archive, gadgets: list[dict], fmt: str) -> str:
    enriched = []
    for gadget in gadgets:
        images = gadget.get("images") or {}
        enriched.append(
            {
                "id": gadget.get("id", ""),
                "name": gadget.get("name") or "",
                "season": gadget.get("season"),
                "episode": gadget.get("episode"),
                "timestamp": gadget.get("timestamp") or "",
                "category_id": gadget.get("category_id"),
                "category": archive.category_name(gadget),
                "threat_level": gadget.get("threat_level", 99),
                "threat": archive.threat_name(gadget),
                "c137_confirmed": bool(gadget.get("c137_confirmed")),
                "description": gadget.get("description") or "",
                "full_image": images.get("full") or "",
                "focus_image": images.get("focus") or "",
            }
        )
    if fmt == "json":
        return json.dumps(enriched, ensure_ascii=False, indent=2) + "\n"
    buffer = io.StringIO()
    fieldnames = list(enriched[0].keys()) if enriched else [
        "id", "name", "season", "episode", "timestamp", "category_id", "category",
        "threat_level", "threat", "c137_confirmed", "description", "full_image", "focus_image",
    ]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(enriched)
    return buffer.getvalue()


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if not args.command:
        parser.print_help()
        return 0

    data_dir = args.data_dir if args.data_dir else default_data_dir()
    archive = Archive(data_dir)

    if args.command in ("list", "search", "ls"):
        filters = filters_from_args(args)
        terms = getattr(args, "terms", None) or []
        if terms:
            filters["search"] = " ".join(([filters["search"]] if filters["search"] else []) + terms)
        results = archive.filter(**filters)
        results = archive.sort(results, args.sort)
        print_list(archive, results, args.json, args.limit)
        return 0

    if args.command == "show":
        gadget = next((g for g in archive.gadgets if g.get("id", "").lower() == args.id.lower()), None)
        if not gadget:
            print(f"No gadget found with ID '{args.id}'. Try: list --search {args.id}", file=sys.stderr)
            return 1
        print_detail(archive, gadget, args.json)
        return 0

    if args.command == "stats":
        print_stats(archive, args.json)
        return 0

    if args.command == "random":
        results = archive.sort(archive.filter(**filters_from_args(args)), "chrono")
        if not results:
            print("No gadgets match those filters.", file=sys.stderr)
            return 1
        print_detail(archive, random.choice(results), False)
        return 0

    if args.command == "export":
        results = archive.sort(archive.filter(**filters_from_args(args)), args.sort)
        output = export_gadgets(archive, results, args.format)
        if args.output:
            Path(args.output).write_text(output, encoding="utf-8", newline="")
            print(f"Exported {len(results)} gadget(s) to {args.output}")
        else:
            sys.stdout.write(output)
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    if os.name == "nt":
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[attr-defined]
        except Exception:
            pass
    raise SystemExit(main())
