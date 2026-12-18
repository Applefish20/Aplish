from pathlib import Path

root = Path(__file__).resolve().parent.parent
files = [
    "package.json",
    "desktop.mjs",
    "web/index.html",
    "web/js/app.js",
    "web/js/pages/settings.js",
    "server/server.mjs",
]
for rel in files:
    p = root / rel
    text = p.read_text(encoding="utf-8")
    p.write_text(text.replace("3.8.3", "4.1.2"), encoding="utf-8")
    print(rel)
