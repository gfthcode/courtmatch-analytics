import tempfile
import unittest
from pathlib import Path

from validate_pages import validate


class PagesValidationTests(unittest.TestCase):
    def make_fixture(self, root: Path) -> None:
        (root / "assets").mkdir()
        (root / "players").mkdir()
        (root / "assets/app.js").write_text("export {}")
        (root / "assets/app.css").write_text("body{}")
        (root / ".nojekyll").write_text("")
        (root / "sitemap.xml").write_text("<urlset/>")
        (root / "robots.txt").write_text("Sitemap: https://gfthcode.github.io/courtmatch-analytics/sitemap.xml")
        (root / "404.html").write_text('<script>location.search="__route"</script>')
        body = '<script type="module" crossorigin src="/courtmatch-analytics/assets/app.js"></script><link rel="stylesheet" crossorigin href="/courtmatch-analytics/assets/app.css">'
        recovery = '<script>history.replaceState(null,"",new URLSearchParams(location.search).get("__route"))</script>'
        meta = '<meta name="courtmatch-data-status" content="data/manifest.json controls status; STALE DATA">'
        root_html = f'<html><head>{meta}{body}<link rel="canonical" href="https://gfthcode.github.io/courtmatch-analytics/">{recovery}</head></html>'
        route_html = f'<html><head>{meta}<link rel="canonical" href="https://gfthcode.github.io/courtmatch-analytics/players/">{recovery}</head></html>'
        (root / "index.html").write_text(root_html)
        (root / "players/index.html").write_text(route_html)

    def test_accepts_complete_pages_shell_and_direct_route(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_fixture(root)
            validate(root)

    def test_rejects_missing_manifest_stale_disclosure(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_fixture(root)
            path = root / "index.html"
            path.write_text(path.read_text().replace("STALE DATA", "CURRENT"))
            with self.assertRaisesRegex(ValueError, "data/manifest.json and disclose STALE DATA"):
                validate(root)

    def test_rejects_incorrect_route_canonical(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_fixture(root)
            path = root / "players/index.html"
            path.write_text(path.read_text().replace("/players/", "/wrong/"))
            with self.assertRaisesRegex(ValueError, "canonical URL mismatch"):
                validate(root)


if __name__ == "__main__":
    unittest.main()
