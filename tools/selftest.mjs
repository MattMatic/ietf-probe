// Checks the probe font against harfbuzzjs: for each (script, language) the probe's chosen tag must equal
// otTagsFromScriptAndLanguage()[0]. (Round-trip rows for ambiguous OT tags are informational only.)
import * as hb from "harfbuzzjs";
import fs from "fs";
import { fileURLToPath } from "url";
import path from "path";
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const map = JSON.parse(fs.readFileSync(path.join(DATA, "probe-map.json")));
const face = new hb.Face(new hb.Blob(fs.readFileSync(path.join(DATA, "LangProbe.ttf"))));
const font = new hb.Font(face);
const names = Object.keys(map.scripts);
const cm = new Map(names.map((k, i) => [map.scripts[k].char, 1 + i]));
const ff = new hb.FontFuncs(); ff.setNominalGlyphFunc((f, u) => cm.get(u)); ff.setGlyphHAdvanceFunc(() => 500); font.setFuncs(ff);
function probe(script, lang) {
  const buf = new hb.Buffer(); buf.addText(String.fromCodePoint(map.scripts[script].char));
  buf.setScript(script); buf.setLanguage(lang);
  buf.setDirection(["Arab", "Hebr", "Syrc", "Nkoo"].includes(script) ? hb.Direction.RTL : hb.Direction.LTR);
  hb.shape(font, buf);
  const nm = map.glyphOrder[buf.getGlyphInfos()[0].codepoint];
  return nm.startsWith("T_") ? nm.slice(2) : null;
}
let bad = 0, n = 0;
for (const t of map.tests) {
  const exp = hb.otTagsFromScriptAndLanguage(t.script, t.tag).languageTags.map((x) => x.trim());
  const got = probe(t.script, t.tag); n++;
  if (exp.length ? exp[0] !== got : got !== null) { bad++; if (bad < 20) console.log("MISMATCH", t, exp, got); }
}
console.log("checked", n, "mismatches", bad);
process.exit(bad ? 1 : 0);
