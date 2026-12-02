// App module. Globals provided by the page: PROBE (probe-map.json), window.__hb (harfbuzzjs subset).
const hb = window.__hb;
const $ = (id) => document.getElementById(id);
const FORMAT = 'ietf-ot-probe/1';
const SCRIPTS = Object.keys(PROBE.scripts);

// ---------- state ----------
let rows = [];            // {tag, script, hb:{scriptTags,languageTags}, here: string|null|undefined}
let imports = [];         // {label, engine, os, results: Map(key -> {ot, canonical})}
const key = (r) => r.script + '|' + r.tag;

// ---------- helpers ----------
const trim = (t) => t.trim();
function likelyScript(tag) {
  try {
    let s = new Intl.Locale(tag).maximize().script;
    s = { Hans: 'Hani', Hant: 'Hani', Hanb: 'Hani', Jpan: 'Hani', Kore: 'Hang', Hira: 'Kana', Hrkt: 'Kana' }[s] || s;
    if (s && PROBE.scripts[s]) return s;
  } catch (e) { /* invalid tag */ }
  return 'Latn';
}
function parseLines(text, defaultScript) {
  const out = [], seen = new Set();
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim();
    if (!line) continue;
    let [tag, script] = line.split('|').map(trim);
    if (!script) script = defaultScript === 'auto' ? likelyScript(tag) : defaultScript;
    if (!PROBE.scripts[script]) script = 'Latn';
    const k = script + '|' + tag;
    if (!seen.has(k)) { seen.add(k); out.push({ tag, script }); }
  }
  return out;
}
function hbMap(script, tag) {
  try { return hb.otTagsFromScriptAndLanguage(script, tag); }
  catch (e) { return { scriptTags: [], languageTags: [], error: String(e) }; }
}
const fmtTags = (a) => a.map((t) => t.trim()).join(', ');

// ---------- browser probe (measures advance width of the locl substitute) ----------
async function probeList(items) {
  const host = $('probehost');
  host.textContent = '';
  const frag = document.createDocumentFragment();
  const spans = items.map((r) => {
    const s = document.createElement('span');
    s.className = 'p';
    s.lang = r.tag;
    s.textContent = String.fromCodePoint(PROBE.scripts[r.script].char);
    frag.appendChild(s);
    return s;
  });
  host.appendChild(frag);
  await document.fonts.load('100px LangProbe', 'A');
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(r));
  const out = items.map((r, i) => {
    const w = spans[i].getBoundingClientRect().width * 10;  // font-size 100px, upem 1000 => units = px*10
    const idx = Math.round((w - PROBE.widthBase) / PROBE.widthStep);
    if (Math.abs(w - PROBE.baseWidth) < 5) return null;                              // no locl substitution
    if (idx >= 0 && idx < PROBE.tags.length && Math.abs(w - (PROBE.widthBase + idx * PROBE.widthStep)) < 3) return PROBE.tags[idx];
    return '?(' + w.toFixed(1) + ')';
  });
  host.textContent = '';
  return out;
}
async function runProbe() {
  const res = await probeList(rows);
  rows.forEach((r, i) => { r.here = res[i]; });
}

// ---------- rendering ----------
const state = { diffOnly: false, filter: '' };
function cmpClass(actual, hbTags) {
  const want = hbTags.length ? hbTags[0].trim() : null;
  if (actual === undefined) return '';
  if (actual === want) return 'ok';
  // acceptable-but-different: shaper picked a later candidate in HB's list
  if (actual && hbTags.map(trim).includes(actual)) return 'alt';
  return 'bad';
}
function render() {
  const head = $('thead');
  head.innerHTML = '<tr><th>BCP 47</th><th>Script</th><th>HarfBuzz API<br><small>script tags · language tags</small></th>' +
    '<th>This browser<br><small>probe → OT tag</small></th>' +
    imports.map((m, i) => `<th>${esc(m.label)}<br><small>${esc(m.engine)} <a href="#" data-rm="${i}">remove</a></small></th>`).join('') + '</tr>';
  const f = state.filter.toLowerCase();
  const stats = { n: 0, here: [0, 0, 0] };
  const impStats = imports.map(() => [0, 0, 0]);
  const body = [];
  for (const r of rows) {
    const hbT = r.hb.languageTags;
    const ch = cmpClass(r.here, hbT);
    const imp = imports.map((m, i) => {
      const x = m.results.get(key(r));
      const c = x ? cmpClass(x.ot, hbT) : '';
      if (c) impStats[i][c === 'ok' ? 0 : c === 'alt' ? 1 : 2]++;
      return { x, c };
    });
    if (ch) stats.here[ch === 'ok' ? 0 : ch === 'alt' ? 1 : 2]++;
    stats.n++;
    const differs = ch === 'bad' || ch === 'alt' || imp.some((p) => p.c === 'bad' || p.c === 'alt') || imports.length > 1 && new Set(imp.map((p) => p.x ? p.x.ot : 'x')).size > 1;
    if (state.diffOnly && !differs) continue;
    if (f && !(r.tag.toLowerCase().includes(f) || (r.here || '').toLowerCase().includes(f) || fmtTags(hbT).toLowerCase().includes(f))) continue;
    body.push(`<tr><td class="mono">${esc(r.tag)}</td><td>${r.script}</td>` +
      `<td class="mono">${fmtTags(r.hb.scriptTags)} · <b>${hbT.length ? fmtTags(hbT) : '—'}</b></td>` +
      `<td class="mono ${ch}">${r.here === undefined ? '' : r.here === null ? '—' : esc(r.here)}</td>` +
      imp.map((p) => `<td class="mono ${p.c}">${p.x ? (p.x.ot === null ? '—' : esc(p.x.ot)) + (p.x.canonical && p.x.canonical !== r.tag ? ` <small title="CoreText canonical identifier">[${esc(p.x.canonical)}]</small>` : '') : ''}</td>`).join('') + '</tr>');
  }
  $('tbody').innerHTML = body.join('');
  const s = (a) => `${a[0]} same · ${a[1]} later-candidate · ${a[2]} different`;
  $('stats').innerHTML = `${stats.n} tests. <b>This browser</b> vs HarfBuzz API: ${s(stats.here)}.` +
    imports.map((m, i) => ` <b>${esc(m.label)}</b>: ${s(impStats[i])}.`).join('');
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- actions ----------
async function run() {
  const defScript = $('defscript').value;
  rows = parseLines($('input').value, defScript).map((r) => ({ ...r, hb: hbMap(r.script, r.tag), here: undefined }));
  render();
  $('status').textContent = 'Probing this browser…';
  await runProbe();
  $('status').textContent = `Done. ${rows.length} tests.`;
  render();
  renderFont();
}
function envLabel() {
  return $('label').value.trim() || navigator.userAgent;
}
function exportJson() {
  const out = {
    format: FORMAT, engine: 'browser', label: envLabel(), ua: navigator.userAgent, platform: navigator.platform,
    hbVersion: hb.versionString ? hb.versionString() : undefined, date: new Date().toISOString(),
    results: rows.map((r) => ({ tag: r.tag, script: r.script, ot: r.here === undefined ? null : r.here })),
  };
  download('probe-' + envLabel().replace(/[^\w.-]+/g, '_').slice(0, 60) + '.json', JSON.stringify(out, null, 1), 'application/json');
}
function exportCsv() {
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const head = ['tag', 'script', 'hb_script_tags', 'hb_language_tags', 'this_browser', ...imports.map((m) => m.label)];
  const lines = [head.map(q).join(',')];
  for (const r of rows) {
    lines.push([r.tag, r.script, fmtTags(r.hb.scriptTags), fmtTags(r.hb.languageTags), r.here ?? '',
      ...imports.map((m) => { const x = m.results.get(key(r)); return x ? (x.ot ?? '') : ''; })].map(q).join(','));
  }
  download('ietf-ot-mapping.csv', lines.join('\n'), 'text/csv');
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
async function importFiles(files) {
  for (const f of files) {
    try {
      const j = JSON.parse(await f.text());
      if (j.format !== FORMAT) throw new Error('not an ietf-ot-probe/1 file');
      const m = new Map();
      for (const r of j.results) m.set(r.script + '|' + r.tag, { ot: r.ot === undefined ? null : r.ot, canonical: r.canonical });
      imports.push({ label: j.label || f.name, engine: j.engine || '?', os: j.os, results: m });
      // make sure all tests from the file exist as rows
      const have = new Set(rows.map(key));
      for (const r of j.results) if (!have.has(r.script + '|' + r.tag)) { rows.push({ tag: r.tag, script: r.script, hb: hbMap(r.script, r.tag), here: undefined }); have.add(r.script + '|' + r.tag); }
    } catch (e) { alert(f.name + ': ' + e.message); }
  }
  render();
  renderFont();
}

const PRESETS = {
  cyrillic: 'mk\nmk-MK\nsr\nsr-Cyrl\nsr-Latn|Latn\nbg\nbg-BG\nru\nuk\nbe\ncnr|Cyrl\nrom|Cyrl\nrom-Cyrl\nrmy|Cyrl\nrmy-Cyrl\nba|Cyrl\ncv|Cyrl\nkk|Cyrl\nky|Cyrl\ntt|Cyrl\nsah|Cyrl\nmn|Cyrl\ntg|Cyrl\nab|Cyrl\nce|Cyrl\nos|Cyrl\nav|Cyrl\nkrc|Cyrl',
  romani: 'ro|Latn\nro-RO|Latn\nro-MD|Latn\nmo|Latn\nmol|Latn\nrom|Latn\nrom|Cyrl\nrmy|Latn\nrmy|Cyrl\nrmn|Latn\nrmo|Latn\nrmc|Latn\nrml|Latn\nrmf|Latn\nrmw|Latn\nrmy-Cyrl|Cyrl',
  chinese: 'zh|Hani\nzh-Hans|Hani\nzh-Hant|Hani\nzh-CN|Hani\nzh-TW|Hani\nzh-HK|Hani\nzh-MO|Hani\nzh-Hant-HK|Hani\nzh-Hant-TW|Hani\nzh-Hans-SG|Hani\nyue|Hani\nja|Hani\nko|Hani\nko|Hang',
  ot: null, // filled below
};
PRESETS.ot = () => PROBE.tests.map((t) => t.tag + '|' + t.script).join('\n');


// ---------- font analyser: which script/language systems does the font have, and who reaches them? ----------
let lastReach = new Map();
let userFace = null;
let font = null;   // {name, byScript: Map(scriptTag -> {langs:Set, GSUB:{langs:Map(tag->Set(features)), dflt:Set}|null, GPOS:...})}
function readFont(buf, name) {
  const face = new hb.Face(new hb.Blob(buf));
  const byScript = new Map();
  for (const table of ['GSUB', 'GPOS']) {
    let scripts = [];
    try { scripts = face.getTableScriptTags(table); } catch (e) { /* table absent */ }
    scripts.forEach((st, i) => {
      const tag = trim(st);
      let e = byScript.get(tag);
      if (!e) { e = { langs: new Set(), GSUB: null, GPOS: null }; byScript.set(tag, e); }
      const ls = new Map();
      face.getScriptLanguageTags(table, i).forEach((l, j) => {
        const lt = trim(l);
        ls.set(lt, new Set(face.getLanguageFeatureTags(table, i, j).map(trim)));
        e.langs.add(lt);
      });
      let dflt = null;
      try { dflt = new Set(face.getLanguageFeatureTags(table, i, 0xFFFF).map(trim)); } catch (err) { /* none */ }
      e[table] = { langs: ls, dflt };
    });
  }
  return { name, byScript };
}
function fontScriptFor(row) {
  for (const s of row.hb.scriptTags) if (font.byScript.has(trim(s))) return trim(s);
  return null;
}
// what each platform wants for a row, and what it gets from this font
function platforms() {
  return [{ id: 'hb', label: 'HarfBuzz API' }, { id: 'here', label: 'This browser' }, ...imports.map((m, i) => ({ id: 'imp' + i, label: m.label }))];
}
function wanted(row, pid) {
  if (pid === 'hb') return row.hb.languageTags.map(trim);
  if (pid === 'here') return row.here ? [row.here] : [];
  const x = imports[+pid.slice(3)].results.get(key(row));
  return x && x.ot ? [x.ot] : [];
}
function renderFont() {
  const out = $('fontreport');
  if (!font) { out.innerHTML = ''; return; }
  const P = platforms();
  const reach = new Map();        // script|lang -> pid -> [tags]
  const fall = new Map(P.map((p) => [p.id, []]));
  const inFont = new Map(P.map((p) => [p.id, 0]));
  const noTag = new Map(P.map((p) => [p.id, 0]));
  let considered = 0;
  for (const r of rows) {
    const sc = fontScriptFor(r);
    if (!sc) continue;
    considered++;
    const langs = font.byScript.get(sc).langs;
    for (const p of P) {
      const w = wanted(r, p.id);
      if (p.id !== 'hb' && p.id !== 'here' && !imports[+p.id.slice(3)].results.has(key(r))) continue;
      if (p.id === 'here' && r.here === undefined) continue;
      if (!w.length) { noTag.set(p.id, noTag.get(p.id) + 1); continue; }
      const got = w.find((t) => langs.has(t));
      if (got) {
        inFont.set(p.id, inFont.get(p.id) + 1);
        const k = sc + '|' + got; if (!reach.has(k)) reach.set(k, new Map());
        const m = reach.get(k); if (!m.has(p.id)) m.set(p.id, []); m.get(p.id).push(r.tag);
      } else fall.get(p.id).push(`${r.tag} (${r.script}) → ${w[0]}`);
    }
  }
  const sample = (a) => esc(a.slice(0, 60).join(', ') + (a.length > 60 ? ` … +${a.length - 60}` : ''));
  let h = `<h3>${esc(font.name)}</h3>`;
  h += `<div class="mut">${font.byScript.size} script tag(s). ${considered} of ${rows.length} tests use a script this font has (testing the full list gives the most complete picture; narrow it to your target languages for a focused view).</div>`;
  h += '<table><thead><tr><th>Script</th><th>Lang. system</th><th>Features<br><small>GSUB / GPOS</small></th><th>Missing vs. default</th>' +
    P.map((p) => `<th>${esc(p.label)}<br><small>tests reaching it</small></th>`).join('') + '</tr></thead><tbody>';
  for (const [sc, e] of [...font.byScript].sort((a, b) => a[0].localeCompare(b[0]))) {
    const nodef = ['GSUB', 'GPOS'].filter((t) => e[t] && !(e[t].dflt && e[t].dflt.size));
    h += `<tr class="scr"><td class="mono"><b>${esc(sc)}</b></td><td colspan="${3 + P.length}">${[...e.langs].length} language system(s)` +
      (nodef.length ? ` <span class="warnb">no default language system in ${nodef.join(', ')}</span>` : '') + '</td></tr>';
    for (const lt of [...e.langs].sort()) {
      const g = e.GSUB && e.GSUB.langs.get(lt), o = e.GPOS && e.GPOS.langs.get(lt);
      const miss = [];
      if (g && e.GSUB.dflt) for (const f of e.GSUB.dflt) if (!g.has(f)) miss.push('GSUB:' + f);
      if (o && e.GPOS.dflt) for (const f of e.GPOS.dflt) if (!o.has(f)) miss.push('GPOS:' + f);
      const k = sc + '|' + lt, m = reach.get(k) || new Map();
      const hbN = (m.get('hb') || []).length;
      const cells = P.map((p) => {
        const a = m.get(p.id) || [];
        const cls = a.length ? 'ok' : (hbN ? 'bad' : '');
        return `<td class="${cls}" title="${sample(a)}">${a.length}</td>`;
      }).join('');
      const dead = P.every((p) => !(m.get(p.id) || []).length);
      h += `<tr><td></td><td class="mono">${esc(lt)}${dead ? ' <span class="warnb" title="No test in the current list selects this tag on any platform (HarfBuzz can still reach it through a private-use xx-x-hbot-… tag)">unreached</span>' : ''}</td>` +
        `<td class="mono"><small>${g ? [...g].join(' ') : '—'}<br>${o ? [...o].join(' ') : '—'}</small></td>` +
        `<td class="mono">${miss.length ? `<span class="warnb" title="Language systems do not inherit the default's features. Features missing here are not applied for this language.">${esc(miss.join(' '))}</span>` : ''}</td>${cells}</tr>`;
    }
  }
  h += '</tbody></table>';
  h += '<h4>Fall-through to the default language system</h4><div class="mut">The platform selects an OpenType language tag that this font does not have for that script, so the default glyph forms and positioning are used.</div>';
  for (const p of P) {
    const a = fall.get(p.id);
    h += `<details><summary><b>${esc(p.label)}</b>: ${inFont.get(p.id)} reach a language system in the font, ${a.length} fall through, ${noTag.get(p.id)} have no OpenType tag</summary><div class="mono small">${esc(a.slice(0, 400).join('\n')).replace(/\n/g, '<br>')}${a.length > 400 ? `<br>… +${a.length - 400} more (export the CSV for the full table)` : ''}</div></details>`;
  }
  out.innerHTML = h;
  lastReach = reach;
}
async function loadFontFile(f) {
  try {
    const buf = new Uint8Array(await f.arrayBuffer());
    font = readFont(buf, f.name);
    renderFont();
    await installPreviewFont(buf);
    $('preview').hidden = false;
    renderPreview();
  } catch (e) { font = null; $('fontreport').innerHTML = `<div class="warnb">Could not read ${esc(f.name)}: ${esc(e.message)}</div>`; }
}

// drag & drop of a font onto the font card; stray drops elsewhere must not navigate away from the page
function setupDrop() {
  const card = $('fontcard');
  const hasFiles = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  let depth = 0;
  card.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; card.classList.add('drag'); });
  card.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  card.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) card.classList.remove('drag'); });
  card.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; card.classList.remove('drag');
    const f = [...e.dataTransfer.files].find((x) => /\.(ttf|otf|ttc)$/i.test(x.name)) || e.dataTransfer.files[0];
    if (f) loadFontFile(f);
  });
  for (const ev of ['dragover', 'drop']) window.addEventListener(ev, (e) => { if (hasFiles(e) && !card.contains(e.target)) e.preventDefault(); });
}

// ---------- live preview with the loaded font ----------
const SC_NAMES = { Latn: 'Latin', Cyrl: 'Cyrillic', Grek: 'Greek', Arab: 'Arabic', Hebr: 'Hebrew', Syrc: 'Syriac', Nkoo: 'Nko', Armn: 'Armenian', Geor: 'Georgian', Ethi: 'Ethiopic', Deva: 'Devanagari', Beng: 'Bengali', Taml: 'Tamil', Mlym: 'Malayalam', Thai: 'Thai', Tibt: 'Tibetan', Mymr: 'Myanmar', Khmr: 'Khmer', Cans: 'Canadian_Aboriginal', Hani: 'Han', Kana: 'Katakana', Hang: 'Hangul' };
const SAMPLES = {
  Cyrl: 'Бб Гг Дд Лл Пп Тт Цц Шш Щщ Юю Ии Кк Жж Зз',
  Latn: 'ĳ ȷ ı İ ș ț ş ţ ł l·l ń ŉ Aa Ff ffi fi',
  Arab: 'ي ى ی ك ک ه ہ ۱۲۳ ٤٥٦ ٧٨٩',
  Deva: 'क्ष त्र ज्ञ श्र १२३ ४५६',
  Grek: 'Αα Ββ Γγ Σσς ΐ ΰ ᾳ',
  Hani: '直 骨 令 刃 門 海',
};
function detectScript(text) {
  for (const ch of text) for (const [iso, name] of Object.entries(SC_NAMES)) {
    try { if (new RegExp('\\p{Script=' + name + '}', 'u').test(ch)) return iso; } catch (e) { /* unsupported property */ }
  }
  return 'Latn';
}
async function installPreviewFont(buf) {
  if (userFace) { document.fonts.delete(userFace); userFace = null; }
  const ff = new FontFace('UserFont', buf.slice().buffer);
  await ff.load(); document.fonts.add(ff); userFace = ff;
}
function fontPick(script, cands) {   // first candidate the font has, for the font's matching script
  if (!font) return null;
  const st = hbMap(script, 'und').scriptTags.map(trim).find((t) => font.byScript.has(t));
  if (!st) return { st: null, got: null };
  const langs = font.byScript.get(st).langs;
  return { st, got: cands.find((t) => langs.has(t)) || null };
}
async function renderPreview() {
  if (!font) return;
  const text = $('ptext').value;
  const script = $('pscript').value === 'auto' ? detectScript(text) : $('pscript').value;
  const tags = $('plangs').value.split(/[\s,]+/).filter(Boolean);
  if (!tags.includes('und')) tags.unshift('und');
  const known = new Map(rows.map((r) => [r.script + '|' + r.tag, r]));
  const need = tags.map((t) => ({ tag: t, script })).filter((it) => !known.has(it.script + '|' + it.tag));
  const extra = need.length ? await probeList(need) : [];
  const xmap = new Map(need.map((it, i) => [it.tag, extra[i]]));
  const fs = parseInt($('psize').value, 10) || 40;
  const dir = ['Arab', 'Hebr', 'Syrc', 'Nkoo'].includes(script) ? 'rtl' : 'ltr';
  let h = `<div class="mut">Script used for the predictions: <b>${script}</b>. Rendered with <b>${esc(font.name)}</b> by this browser's own shaper.</div>` +
    '<table><thead><tr><th>lang</th><th>Rendered</th><th>HarfBuzz API → this font</th><th>This browser picks → this font</th>' +
    imports.map((m) => `<th>${esc(m.label)} → this font</th>`).join('') + '<th>Width vs default</th></tr></thead><tbody>';
  const widths = [];
  const spans = [];
  for (const t of tags) {
    const r = known.get(script + '|' + t);
    const hbc = (r ? r.hb : hbMap(script, t)).languageTags.map(trim);
    const here = r ? r.here : xmap.get(t);
    const fmt = (cands) => {
      if (!cands.length) return '<td class="mono"><span class="mut">no OT tag → default</span></td>';
      const p = fontPick(script, cands);
      if (p && p.got) return `<td class="mono ok"><b>${esc(p.got)}</b> <small>in font</small></td>`;
      return `<td class="mono alt">${esc(cands[0])} <small>not in font → default</small></td>`;
    };
    h += `<tr><td class="mono">${esc(t)}</td><td><span class="pv" data-i="${spans.length}" lang="${esc(t)}" dir="${dir}" style="font:${fs}px UserFont, sans-serif">${esc(text)}</span></td>` +
      (t === 'und' ? '<td colspan="' + (2 + imports.length) + '" class="mut">default: no language</td>' :
        fmt(hbc) + fmt(here ? [here] : []) + imports.map((m) => { const x = m.results.get(script + '|' + t); return x ? fmt(x.ot ? [x.ot] : []) : '<td></td>'; }).join('')) +
      `<td class="wd"></td></tr>`;
    spans.push(t);
  }
  h += '</tbody></table><div class="mut">“Width vs default” is only a hint: identical widths do not prove identical glyph shapes (e.g. Cyrillic italic-style forms). Judge by eye, comparing the rows with the <code>und</code> row.</div>';
  $('previewout').innerHTML = h;
  await document.fonts.ready;
  const els = [...document.querySelectorAll('#previewout .pv')];
  const w0 = els[0].getBoundingClientRect().width;
  els.forEach((el, i) => {
    const w = el.getBoundingClientRect().width;
    el.closest('tr').querySelector('.wd').innerHTML = i === 0 ? '—' : Math.abs(w - w0) > 0.5 ? `<b>differs</b> (${(w - w0).toFixed(1)}px)` : 'same';
  });
}
function fillPreviewLangs() {
  // BCP 47 tags that reach the font's language systems per HarfBuzz (up to 2 each), for the preview script
  const script = $('pscript').value === 'auto' ? detectScript($('ptext').value) : $('pscript').value;
  const sts = new Set(hbMap(script, 'und').scriptTags.map(trim));
  const out = [];
  for (const [k, m] of lastReach) {
    const [sc] = k.split('|');
    if (!sts.has(sc)) continue;
    const a = m.get('hb') || [];
    out.push(...a.slice(0, 2));
  }
  $('plangs').value = out.length ? out.join(' ') : 'und';
  renderPreview();
}

function init() {
  $('script-info').textContent = SCRIPTS.join(' ');
  $('defscript').innerHTML = '<option value="auto">auto (Intl.Locale likely script)</option>' + SCRIPTS.map((s) => `<option>${s}</option>`).join('');
  $('label').value = guessLabel();
  $('input').value = PRESETS.ot();
  $('run').onclick = run;
  document.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => {
    const p = PRESETS[b.dataset.preset]; $('input').value = typeof p === 'function' ? p() : p; $('defscript').value = 'auto'; run();
  }));
  $('fontfile').onchange = (e) => e.target.files[0] && loadFontFile(e.target.files[0]);
  $('pscript').innerHTML = '<option value="auto">auto</option>' + SCRIPTS.map((x) => `<option>${x}</option>`).join('');
  $('ptext').value = SAMPLES.Cyrl; $('plangs').value = 'mk sr bg ru ro';
  document.querySelectorAll('[data-sample]').forEach((b) => (b.onclick = () => { $('ptext').value = SAMPLES[b.dataset.sample]; $('pscript').value = 'auto'; renderPreview(); }));
  $('prun').onclick = renderPreview; $('pfill').onclick = fillPreviewLangs;
  $('psize').oninput = renderPreview;
  setupDrop();
  $('fontclear').onclick = () => { font = null; $('fontfile').value = ''; renderFont(); $('preview').hidden = true; };
  $('export').onclick = exportJson; $('csv').onclick = exportCsv;
  $('import').onchange = (e) => importFiles([...e.target.files]);
  $('diffonly').onchange = (e) => { state.diffOnly = e.target.checked; render(); };
  $('filter').oninput = (e) => { state.filter = e.target.value; render(); };
  $('tags').onclick = () => download('tests.txt', PROBE.tests.map((t) => t.tag + '|' + t.script).join('\n'), 'text/plain');
  $('thead').onclick = (e) => { const i = e.target.dataset && e.target.dataset.rm; if (i !== undefined) { e.preventDefault(); imports.splice(+i, 1); render(); renderFont(); } };
  $('hbver').textContent = hb.versionString ? 'harfbuzzjs ' + hb.versionString() : 'harfbuzzjs';
  $('nprobe').textContent = PROBE.tags.length + ' OpenType language tags × ' + SCRIPTS.length + ' scripts';
  run();
}
function guessLabel() {
  const ua = navigator.userAgent;
  let m;
  if ((m = ua.match(/Version\/([\d.]+).*Safari/)) && !/Chrome|Chromium|Edg/.test(ua)) return 'Safari ' + m[1] + ' — enter OS version, e.g. macOS 15.1 / iOS 18.1';
  if ((m = ua.match(/Edg\/([\d.]+)/))) return 'Edge ' + m[1];
  if ((m = ua.match(/Chrome\/([\d.]+)/))) return 'Chrome ' + m[1];
  if ((m = ua.match(/Firefox\/([\d.]+)/))) return 'Firefox ' + m[1];
  return ua;
}
init();
