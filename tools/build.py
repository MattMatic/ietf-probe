#!/usr/bin/env python3
"""Inline harfbuzzjs (+wasm), the probe font and probe map into ONE file: index.html. Run `npm install` first."""
import base64, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)
d = J('node_modules', 'harfbuzzjs', 'dist') + os.sep
lib = open(d+'index.mjs', encoding='utf8').read()
em = open(d+'harfbuzz.js', encoding='utf8').read().replace('export default createHarfBuzz;', '')
imp = 'import createHarfBuzz from "./harfbuzz.js";'
assert lib.startswith(imp), 'harfbuzzjs layout changed'
lib = em + '\n' + lib[len(imp):]
assert 'init(await createHarfBuzz());' in lib
lib = lib.replace('init(await createHarfBuzz());', 'init(await createHarfBuzz({wasmBinary:wasmBytes}));')
lib = re.sub(r'\nexport \{[^}]*\};?\s*$', '\nwindow.__hb={otTagsFromScriptAndLanguage,otTagToLanguage,otTagsToScriptAndLanguage,versionString,version,Blob,Face};window.dispatchEvent(new Event("hb-ready"));\n', lib)
assert 'window.__hb' in lib
lib = lib.replace('</script', '<\\/script')
b64 = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
html = open(J('src', 'template.html'), encoding='utf8').read()
html = html.replace('__FONT_B64__', b64(J('data', 'LangProbe.ttf'))).replace('__WASM_B64__', b64(d+'harfbuzz.wasm'))
html = html.replace('__PROBE_JSON__', open(J('data', 'probe-map.json')).read().replace('</', '<\\/'))
html = html.replace('__APP_JS__', open(J('src', 'app.js'), encoding='utf8').read()).replace('__HB_MODULE__', lib)
open(J('index.html'), 'w', encoding='utf8').write(html)
print('index.html', len(html), 'bytes')
