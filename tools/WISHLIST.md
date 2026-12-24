# Weekly wish list import: playbook

Reference notes for the weekly task that adds new finds from Lindsay's Amazon wish list "Dopamine"
(https://www.amazon.com/hz/wishlist/ls/2IR35EI732PXF, a public share link, so no sign-in is needed).
The scheduled task's own prompt holds the rules. This file holds the how-to details.

## Files
- `tools/add_finds.py`: adds finds from a JSON file to catalog.js, rx-data.js, index.html, the guide pages,
  guide tile counts and pinkit/plan.json. Skips any ASIN already in the catalog.
- `tools/new-finds-<date>.json`: one file per import (see the 2026-10-18 file for the format).
- `tools/wishlist-skipped.json`: wish list ASINs reviewed and not added, with the reason. Add every
  ASIN you skip. Reasons starting with "recheck" were good fits that failed the Amazon check: try them again.
- `tools/fetch_images.py` + `.github/workflows/fetch-images.yml`: after a push that changes catalog.js,
  a GitHub Action downloads each new product photo (imageSource) into assets/<id>.webp. The cloud sandbox
  can't reach Amazon's image CDN, so never try to download images yourself.

## 1. Read the wish list (built-in browser pane, any amazon.com tab)
Open https://www.amazon.com/hz/wishlist/ls/2IR35EI732PXF and run:

```js
const items=new Map();
const grab=(doc)=>{doc.querySelectorAll('li[data-itemid]').forEach(li=>{const a=li.querySelector('a[id^="itemName_"]');const href=a?.getAttribute('href')||'';const asin=(href.match(/\/dp\/([A-Z0-9]{10})/)||[])[1]||(li.getAttribute('data-reposition-action-params')||'').match(/ASIN:([A-Z0-9]{10})/)?.[1];items.set(li.getAttribute('data-itemid'),{asin,name:(a?.title||a?.textContent||'').trim().slice(0,120)})})};
grab(document);
let next=document.querySelector('input[name="showMoreUrl"]')?.value, n=0;
while(next && n<40){const h=await (await fetch(next,{credentials:'include'})).text();const d=new DOMParser().parseFromString(h,'text/html');grab(d);next=d.querySelector('input[name="showMoreUrl"]')?.value;n++;if(d.querySelector('#endOfListMarker'))break;}
window.__wl=[...items.values()]; window.__wl.length
```

Then filter out ASINs already in catalog.js (from affiliateUrl/source) and in wishlist-skipped.json
(except "recheck" ones): pass that list into the page as a JS array and keep `window.__new`.

## 2. Check each candidate on Amazon (same tab)

```js
const chk=async a=>{const h=await (await fetch('/dp/'+a,{credentials:'include'})).text();const d=new DOMParser().parseFromString(h,'text/html');const li=d.querySelector('#landingImage, #imgBlkFront, #ebooksImgBlkFront, #main-image');
return {img:li?.getAttribute('data-old-hires')||Object.keys(JSON.parse(li?.getAttribute('data-a-dynamic-image')||'{}')).pop()||li?.src,
 cart:!!d.querySelector('#add-to-cart-button, #buy-now-button'),
 avail:(d.querySelector('#availability')?.textContent||'').replace(/\s+/g,' ').trim().slice(0,50),
 brand:(d.querySelector('#bylineInfo')?.textContent||'').replace(/\s+/g,' ').trim().replace(/^(Visit the |Brand: )/,'').replace(/ Store$/,'').slice(0,40),
 title:(d.querySelector('#productTitle')?.textContent||'').trim().slice(0,200),
 bullets:[...d.querySelectorAll('#feature-bullets li span')].map(s=>s.textContent.trim()).filter(Boolean).slice(0,3).join(' / ').slice(0,400)}};
```
Run it a few ASINs at a time with Promise.all. Skip (as "recheck") anything without `cart`, without `img`,
or with 5 or fewer left in stock.

To look at photos, replace the page body with a grid of `<img>` tags (use the `._AC_SL300_.` size) and take
one screenshot. Look before writing a caption: titles are often vague.

## 3. Curate (what fits the site)
Add: playful, giftable, colorful or weird things in the spirit of the site (funny decor, food-shaped
pillows, kitchen gags, desk toys, cheeky candles, quirky wall art). Mildly cheeky is fine and goes in `spicy`.
Skip: plain household staples, generic jewelry/socks/frames, bulk fidget packs, kids-only items, medical or
therapy tools, knockoffs of licensed characters, cannabis or alcohol-concealment products, anything
crude or sexual beyond a wink, and near-duplicates of items already on the site.

## 4. Write the JSON and run the script
Each find: asin, id (kebab-case, unique), name (short, sentence case), brand, caption (one or two playful
sentences naming what it really is), moods (from Weird, Unnecessary, Colorful, Cozy), spicy (optional),
label [dosage, side effects] in pharmacy-label voice, good (one "Good for" sentence), guides (slugs from
pinkit/plan.json; the Halloween guide only Sept and Oct), room (optional, see Home decor below), img (the m.media-amazon.com URL).
No em dashes anywhere. No prices.

`python3 tools/add_finds.py tools/new-finds-<date>.json --date <date>`, then smoke-test index.html and one
guide page in Playwright (Chromium at /opt/pw-browsers/chromium) for JS errors and card counts.

## Budget and recipient guides (added Oct 2026)
- Budget guides: gifts-under-15, gifts-under-25 ($15 to $25), gifts-under-50 ($25 to $50). Only add a new find to one
  of these if its current Amazon price fits the band. Prices were last checked for every find on 2026-10-19.
- Recipient guides: gifts-for-her, gifts-for-best-friend, gifts-for-mom, gifts-for-him, gifts-for-person-who-has-everything.
  Keep spicy finds out of gifts-for-mom.

## Advent calendar guide (added Oct 2026)
- advent-calendars.html groups its picks under H2 headings (puzzle, build, collectible, hobbies, beauty, snacks, cats, kids).
  add_finds.py appends new finds to the last group (kids), so move a new card into the right group by hand and renumber
  the "No." badges in order. Only add true advent or countdown calendars to this guide. Season: Oct 20 to Dec 5.

## SEO pass (added Nov 2026)
- add_finds.py ends by running `tools/seo_pass.py`, which rebuilds each guide's ItemList (with product
  links and images), breadcrumbs, share tags and related-guides line, and writes sitemap.xml with lastmod dates.
  It is safe to run any number of times. Don't hand-edit those parts of the pages; edit seo_pass.py instead.
- When you add a new guide: add its slug to ANCHOR and RELATED in seo_pass.py, then run
  `python3 tools/seo_pass.py --og` (after `npm install` in pinkit/) to render its 1200x630 share image into assets/og/.

## Homepage and guide tiles (added Nov 2026)
- seo_pass.py rebuilds the gift guide tile blocks on the homepage, the quiz page and every guide's
  "More gift guides" section from TILES and TILE_GROUPS (groups: For the holidays, By person, By budget, By vibe).
  Pick counts come from each guide page. A new guide needs a TILES row and a spot in TILE_GROUPS.
- TILE_MONTHS hides seasonal tiles out of season: the Halloween tile only shows in September and October.
  The guide page itself stays live and in the sitemap.
- The homepage's static grid holds only the first 24 cards; app.js renders from catalog.js and shows
  24 more per "Show more" click. Search and mood filters cover the full catalog. The "N finds" count
  comes from the active products in catalog.js.
- Every page gets a phone-only quick menu (Gift guides, Home decor, Gift quiz, My designs, Browse) under the header.

## Home decor section (added Nov 2026)
- home-decor.html is the site's Home decor section: every decor find sorted onto one room shelf, with a sticky
  room chip bar. It is linked from the main menu, the phone quick menu and the homepage "Home decor, by room" tiles.
- The shelves live in tools/home-decor.json. Room slugs: walls (wall art and signs), lights (lamps and neon),
  living (rugs, clocks, bookends, sculptures, coasters), cozy (pillows and throws), kitchen (towels, oven mitts,
  spoon rests, magnets, kitchen art), bathroom, plants (planters, vases, faux flowers, sun catchers, garden), candles.
- When a new find is home decor, give it a "room" field with one of those slugs. Decor finds usually also go in the
  dopamine-decor guide (and funny-throw-pillows for pillows). Kitchen gadgets and tools are not decor: leave
  "room" off for those. Desk toys, wearables and plush toys stay off the shelves too.
- add_finds.py appends the find to its room and runs tools/build_decor.py, which rebuilds the page, the chip counts
  and the homepage tiles (the first three finds of each room are the tile photos). To move or reorder items, edit
  tools/home-decor.json and run `python3 tools/build_decor.py && python3 tools/seo_pass.py`.

## Hiding sold out finds (added Dec 2026)
- `python3 tools/hide_finds.py hide <id> ...` takes a find off every page; `show <id> ...` puts it back. Hidden finds are kept in
  tools/hidden-finds.json. When a wish list check shows a price again for one of those, run `show` on it.
