# IETF → OpenType language tag probe

Two builds of the same app (everything runs in your browser; nothing is uploaded):

* **`index.html` + `assets/`**: the hosted version (GitHub Pages). A small page that loads the HarfBuzz wasm, probe font, probe map and app as separate files. Needs http(s); browsers block these loads from `file://`, and the page says so if you try.
* **`ietf-probe-standalone.html`**: one self-contained file (wasm, font, probe map and app inlined, about 900 KB). Works from `file://`, AirDrop or email with no server, so it is the easy way to get the tool onto an iPhone or a locked-down machine.

It answers two questions:

1. **For an HTML/BCP 47 `lang` value, which OpenType language-system tag does each shaper select?** (HarfBuzz vs Apple Core Text, per OS version.)
2. **For my font, which script/language systems does it have, who reaches them, and what falls through to the default?**

## Using the page

* The test list defaults to **all** known tags (about 1,560: every ISO 639 code HarfBuzz knows, the registry round-trip, plus extras such as `sr-Cyrl`, `rom-Cyrl`, `zh-Hant-HK`). Edit the box (`tag` or `tag|Script`), or use a preset.
* **HarfBuzz API** column: exact `hb_ot_tags_from_script_and_language` (harfbuzzjs). Bold = first candidate. HarfBuzz may return several candidates, e.g. `rmy` gives `RMY, ROY`, and the first one the font contains wins.
* **This browser** column: what the browser's own shaper really selected. Safari/iOS uses Core Text; Chrome, Edge and Firefox use HarfBuzz.
* **Export** this browser's result as JSON, **import** results from other devices/OS versions (Swift tool, or this page on another device) to compare columns side by side. Type the OS version into the label first; Safari freezes it in the user-agent.
* Colours: green = same as the HarfBuzz API's first candidate; amber = a later candidate was chosen; red = different or none.
* **"—"** = no OpenType language tag was selected, so the script's default language system is used. In the HarfBuzz column the registry has no tag for that BCP 47 code; in a platform column the `locl` rule did not fire (the engine mapped it to nothing, or ignored the language).

### Analyse a font
Drag a `.ttf`/`.otf` onto the "Analyse a font" box, or click to choose one (first face of a collection). The report lists every GSUB/GPOS script and language system with:

* its features (GSUB / GPOS);
* **Missing vs. default**: features the default language system has that this one lacks. A language system does *not* inherit the default's features, so e.g. a `SRB` system without `kern` loses kerning for Serbian;
* how many tests reach it on each platform (hover for the tag list). Red = HarfBuzz reaches it but that platform does not (typical Apple gap); **unreached** = no test in the list selects it on any platform;
* a **fall-through** list per platform: languages whose selected tag the font does not have, so they get default forms.

### Live text check
After a font is loaded, a preview renders your sample text with that font under each `lang` using **this browser's real shaper** (Safari/iOS = Core Text; Chrome/Edge/Firefox = HarfBuzz), next to the `und` (no language) row. Beside each row it shows what the HarfBuzz API and the browser probe predict, and whether that tag is in the font. Use it to confirm a probe result: if the probe says Core Text picked no tag for `mk` but the rendered row differs from `und`, the probe is missing something; if the predictions say "in font" and the glyphs still match `und`, the font's lookup is the problem. "Fill from the font's language systems" picks BCP 47 tags that reach each of the font's language systems per HarfBuzz. The "width vs default" cell is only a hint: forms such as Serbian/Macedonian Cyrillic often keep the same width, so compare the shapes by eye.

Run it with the full list for completeness, or narrow the list to your target languages.

## Core Text on macOS: the Swift tool

`swift/CoreTextLangProbe.swift` runs the same probe through Core Text directly and writes a JSON file you can import into the page. (On iPhone/iPad, skip it and open the page in Safari instead.) **Status: written but not yet compiled or run** (no Mac was available); if the compiler reports an error, fix it or send it back.

**Requirements:** a Mac with the Xcode command line tools (`xcode-select --install`; full Xcode is not needed). Check with `swiftc --version`.

**Build** (from the repository root):
```
cd swift
swiftc -O CoreTextLangProbe.swift -o ctprobe
```

**Run** (the font and map are the generated files in `data/`):
```
./ctprobe ../data/LangProbe.ttf ../data/probe-map.json > coretext-macOS-15.1.json
```
With no other options it tests the default list from `probe-map.json` (the same ~1,560 tests the page uses). Name the output after the OS version so the files are easy to tell apart in the page.

Options:

| Option | Meaning |
|---|---|
| `--list tests.txt` | Test only these tags, one per line (`tag` or `tag|Script`, `#` comments). The page's "Download full list as tests.txt" button writes a file in this format. |
| `--label "macOS 15.1 (24B83)"` | Label shown as the column heading in the page. Default: `Core Text, ` plus the OS version string. |
| `--underscore` | Pass `mk_MK`-style identifiers instead of `mk-MK`, to see whether Core Text treats the separators differently. |
| `--tag mk --script Cyrl` | Query one tag and print a readable line instead of JSON, e.g. `tag=mk script=Cyrl -> OpenType language tag: MKD [CoreText canonical: mk] Version 15.1 (Build 24B83)`. |

**Use the result:** open the page, click "Import results", and choose one or several JSON files (one per macOS version, or per `--underscore` run). Each becomes a column next to the HarfBuzz API and "This browser" columns. Imported files also feed the font analyser and the live preview predictions.

**Several macOS versions:** run the binary on each Mac (or in each macOS VM/partition). The JSON records `os`, `arch` and the date; Apple's table may differ between releases, so keep one file per version.

**Troubleshooting**

* `cannot load font`: check the path to `LangProbe.ttf` (run from `swift/` as above, or give absolute paths).
* *"cannot be opened because the developer cannot be verified"*: the binary was copied from another machine. Build it locally, or run `xattr -d com.apple.quarantine ctprobe`.
* Every `ot` is `null`: Core Text applied no language-specific `locl` for any tag. Confirm with the page in Safari on the same Mac before assuming the tool is wrong.
* Running without compiling (`swift CoreTextLangProbe.swift -- <args>`) also works but is slow to start; prefer `swiftc`.

## How the font probe works

Core Text has no API that says "which OpenType language tag did I pick", and there is no published mapping. So the page makes the shaper reveal it.

`data/LangProbe.ttf` (built by `tools/gen_probe_font.py`) is a font with no outlines whose only behaviour is GSUB `locl`:

* One probe character per script (22 scripts: Latin, Cyrillic, Greek, Arabic, Hebrew, Indic, Thai, Myanmar, CJK, …); each script is declared under all the tags engines may ask for (e.g. `dev2` and `deva`, `mym2` and `mymr`).
* For **every** OpenType language tag T (682: the registry's 680 plus two that HarfBuzz emits) there is a language system `(script, T)` containing a single-substitution lookup that replaces the probe character with a glyph named `T_<tag>`.
* Glyph `T_<tag>` has a unique advance width: `1000 + 10 × index(T)` units (upem 1000). The unsubstituted base glyph is 500.

Shaping one probe character with `lang="mk"` therefore yields exactly one glyph, and **which glyph it is = which OpenType language tag the shaper selected**. If the engine selects no tag, the base glyph remains ("—").

How it is read:

* **Browser page**: a `<span lang="…">` with the probe character is laid out at `font-size: 100px`; its width in px × 10 equals the advance in units, which decodes to the tag. (10 units = 1 px, so it survives engines that round advances.)
* **Swift tool (`swift/CoreTextLangProbe.swift`)**: shapes with `CTLine`, passing the tag as `kCTLanguageAttributeName` (the attribute WebKit sets from `lang`), and reads the glyph ID, which maps to the tag through `data/probe-map.json`. It also records the OS version and Core Text's canonical form of the identifier. *Untested at time of writing (no Mac available).*

`data/probe-map.json` holds the tag list, glyph order, probe characters and the default test list. `tools/selftest.mjs` shapes the same probe font with harfbuzzjs and checks the chosen tag equals `otTagsFromScriptAndLanguage()[0]` for every test (0 mismatches on 1,562), and the page's in-browser measurement agrees on Chrome. So differences seen in Safari are Core Text's.

**Limits**: only `locl` is tested (other language-sensitive features are not); only the probed scripts; Apple's AAT `ltag` route for `morx` fonts is a different mechanism; DirectWrite is not covered.

## Layout
```
index.html            built output: hosted page (GitHub Pages serves this)
assets/               built output: hb.js (harfbuzzjs), harfbuzz.wasm, app.js, LangProbe.ttf, probe-map.json
ietf-probe-standalone.html   built output: the same app as ONE file, works from file://
src/                  template.html, app.js  (edit these)
data/                 tags.json (tags probed), LangProbe.ttf + probe-map.json (generated),
                      languagetags.snapshot.html + hb-ot-tag*.{hh,cc} (cached sources), sources.json (their dates)
swift/                CoreTextLangProbe.swift
tools/                update-tags.mjs, gen_probe_font.py, gen_tests.mjs, selftest.mjs, build.py
```

## Keeping the tag list current
```
npm install                       # harfbuzzjs 1.6.4 (bump to pick up newer HarfBuzz tables)
node tools/update-tags.mjs        # refetch OT registry + HarfBuzz tables; prints tags added/removed
pip install fonttools             # once
python tools/gen_probe_font.py    # regenerate LangProbe.ttf + probe-map.json (~2 s)
node tools/gen_tests.mjs          # regenerate the default test list
node tools/selftest.mjs           # probe font vs harfbuzzjs; must report 0 mismatches
python tools/build.py             # writes index.html + assets/ and ietf-probe-standalone.html
```
`update-tags.mjs --offline` re-parses the cached snapshots. It refuses to write if the registry page parses to fewer than 600 tags (layout change). The registry changes rarely; Apple's behaviour is the part to re-measure per OS release.

## Build notes
`tools/build.py` runs the harfbuzzjs module and `src/app.js` through esbuild (`--target=safari15`), because harfbuzzjs 1.6.4 uses class static blocks (Safari 16.4+) that Safari 15 cannot parse. Safari 15 is the floor: the library uses top-level `await`. To test locally: `python3 -m http.server`, then open `http://localhost:8000/`.
