import os, re

missing = []
for root, dirs, files in os.walk('pages'):
    for f in files:
        if f.endswith('.html'):
            path = os.path.join(root, f)
            with open(path, 'r', encoding='utf-8') as fp:
                content = fp.read(500)
            if not re.search(r'<meta\s+charset\s*=\s*["\']?UTF-8["\']?', content, re.IGNORECASE):
                missing.append(path)

if missing:
    for m in missing: print(f'MISSING charset: {m}')
else:
    print('All HTML files have charset meta tag')
