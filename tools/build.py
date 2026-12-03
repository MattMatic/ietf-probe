#!/usr/bin/env python3
"""Build the two flavours of the app. Run `npm install` first.

  index.html + assets/            hosted version (GitHub Pages): small page, loads wasm/font/JSON/app as separate files.
                                  Needs http(s); browsers block these loads from file://.
  ietf-probe-standalone.html      ONE self-contained file (wasm, font, probe map and app inlined). Works from file://,
                                  AirDrop, email etc. About 900 KB.
"""
import base64, os, re, shutil, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)
d = J('node_modules', 'harfbuzzjs', 'dist') + os.sep
rd = lambda p: open(p, encoding='utf8').read()
wr = lambda p, t: open(p, 'w', encoding='utf8').write(t)
b64 = lambda p: base64.b64encode(open(p, 'rb').read()).decode()

def lower(src):
    """Lower syntax newer than Safari 15 (e.g. class static blocks, Safari 16.4+) so older Safari/iOS can parse it."""
    r = subprocess.run([J('node_modules', '.bin', 'esbuild'), '--target=safari15', '--format=esm', '--log-level=warning'],
                       input=src.encode('utf8'), capture_output=True)
    assert r.returncode == 0, r.stderr.decode()
    out = r.stdout.decode('utf8')
    assert 'static {' not in out, 'static blocks remain'
    return out

# --- harfbuzzjs: emscripten glue + wrapper as one ES module that sets window.__hb ---
lib = rd(d + 'index.mjs')
em = rd(d + 'harfbuzz.js').replace('export default createHarfBuzz;', '')
imp = 'import createHarfBuzz from "./harfbuzz.js";'
assert lib.startswith(imp), 'harfbuzzjs layout changed'
lib = em + '\n' + lib[len(imp):]
assert 'init(await createHarfBuzz());' in lib
lib = lib.replace('init(await createHarfBuzz());', 'init(await createHarfBuzz({wasmBinary:wasmBytes}));')
lib = re.sub(r'\nexport \{[^}]*\};?\s*$', '\nwindow.__hb={otTagsFromScriptAndLanguage,otTagToLanguage,otTagsToScriptAndLanguage,versionString,version,Blob,Face};window.dispatchEvent(new Event("hb-ready"));\n', lib)
assert 'window.__hb' in lib
app = lower(rd(J('src', 'app.js')))
template = rd(J('src', 'template.html'))
probe_json = rd(J('data', 'probe-map.json'))

# --- hosted version ---
os.makedirs(J('assets'), exist_ok=True)
wr(J('assets', 'hb.js'), "// harfbuzzjs 1.6.4 (MIT) + emscripten glue, syntax lowered for Safari 15. Loads harfbuzz.wasm from the same folder.\n"
   "const wasmBytes = new Uint8Array(await (await fetch(new URL('harfbuzz.wasm', import.meta.url))).arrayBuffer());\n" + lower(lib))
wr(J('assets', 'app.js'), app)
shutil.copy(d + 'harfbuzz.wasm', J('assets', 'harfbuzz.wasm'))
shutil.copy(J('data', 'LangProbe.ttf'), J('assets', 'LangProbe.ttf'))
shutil.copy(J('data', 'probe-map.json'), J('assets', 'probe-map.json'))
boot = '''<script type="module" src="assets/hb.js"></script>
<script type="module">
const fail = (m) => document.body.insertAdjacentHTML('afterbegin', '<p style="margin:1em;padding:1em;background:#fde4e4;color:#431c1c;border-radius:6px">' + m + '</p>');
try {
  if (location.protocol === 'file:') throw new Error('This page loads its WebAssembly, font and data as separate files, which browsers block from file:// . Serve the folder over http(s) (for example <code>python3 -m http.server</code>), or open <code>ietf-probe-standalone.html</code>, which needs no server.');
  window.PROBE = await (await fetch('assets/probe-map.json')).json();
  await Promise.race([
    new Promise((r) => window.__hb ? r() : window.addEventListener('hb-ready', r, {once: true})),
    new Promise((_, j) => setTimeout(() => j(new Error('HarfBuzz did not start (assets/hb.js or assets/harfbuzz.wasm failed to load). See the console.')), 20000))]);
  await import('./assets/app.js');
} catch (e) { fail(String(e.message || e)); }
</script>'''
wr(J('index.html'), template.replace('__FONT_SRC__', 'assets/LangProbe.ttf').replace('__SCRIPTS__', boot))

# --- standalone version ---
inl = lambda t: t.replace('</script', '<\\/script')
scripts = ('<script type="module">\n// ---- harfbuzzjs 1.6.4 (MIT), wasm inlined ----\nconst wasmBytes = Uint8Array.from(atob("' + b64(d + 'harfbuzz.wasm') + '"), c => c.charCodeAt(0));\n'
           + inl(lower(lib)) + '\n</script>\n<script type="module">\nconst PROBE = ' + probe_json.replace('</', '<\\/') + ';\n'
           'await new Promise(r => window.__hb ? r() : window.addEventListener(\'hb-ready\', r, {once:true}));\n' + inl(app) + '\n</script>')
sa = template.replace('__FONT_SRC__', 'data:font/ttf;base64,' + b64(J('data', 'LangProbe.ttf'))).replace('__SCRIPTS__', '__S__').replace('__S__', scripts)
wr(J('ietf-probe-standalone.html'), sa)
for f in ('index.html', 'ietf-probe-standalone.html'):
    print(f, os.path.getsize(J(f)), 'bytes')
print('assets/', sum(os.path.getsize(J('assets', x)) for x in os.listdir(J('assets'))), 'bytes total')
