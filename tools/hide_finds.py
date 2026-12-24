#!/usr/bin/env python3
"""Hide finds that are out of stock, or bring them back.

Usage: python3 tools/hide_finds.py hide <id> [<id> ...]
       python3 tools/hide_finds.py show <id> [<id> ...]

Hiding sets "active": false in catalog.js and takes the card off every guide, the Home decor page and the quiz lists.
Each hidden find's cards and shelves are kept in tools/hidden-finds.json so "show" can put them back (at the end of each guide).
"""
import json, pathlib, re, sys
from add_finds import ROOT


def main():
    mode, ids = sys.argv[1], sys.argv[2:]
    assert mode in ('hide', 'show') and ids, __doc__
    store = ROOT / 'tools' / 'hidden-finds.json'
    hidden = json.loads(store.read_text()) if store.exists() else {}
    cp = ROOT / 'catalog.js'; c = cp.read_text(); a = c.index('['); b = c.index('];\n', a)
    products = json.loads(c[a:b + 1]); byid = {p['id']: p for p in products}
    rp = ROOT / 'rx-data.js'; r = rp.read_text(); k, e = r.index('{'), r.rindex('}'); rx = json.loads(r[k:e + 1])
    dp = ROOT / 'tools' / 'home-decor.json'; decor = json.loads(dp.read_text())
    pages = {s: (ROOT / f'{s}.html').read_text() for s in rx['guides'] if (ROOT / f'{s}.html').exists()}
    for i in ids:
        p = byid[i]
        if mode == 'hide':
            rec = {'cards': {}, 'room': None}
            for s, h in pages.items():
                st = h.index('id="picks"')
                m = re.compile(rf'<article class="card" id="{re.escape(i)}">.*?</article>', re.S).search(h, st)
                if m:
                    rec['cards'][s] = m.group(0); pages[s] = h[:m.start()] + h[m.end():]
                if i in rx['guides'][s]:
                    rx['guides'][s].remove(i)
            for room in decor['rooms']:
                if i in room['ids']:
                    rec['room'] = room['slug']; room['ids'].remove(i)
            p['active'] = False; hidden[i] = rec
        else:
            rec = hidden.pop(i)
            for s, card in rec['cards'].items():
                h = pages[s]; pos = h.index('</article></div></section>', h.index('id="picks"')) + len('</article>')
                pages[s] = h[:pos] + card + h[pos:]; rx['guides'][s].append(i)
            for room in decor['rooms']:
                if room['slug'] == rec['room']:
                    room['ids'].append(i)
            p['active'] = True
    plan_p = ROOT / 'pinkit' / 'plan.json'; plan = json.loads(plan_p.read_text())
    for s, h in pages.items():
        st = h.index('id="picks"'); en = h.index('</section>', st); n = [0]
        def num(m):
            n[0] += 1
            return f'<span class="pick-no">No. {n[0]}</span>'
        h = h[:st] + re.sub(r'<span class="pick-no">No\. \d+</span>', num, h[st:en]) + h[en:]
        h = re.sub(r'(Gift guide · )\d+( picks)', rf'\g<1>{n[0]}\g<2>', h, count=1)
        (ROOT / f'{s}.html').write_text(h)
        for g in plan['guides']:
            if g['slug'] == s:
                g['picks'] = n[0]
    cp.write_text(c[:a] + json.dumps(products, indent=1, ensure_ascii=False) + c[b + 1:])
    rp.write_text(r[:k] + json.dumps(rx, ensure_ascii=False, separators=(',', ':')) + r[e + 1:])
    dp.write_text(json.dumps(decor, indent=1, ensure_ascii=False) + '\n')
    plan_p.write_text(json.dumps(plan, indent=1, ensure_ascii=False))
    store.write_text(json.dumps(hidden, indent=1, ensure_ascii=False) + '\n')
    import build_decor, seo_pass
    build_decor.main(); seo_pass.main()
    print(mode, len(ids), 'finds')


if __name__ == '__main__':
    main()
