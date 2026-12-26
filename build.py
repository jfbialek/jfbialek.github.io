#!/usr/bin/env python3
"""Build index.html from index.src.html: every image, style.css and the scripts
go inside the one page, so no icon can fail to load by itself.

Edit index.src.html, style.css, script.js, data.js or images/, then run:
    python3 build.py        (needs Pillow)
Never edit index.html by hand; it is overwritten.
"""
import base64, io, re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent
ICON_PX, BANNER_PX = 264, 980     # sharp on Retina: icons show at 110 px, the banner at 490


def data_uri(src):
    p = ROOT / src
    if p.suffix == ".svg":
        kind, raw = "svg+xml", p.read_bytes()
    else:
        im = Image.open(p).convert("RGBA")
        px = BANNER_PX if p.name == "bialekoogle.png" else ICON_PX
        im.thumbnail((px, px), Image.LANCZOS)     # only ever shrinks
        out = io.BytesIO()
        im.save(out, "WEBP", quality=90, method=6)
        kind, raw = "webp", out.getvalue()
    print(f"{len(raw):>7,}  {src}")
    return f"data:image/{kind};base64,{base64.b64encode(raw).decode()}"


def script(m):
    code = (ROOT / m[1]).read_text()
    assert "</script" not in code
    return f"<script>\n{code}\n</script>"


html = (ROOT / "index.src.html").read_text()
html = re.sub(r'<link href="style\.css"[^>]*>',
              lambda m: f"<style>\n{(ROOT / 'style.css').read_text()}\n</style>", html)
html = re.sub(r'<script[^>]*src="([^"]+)"></script>', script, html)
html = re.sub(r'type="image/x-icon" href="(images/[^"]+)"', lambda m: f'href="{data_uri(m[1])}"', html)
html = re.sub(r'<img ([^>]*?)src="(images/[^"]+)"',
              lambda m: f'<img decoding="sync" {m[1]}src="{data_uri(m[2])}"', html)
assert not re.search(r'(?:src|href)="(?!data:)', html), "something is still loaded separately"
(ROOT / "index.html").write_text(html)
print(f"{len(html.encode()):>7,}  index.html")
