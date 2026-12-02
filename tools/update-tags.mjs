#!/usr/bin/env node
// Refresh data/tags.json (the OpenType language-system tags to probe).
//   node tools/update-tags.mjs            fetch registry from learn.microsoft.com + HarfBuzz tables from GitHub
//   node tools/update-tags.mjs --offline  re-parse the committed snapshots only (no network)
// Sources:  OpenType registry page (authoritative list), plus any tag HarfBuzz can emit (union).
// Then run:  python tools/gen_probe_font.py && node tools/gen_tests.mjs && node tools/selftest.mjs && python tools/build.py
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const offline = process.argv.includes("--offline");
const MS = "https://learn.microsoft.com/en-us/typography/opentype/spec/languagetags";
const HB = "https://raw.githubusercontent.com/harfbuzz/harfbuzz/main/src/";
const read = (f) => fs.readFileSync(path.join(DATA, f), "utf8");

async function get(url, snapshot) {
  if (offline) return read(snapshot);
  try {
    const r = await fetch(url); if (!r.ok) throw new Error(r.status);
    const t = await r.text(); fs.writeFileSync(path.join(DATA, snapshot), t); return t;
  } catch (e) {
    console.warn(`! could not fetch ${url} (${e.message}); using committed ${snapshot}`);
    return read(snapshot);
  }
}
const html = await get(MS, "languagetags.snapshot.html");
const hbTable = await get(HB + "hb-ot-tag-table.hh", "hb-ot-tag-table.hh");
const hbCc = await get(HB + "hb-ot-tag.cc", "hb-ot-tag.cc");

// registry: second <td> of each row holds 'XXX '
const reg = new Set();
for (const row of html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
  const tds = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());
  if (tds.length >= 2) { const m = tds[1].match(/'([A-Za-z0-9 ]{4})'/) || tds[1].match(/\b([A-Z0-9]{3,4})\b/); if (m) reg.add(m[1].trim()); }
}
// tags HarfBuzz can emit (uppercase 3-4 char codes)
const hb = new Set();
for (const m of (hbTable + hbCc).matchAll(/HB_TAG\s*\('(.)','(.)','(.)','(.)'\)/g)) {
  const s = m.slice(1).join("");
  if (/^[A-Z0-9]{3,4} ?$/.test(s) && s.trim() !== "DFLT") hb.add(s.trim());
}
const old = fs.existsSync(path.join(DATA, "tags.json")) ? new Set(JSON.parse(read("tags.json"))) : new Set();
const all = [...new Set([...reg, ...hb])].sort();
if (reg.size < 600) { console.error(`Registry parse found only ${reg.size} tags: page layout probably changed. Not writing.`); process.exit(1); }
fs.writeFileSync(path.join(DATA, "tags.json"), JSON.stringify(all));
const upd = (html.match(/name="updated_at" content="([^"]+)"/) || [])[1];
const fileDate = (hbTable.match(/File-Date: (\S+)/) || [])[1];
fs.writeFileSync(path.join(DATA, "sources.json"), JSON.stringify({ registryUpdatedAt: upd, hbIanaFileDate: fileDate, registryTags: reg.size, hbOnly: [...hb].filter((t) => !reg.has(t)), fetched: offline ? "offline" : new Date().toISOString() }, null, 1));
console.log(`registry ${reg.size} (page updated ${upd}), HarfBuzz-only ${[...hb].filter((t) => !reg.has(t)).join(",") || "none"}, total ${all.length}`);
console.log("added:", all.filter((t) => !old.has(t)).join(" ") || "none", "| removed:", [...old].filter((t) => !all.includes(t)).join(" ") || "none");
