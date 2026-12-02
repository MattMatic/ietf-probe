// Adds "tests" (BCP 47 tag + likely script) to data/probe-map.json. Run after gen_probe_font.py.
import * as hb from "harfbuzzjs";
import fs from "fs";
import { fileURLToPath } from "url";
import path from "path";
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const mapFile = path.join(DATA, "probe-map.json");
const map = JSON.parse(fs.readFileSync(mapFile));
const src = fs.readFileSync(path.join(DATA, "hb-ot-tag-table.hh"), "utf8");
const codes = new Set();
for (const m of src.matchAll(/HB_TAG\('([a-z])','([a-z])','([a-z ])','( |[a-z])'\)/g)) { const c = m.slice(1).join("").trim(); if (c.length >= 2 && c.length <= 3) codes.add(c); }
for (const t of map.tags) { const l = hb.otTagToLanguage(t.padEnd(4)); if (l && l !== "und") codes.add(l); }
const extra = ["mk-MK","sr-Cyrl","sr-Latn","sr-Cyrl-RS","bg-BG","rom-Cyrl","rmy-Cyrl","rmy-Latn","rom-Latn","ro-MD","mo","mol","zh-Hant-HK","zh-Hant-TW","zh-Hans-CN","zh-Hant-MO","pa-Arab","az-Cyrl","az-Arab","uz-Cyrl","kk-Arab","mn-Cyrl","mn-Mong","ku-Arab","ku-Latn","tg-Cyrl","ky-Cyrl","tt-Cyrl","ba-Cyrl","cv-Cyrl","sah-Cyrl","krc-Cyrl","av-Cyrl","ce-Cyrl","ab-Cyrl","os-Cyrl","yi-Hebr","lad-Hebr","ar-EG","fa-AF","prs","ur-IN","sd-Deva","ks-Deva","ne-NP","mr-IN","hi-Latn","tr-TR","ro-RO","pl-PL","vi-VN","lt-LT","lv-LV","nl-NL","ca-ES","sv-FI"];
extra.forEach((c) => codes.add(c));
const known = new Set(Object.keys(map.scripts));
// Intl.Locale reports composite/variant script codes that the probe font does not have; map them to the probed one
const ALIAS = { Hans: "Hani", Hant: "Hani", Hanb: "Hani", Jpan: "Hani", Kore: "Hang", Hira: "Kana", Hrkt: "Kana" };
map.tests = [...codes].sort().map((tag) => { let s = "Latn"; try { let x = new Intl.Locale(tag).maximize().script; x = ALIAS[x] || x; if (x && known.has(x)) s = x; } catch (e) {} return { tag, script: s }; });
fs.writeFileSync(mapFile, JSON.stringify(map));
console.log("tests", map.tests.length);
