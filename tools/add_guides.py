#!/usr/bin/env python3
"""Create new gift guide pages from finds already in catalog.js.

Usage: python3 tools/add_guides.py tools/new-guides-<date>.txt [--month "December 2026"]
Then: python3 tools/seo_pass.py --og

For each guide: writes <slug>.html (page shell copied from gifts-for-best-friend.html), adds the picks to rx-data.js
and the guide to pinkit/plan.json. Running it again rebuilds the same guides.
Tiles, related guides and seasons for the tiles live in seo_pass.py (ANCHOR, RELATED, TILES, TILE_GROUPS, TILE_WINDOWS).
"""
import datetime, json, pathlib, re, sys
from add_finds import ROOT, card, esc

SITE = 'https://dopaminesupplyco.com'


def parse(text):
    guides = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('== '):
            guides.append({'slug': line[3:].strip(), 'picks': []})
        elif re.match(r'(h1|rx|desc|intro|mascot|tile|anchor|related|board|season): ', line):
            k, v = line.split(': ', 1)
            guides[-1][k] = v
        else:
            i, good = [x.strip() for x in line.split(' | ', 1)]
            guides[-1]['picks'].append((i, good))
    return guides


def main():
    src = pathlib.Path(sys.argv[1])
    month = sys.argv[sys.argv.index('--month') + 1] if '--month' in sys.argv else datetime.date.today().strftime('%B %Y')
    text = src.read_text()
    if '\u2014' in text:
        raise SystemExit('No em dashes on this site.')
    c = (ROOT / 'catalog.js').read_text()
    products = {p['id']: p for p in json.JSONDecoder().raw_decode(c, c.index('['))[0] if p.get('active') is not False}
    rpath = ROOT / 'rx-data.js'
    r = rpath.read_text()
    k, e = r.index('{'), r.rindex('}')
    rx = json.loads(r[k:e + 1])
    ppath = ROOT / 'pinkit' / 'plan.json'
    plan = json.loads(ppath.read_text())
    shell = (ROOT / 'gifts-for-best-friend.html').read_text()

    for g in parse(text):
        slug, picks = g['slug'], g['picks']
        missing = [i for i, _ in picks if i not in products or not (ROOT / products[i]['image']).exists()]
        if missing or len({i for i, _ in picks}) != len(picks):
            raise SystemExit(f'{slug}: missing or repeated picks {missing}')
        s = re.sub(r'<script type="application/ld\+json">.*?</script>', '', shell, flags=re.S)
        s = s.replace('gifts-for-best-friend.html', f'{slug}.html').replace('og/gifts-for-best-friend.jpg', f'og/{slug}.jpg')
        s = re.sub(r'<title>.*?</title>', lambda m: f'<title>{esc(g["h1"])} | Dopamine Supply Co.</title>', s, count=1)
        s = re.sub(r'<meta name="description" content="[^"]*">', lambda m: f'<meta name="description" content="{esc(g["desc"])}">', s, count=1)
        s = re.sub(r'<meta property="og:title" content="[^"]*">', lambda m: f'<meta property="og:title" content="{esc(g["h1"])}">', s, count=1)
        s = re.sub(r'<meta property="og:description" content="[^"]*">', lambda m: f'<meta property="og:description" content="{esc(g["desc"])}">', s, count=1)
        s = re.sub(r'Gift guide · \d+ picks · Updated [A-Z][a-z]+ \d{4}', f'Gift guide · {len(picks)} picks · Updated {month}', s, count=1)
        s = re.sub(r'<h1>.*?</h1>', lambda m: f'<h1>{esc(g["h1"])}</h1>', s, count=1)
        s = re.sub(r'<p class="rx-line">.*?</p>', lambda m: f'<p class="rx-line">{esc(g["rx"])}</p>', s, count=1)
        s = re.sub(r'<p class="collection-intro">.*?</p>', lambda m: f'<p class="collection-intro">{esc(g["intro"])}</p>', s, count=1)
        s = re.sub(r'(hero-mascot" src="assets/mascot/)[^"]+', rf'\g<1>{g["mascot"]}.webp', s, count=1)
        a = s.index('<div class="grid guide-grid">') + len('<div class="grid guide-grid">')
        b = s.index('</div></section>', a)
        s = s[:a] + ''.join(card(products[i], n, rx['labels'][i], good) for n, (i, good) in enumerate(picks, 1)) + s[b:]
        (ROOT / f'{slug}.html').write_text(s)
        rx['guides'][slug] = [i for i, _ in picks]
        plan['guides'] = [x for x in plan['guides'] if x['slug'] != slug] + [
            {'slug': slug, 'name': g['h1'], 'picks': len(picks), 'board': g['board'], 'season': g['season']}]
        print(slug, len(picks))
    rpath.write_text(r[:k] + json.dumps(rx, ensure_ascii=False, separators=(',', ':')) + r[e + 1:])
    ppath.write_text(json.dumps(plan, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
