#!/usr/bin/env python3
"""Fail-closed validation for the committed GitHub Pages shell and all direct-entry routes."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "https://gfthcode.github.io/courtmatch-analytics/"


def validate(root: Path = ROOT) -> None:
    root = root.resolve()
    root_html = root / "index.html"
    if not root_html.is_file():
        raise ValueError("root index.html is missing")
    html = root_html.read_text(encoding="utf8")
    metadata = re.search(r'<meta name="courtmatch-data-status" content="([^"]*)"', html)
    if not metadata or "data/manifest.json" not in metadata.group(1) or "STALE DATA" not in metadata.group(1):
        raise ValueError("root status metadata must name data/manifest.json and disclose STALE DATA")

    script = re.search(r'<script type="module" crossorigin src="([^"]+)"></script>', html)
    stylesheet = re.search(r'<link rel="stylesheet" crossorigin href="([^"]+)">', html)
    if not script or not stylesheet:
        raise ValueError("root HTML must reference a module script and stylesheet")
    for resource in (script.group(1), stylesheet.group(1)):
        relative = resource.removeprefix("/courtmatch-analytics/")
        if not (root / relative).is_file():
            raise ValueError(f"published asset is missing: {relative}")

    ignored = {".git", "dist", "node_modules", "skills", "assets", "data", "scripts"}
    pages = [root_html]
    pages.extend(
        page for page in root.rglob("index.html")
        if page != root_html and not (set(page.relative_to(root).parts) & ignored)
    )
    if len(pages) < 2:
        raise ValueError("no direct-entry route pages were found")
    for page in sorted(pages):
        route = page.parent.relative_to(root).as_posix()
        expected = BASE_URL if route == "." else f"{BASE_URL}{route}/"
        content = page.read_text(encoding="utf8")
        canonical = re.search(r'<link rel="canonical" href="([^"]+)"', content)
        if not canonical or canonical.group(1) != expected:
            raise ValueError(f"canonical URL mismatch in {page.relative_to(root)}; expected {expected}")
        if "__route" not in content or "history.replaceState" not in content:
            raise ValueError(f"route recovery handling is missing in {page.relative_to(root)}")

    not_found = root / "404.html"
    if not not_found.is_file() or "__route" not in not_found.read_text(encoding="utf8"):
        raise ValueError("404.html must redirect deep links through __route recovery")
    if not (root / ".nojekyll").is_file():
        raise ValueError("GitHub Pages .nojekyll marker is missing")
    sitemap = root / "sitemap.xml"
    robots = root / "robots.txt"
    if not sitemap.is_file() or not robots.is_file():
        raise ValueError("sitemap.xml and robots.txt are required")
    if "sitemap.xml" not in robots.read_text(encoding="utf8"):
        raise ValueError("robots.txt must point crawlers to sitemap.xml")


def main() -> None:
    try:
        validate()
    except (OSError, ValueError) as error:
        print(f"CourtMatch Pages validation failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
    print("Validated manifest disclosure, static assets, all direct-entry routes, canonical URLs and Pages recovery")


if __name__ == "__main__":
    main()
