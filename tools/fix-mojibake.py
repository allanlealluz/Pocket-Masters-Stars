# -*- coding: utf-8 -*-
"""Detecta e corrige mojibake (UTF-8 lido como cp1252 e salvo de novo em UTF-8).

Estratégia: percorre o texto em blocos de caracteres que existem na tabela
Windows-1252, remonta os bytes originais e tenta decodificar como UTF-8.
Só troca quando a decodificação for válida E o bloco tiver marcadores de
mojibake (Ã, Â, â, ð, Ÿ...), para não estragar texto legítimo.
"""
import os
import sys

# Tabela Windows-1252 -> code point (inclui os 5 bytes "indefinidos" como
# caracteres de controle, que é o que o Python faz ao decodificar cp1252).
DECODE = {}
for b in range(256):
    try:
        DECODE[bytes([b]).decode('cp1252')] = b
    except UnicodeDecodeError:
        DECODE[chr(b)] = b

MARKERS = set('\u00c2\u00c3\u00e2\u00f0\u00f1\u00f2\u00f3\u00f4\u00f5\u00f8\u00fe\u00ff\u0178\u0152\u0153\u0160\u0161\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u2020\u2021\u2022\u2026\u2030\u2039\u203a\u20ac\u2122')


def _looks_like_mojibake(chunk: str) -> bool:
    return any(c in MARKERS for c in chunk)


def fix_text(text: str) -> tuple[str, int]:
    out = []
    i = 0
    n = len(text)
    fixed = 0
    while i < n:
        # bloco maximal de caracteres representáveis em cp1252
        j = i
        while j < n and text[j] in DECODE:
            j += 1
        chunk = text[i:j]
        if chunk and _looks_like_mojibake(chunk):
            try:
                raw = bytes(DECODE[c] for c in chunk)
                decoded = raw.decode('utf-8')
                if decoded != chunk:
                    out.append(decoded)
                    fixed += 1
                    i = j
                    continue
            except UnicodeDecodeError:
                pass
        if chunk:
            out.append(chunk)
            i = j
        else:
            out.append(text[i])
            i += 1
    return ''.join(out), fixed


def main():
    exts = ('.html', '.js', '.mjs', '.css', '.json', '.md', '.txt')
    skip = {'node_modules', '.git', '__pycache__', '.opencode', 'img', 'test'}
    targets = sys.argv[1:] or ['.']
    changed = []
    for target in targets:
        paths = []
        if os.path.isfile(target):
            paths = [target]
        else:
            for root, dirs, files in os.walk(target):
                dirs[:] = [d for d in dirs if d not in skip]
                for f in files:
                    if f.endswith(exts):
                        paths.append(os.path.join(root, f))
        for path in paths:
            try:
                with open(path, 'r', encoding='utf-8', newline='') as fh:
                    text = fh.read()
            except (UnicodeDecodeError, OSError):
                continue
            new, count = fix_text(text)
            if count:
                with open(path, 'w', encoding='utf-8', newline='') as fh:
                    fh.write(new)
                changed.append((path, count))
    for path, count in changed:
        print('fixed %3d blocos  %s' % (count, path))
    print('arquivos alterados:', len(changed))


if __name__ == '__main__':
    main()
