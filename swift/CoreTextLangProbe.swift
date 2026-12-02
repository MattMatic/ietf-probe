// CoreTextLangProbe.swift
//
// Records which OpenType language-system tag Core Text selects for each BCP 47 tag,
// by shaping one character with LangProbe.ttf (see gen_probe_font.py) and reading the
// glyph ID back. No private API; uses kCTLanguageAttributeName, the same attribute WebKit
// sets from an HTML lang attribute.
//
// Build & run (macOS, Xcode command line tools):
//   cd swift
//   swiftc -O CoreTextLangProbe.swift -o ctprobe
//   ./ctprobe ../data/LangProbe.ttf ../data/probe-map.json > coretext.json
//   ./ctprobe ../data/LangProbe.ttf ../data/probe-map.json --list tests.txt --label "macOS 15.1" > coretext.json
//   ./ctprobe ../data/LangProbe.ttf ../data/probe-map.json --underscore       # pass "mk_MK" style identifiers
//   ./ctprobe ../data/LangProbe.ttf ../data/probe-map.json --tag mk --script Cyrl   # single query, human readable
//
// Output: JSON in the "ietf-ot-probe/1" format; import it into ietf-ot-lang-probe.html.
// Run it on each macOS version you care about and import all the files to compare.
// (iOS: open the HTML page in Safari on the device instead.)

import Foundation
import CoreText

struct ScriptInfo: Decodable { let char: UInt32 }
struct Test: Decodable { let tag: String; let script: String }
struct ProbeMap: Decodable {
    let tags: [String]
    let glyphOrder: [String]
    let scripts: [String: ScriptInfo]
    let tests: [Test]?
}

func fail(_ msg: String) -> Never {
    FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
    exit(1)
}

// ---- arguments ----
var args = Array(CommandLine.arguments.dropFirst())
func takeOption(_ name: String) -> String? {
    if let i = args.firstIndex(of: name), i + 1 < args.count {
        let v = args[i + 1]; args.removeSubrange(i...(i + 1)); return v
    }
    return nil
}
func takeFlag(_ name: String) -> Bool {
    if let i = args.firstIndex(of: name) { args.remove(at: i); return true }
    return false
}
let listPath = takeOption("--list")
let labelOpt = takeOption("--label")
let oneTag = takeOption("--tag")
let oneScript = takeOption("--script")
let underscore = takeFlag("--underscore")
guard args.count >= 2 else {
    fail("usage: ctprobe LangProbe.ttf probe-map.json [--list tests.txt] [--label text] [--underscore] [--tag BCP47 --script Cyrl]")
}
let fontPath = args[0], mapPath = args[1]

// ---- load probe map and font ----
guard let mapData = FileManager.default.contents(atPath: mapPath),
      let map = try? JSONDecoder().decode(ProbeMap.self, from: mapData) else { fail("cannot read \(mapPath)") }

guard let descriptors = CTFontManagerCreateFontDescriptorsFromURL(URL(fileURLWithPath: fontPath) as CFURL) as? [CTFontDescriptor],
      let descriptor = descriptors.first else { fail("cannot load font \(fontPath)") }
let font = CTFontCreateWithFontDescriptor(descriptor, 100, nil)

// ---- tests ----
var tests: [Test] = []
if let t = oneTag {
    tests = [Test(tag: t, script: oneScript ?? "Latn")]
} else if let p = listPath {
    guard let text = try? String(contentsOfFile: p, encoding: .utf8) else { fail("cannot read \(p)") }
    for raw in text.split(whereSeparator: \.isNewline) {
        let line = raw.split(separator: "#", maxSplits: 1, omittingEmptySubsequences: false)[0]
            .trimmingCharacters(in: .whitespaces)
        if line.isEmpty { continue }
        let parts = line.split(separator: "|").map { $0.trimmingCharacters(in: .whitespaces) }
        tests.append(Test(tag: parts[0], script: parts.count > 1 ? parts[1] : "Latn"))
    }
} else if let t = map.tests {
    tests = t
} else {
    fail("no tests: pass --list or use a probe-map.json that has a \"tests\" array")
}

// ---- probe ----
let langKey = NSAttributedString.Key(rawValue: kCTLanguageAttributeName as String)
let fontKey = NSAttributedString.Key(rawValue: kCTFontAttributeName as String)

func glyphs(for ch: UInt32, lang: String) -> [Int] {
    guard let scalar = UnicodeScalar(ch) else { return [] }
    let attrs: [NSAttributedString.Key: Any] = [fontKey: font, langKey: lang]
    let astr = NSAttributedString(string: String(Character(scalar)), attributes: attrs)
    let line = CTLineCreateWithAttributedString(astr)
    var out: [Int] = []
    let runs = CTLineGetGlyphRuns(line) as! [CTRun]
    for run in runs {
        let n = CTRunGetGlyphCount(run)
        if n == 0 { continue }
        var buf = [CGGlyph](repeating: 0, count: n)
        CTRunGetGlyphs(run, CFRange(location: 0, length: 0), &buf)
        out.append(contentsOf: buf.map { Int($0) })
    }
    return out
}

var results: [[String: Any]] = []
for t in tests {
    guard let info = map.scripts[t.script] else { continue }
    let lang = underscore ? t.tag.replacingOccurrences(of: "-", with: "_") : t.tag
    let gids = glyphs(for: info.char, lang: lang)
    var ot: Any = NSNull()
    if let g = gids.first, g < map.glyphOrder.count {
        let name = map.glyphOrder[g]
        if name.hasPrefix("T_") { ot = String(name.dropFirst(2)) }
    }
    var r: [String: Any] = ["tag": t.tag, "script": t.script, "ot": ot]
    // Foundation's equivalent of CFLocaleCreateCanonicalLanguageIdentifierFromString (returns String on all SDKs)
    r["canonical"] = Locale.canonicalLanguageIdentifier(from: t.tag)
    results.append(r)
}

// ---- output ----
let pi = ProcessInfo.processInfo
let osVersion = pi.operatingSystemVersionString   // e.g. "Version 15.1 (Build 24B83)"
let label = labelOpt ?? "Core Text, \(osVersion)"
if oneTag != nil {
    let r = results.first
    print("tag=\(oneTag!) script=\(oneScript ?? "Latn") -> OpenType language tag: \(r?["ot"] as? String ?? "none (no locl match)")  [CoreText canonical: \(r?["canonical"] as? String ?? "?")]  \(osVersion)")
} else {
    let doc: [String: Any] = [
        "format": "ietf-ot-probe/1",
        "engine": "CoreText",
        "label": label,
        "os": osVersion,
        "arch": { () -> String in
            #if arch(arm64)
            return "arm64"
            #else
            return "x86_64"
            #endif
        }(),
        "date": ISO8601DateFormatter().string(from: Date()),
        "identifierStyle": underscore ? "underscore" : "hyphen",
        "results": results,
    ]
    let data = try JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys])
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}
