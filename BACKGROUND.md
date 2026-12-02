# IETF (BCP 47) to OpenType language-system tag: HarfBuzz vs Core Text (2026-12-02)

Repo folder: `D:\Matt\github\MattMatic\ietf-probe` (to be served from github.io; entry point `index.html`).

## Findings
* **HarfBuzz**: mapping is generated (`src/gen-tag-table.py`) from the OpenType language-system registry plus the IANA subtag registry, with manual edits; output is `hb-ot-tag-table.hh`. Macrolanguage rule: if an OT tag maps to a macrolanguage, every member language maps to it unless it has its own tag. A BCP 47 tag can yield an ordered list (max 3); the first one the font has wins. Tags with no BCP 47 equivalent are represented as `xx-x-hbot-<hex OT tag>`. Exposed in harfbuzzjs 1.6.4 as `otTagsFromScriptAndLanguage(script, lang)` (exact, no reimplementation needed).
* **Apple / Core Text**: no published mapping and no public API that returns the OT tag it chose. WebKit passes the HTML lang through `kCTLanguageAttributeName`. A TypeDrawers thread (Dec 2021, FB9809046) reported `ark` (Arikapu) being treated as OT `ARK` and `rki` (Rakhine) not mapping to `ARK`. **Measured on macOS 27.2.1 (see Results): that bug no longer reproduces.**
* Examples from HarfBuzz: `mk`->MKD, `sr`/`cnr`->SRB, `bg`->BGR, `ro`->ROM, **`rom` (Romani)->ROY** (ROM is Romanian), `rmy`->[RMY, ROY], `ko`->[KOR, KOH], `krc`->[KAR, BAL].
* OT registry snapshot used: page updated 2024-12-06, 680 tags (cross-checked from two independent copies). HarfBuzz also emits CHN and KHN (not in the registry). 682 probed. HarfBuzz's table header: IANA File-Date 2026-09-17.

## Results: Core Text, macOS 27.2.1 (Build 26B131, arm64), 1562 tests
Run twice on 2026-12-02 (12:55 and 13:00 UTC); the second run used the Han-script fix (Han tests probed with a Han character, `ko` with Hangul). **No result changed between the runs (0 of 1562)**, so the numbers below hold for both. Compared with `otTagsFromScriptAndLanguage` (HarfBuzz 1.6.4 table). One tag per test is observed for Core Text (no fallback candidates visible).
* **1116 same first candidate (71%)**, 25 Core Text picks a later HarfBuzz candidate, 8 differ, **251 Core Text selects nothing where HarfBuzz has a tag**, 13 Core Text selects a tag HarfBuzz does not map, 149 neither.
* **Headline cases agree**: mk->MKD, sr/sr-Cyrl/sr-Latn/cnr->SRB, bg->BGR, ru, uk, be, ro->ROM, mo/mol->MOL, tr, az, crh, ba, cv, kk, ky, tt, mn, tg, zh->ZHS, zh-Hant-HK->ZHH, yue->ZHH, ja->JAN, ko->KOR, rki->ARK, ur, fa, ar, hi, mr, ne, nl, ca, pl, vi, lt, lv, hr, sq.
* **Core Text canonicalises first** (the `canonical` field): rmy->rom, tl->fil, als->sq, ayr->ay, azj->az, arb->ar, cmn->zh, bxk->luy, bxr->bua, no->nb, iw->he, ji->yi. The tag then comes from the canonical form.
* **Romani**: rom, rom-Cyrl, rom-Latn -> ROY on both. `rmy` (Vlax) -> ROY on Core Text (HarfBuzz tries RMY first, then ROY): a font with an `RMY` language system but no `ROY` works in HarfBuzz only. rmc, rmf, rml, rmn, rmo, rmw -> nothing on Core Text (HarfBuzz: ROY).
* **Moldova**: `ro-MD` -> ROM on Core Text (HarfBuzz: MOL then ROM). Use `mo`/`mol` for MOL.
* **Tagalog**: `tl` -> PIL (Filipino) on Core Text, TGL on HarfBuzz. **Bosnian**: `bs` -> nothing (HarfBuzz BOS); `sh` -> SRB (HarfBuzz BOS/HRV/SRB, so a later candidate).
* **Chinese varieties** gan, hak, hsn, nan -> ZHT on Core Text, ZHS on HarfBuzz (confirmed with the Han probe character). Other Chinese varieties (cdo, cjy, cnp, csp, czh, hnm, luh, sjc) and the Zhuang group (zch, zeh, zgb, zgm, zgn, zhd, zlj, zln, zlq, zqe, zyg, zyn, zzj) -> nothing on Core Text.
* **Macrolanguage members are not expanded by Core Text**: 250 three-letter codes give nothing, e.g. 28 Malay-family (HB: MLY), 22 Arabic dialects such as acm, aao (ARA), 20 Hmong (HMN), ~36 Quechua (QUZ/QWH/QVI), 15 Zhuang (ZHA), 13 Luhya (LUH), 11 Malagasy (MLG), 11 Chinese varieties (ZHS), 6 Fula (FUL), 6 Ojibwa-family. Some Arabic dialects (arq, ars, ary, arz) do map to ARA.
* **Core Text understands the HarfBuzz private-use form**: `xx-x-hbot-<hex of OT tag>` returned that OT tag in 205 cases (e.g. `ady-x-hbot-41445920`->ADY). Exceptions bcr, chn, pnb: the base language's own Core Text mapping (ATH, CPP, LAH) won. Practical consequence (inferred): `lang="bs-x-hbot-424f5320"` should request BOS in both engines; not yet tested on rendered text.
* 13 codes where Core Text selects a tag and HarfBuzz none: chg, dhv, gar, kac, khn, lah, lam, mde, mor, ngr, pal, sad, sog.
* **Script of the probe character did not matter** in this data: switching the Han/Hangul tests from the Latin probe character to Han/Hangul changed none of the results. (Only Latin vs Han/Hangul was compared; other scripts unverified.)
* Open question: whether the 2021 pass-through behaviour is gone or the codes above are explicit entries. `ark` now gives nothing, `rki` gives ARK.

## Method (deduce Apple's mapping empirically)
`data/LangProbe.ttf` (built by `tools/gen_probe_font.py`): 22 scripts (latn cyrl grek arab hebr syrc nko armn geor ethi deva beng taml mlym thai tibt mymr khmr cans hani kana hang; Indic and Myanmar also under v2 tags). For every OT language tag T there is a `locl` LangSys whose lookup replaces the script's probe character with glyph `T_<tag>`. glyph id = which tag was chosen; advance = 1000 + 10*index, so a browser reads it from a span's width (font-size 100px). Base advance 500 = no match. Swift tool (`swift/CoreTextLangProbe.swift`, compiled and run on macOS 27.2.1) shapes via CTLine with kCTLanguageAttributeName and reads glyph ids.

## Layout and tools
```
index.html   built single file (harfbuzzjs wasm + font + app inlined); font analyser, live text preview, drag-drop
src/         template.html, app.js
data/        tags.json, LangProbe.ttf, probe-map.json (generated); cached sources + sources.json (dates)
swift/       CoreTextLangProbe.swift (macOS CLI, emits same JSON incl. OS version)
tools/       update-tags.mjs, gen_probe_font.py, gen_tests.mjs, selftest.mjs, build.py
```
Validation: headless Chrome probe agrees with `otTagsFromScriptAndLanguage` on 1562/1562 tests; `tools/selftest.mjs` 0 mismatches.

## Maintenance
`npm install; node tools/update-tags.mjs; python tools/gen_probe_font.py; node tools/gen_tests.mjs; node tools/selftest.mjs; python tools/build.py`. The registry changes rarely (page last updated 2024-12-06); Apple's behaviour is the part to re-measure per OS release.

## Open items
* Scripts not in the probe font (Gujarati, Gurmukhi, Odia, Kannada, Telugu, Sinhala, Lao, Thaana, Mongolian, ...) are probed with the Latin character; the Han/Hangul comparison suggests this is harmless but it is unverified for those scripts.
* Run on other macOS versions and iOS (Safari, page); keep one JSON per OS version.
* Probe covers `locl` only.
* Test `lang="xx-x-hbot-<hex>"` on rendered text in Safari (live text check).
* If a font must work on Core Text for rmy, ro-MD, tl, bs etc., add a LangSys with the tag Core Text actually selects (ROY, ROM, PIL, none) sharing the same lookups; for Bosnian use the x-hbot form in content.
