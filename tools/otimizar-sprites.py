#!/usr/bin/env python3
"""Otimiza os sprites PNG do projeto sem mudar os caminhos usados pelo jogo/banco.

- Sprites de personagens (raiz de img/ e img/skins/): redimensiona para no máximo
  512px no maior lado e salva em PNG indexado (256 cores) otimizado.
- Sprites de NPCs/chefes de coliseu (img/npcs/): mantém 1024x1024 e RGBA (checks
  do projeto conferem dimensões e canal alpha), mas reduz as cores e recompacta.
- Só grava quando o arquivo novo fica menor que o original.

Uso: python tools/otimizar-sprites.py
"""
from io import BytesIO
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
IMAGES = ROOT / "img"


def encode_png(im: Image.Image) -> bytes:
    buf = BytesIO()
    im.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def optimize(path: Path, max_side: int, keep_rgba: bool) -> tuple[int, int]:
    original_size = path.stat().st_size
    with Image.open(path) as src:
        src.load()
        im = src.convert("RGBA")
    if max(im.size) > max_side:
        im.thumbnail((max_side, max_side), Image.LANCZOS)
    quantized = im.quantize(colors=256, method=Image.FASTOCTREE)
    out = quantized.convert("RGBA") if keep_rgba else quantized
    data = encode_png(out)
    if len(data) >= original_size:
        return original_size, original_size
    path.write_bytes(data)
    return original_size, len(data)


def main() -> None:
    jobs: list[tuple[Path, int, bool]] = []

    # Personagens na raiz (os logos ficam de fora).
    for path in sorted(IMAGES.glob("*.png")):
        if path.name.lower().startswith("logo"):
            continue
        jobs.append((path, 512, False))

    # Skins locais (o criador também aceita imagens até 200KB).
    for path in sorted((IMAGES / "skins").glob("*.png")):
        jobs.append((path, 512, False))

    # NPCs/inimigos: preserva 1024x1024 RGBA esperado pelos testes.
    for path in sorted((IMAGES / "npcs").glob("*.png")):
        jobs.append((path, 1024, True))

    before = after = changed = 0
    for path, max_side, keep_rgba in jobs:
        size_before, size_after = optimize(path, max_side, keep_rgba)
        before += size_before
        after += size_after
        if size_after < size_before:
            changed += 1
    print(
        f"{changed}/{len(jobs)} arquivos otimizados: "
        f"{before / 1048576:.1f} MB -> {after / 1048576:.1f} MB"
    )


if __name__ == "__main__":
    main()
