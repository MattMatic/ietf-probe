#!/usr/bin/env python3
"""Build data/LangProbe.ttf + data/probe-map.json from data/tags.json.

For every script S and OpenType language tag T there is a GSUB 'locl' LangSys (S, T) whose
lookup replaces the script's probe character with glyph T_<tag>; its advance is
1000 + 10*index(T). Unmatched = advance 500. So glyph id == advance == chosen tag.
Requires: pip install fonttools
"""
import json, os
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')

# script (ISO 15924) -> (probe character, OpenType script tags to declare)
SCRIPTS = {
 'Latn':(0x0041,['latn']), 'Cyrl':(0x0410,['cyrl']), 'Grek':(0x0391,['grek']),
 'Arab':(0x0621,['arab']), 'Hebr':(0x05D0,['hebr']), 'Syrc':(0x0710,['syrc']),
 'Nkoo':(0x07CA,['nko ']), 'Armn':(0x0531,['armn']), 'Geor':(0x10D0,['geor']),
 'Ethi':(0x1200,['ethi']), 'Deva':(0x0915,['dev2','deva']), 'Beng':(0x0995,['bng2','beng']),
 'Taml':(0x0B95,['tml2','taml']), 'Mlym':(0x0D15,['mlm2','mlym']), 'Thai':(0x0E01,['thai']),
 'Tibt':(0x0F40,['tibt']), 'Mymr':(0x1000,['mym2','mymr']), 'Khmr':(0x1780,['khmr']),
 'Cans':(0x1401,['cans']), 'Hani':(0x4E00,['hani']), 'Kana':(0x3042,['kana']),
 'Hang':(0xAC00,['hang']),
}
tags = json.load(open(os.path.join(DATA, 'tags.json')))
order = ['.notdef'] + ['base_'+s for s in SCRIPTS] + ['T_'+t for t in tags]
fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap({cp: 'base_'+s for s,(cp,_) in SCRIPTS.items()})
empty = TTGlyphPen(None).glyph()
fb.setupGlyf({g: empty for g in order})
adv = {'.notdef':(500,0)}
for s in SCRIPTS: adv['base_'+s] = (500,0)
for i,t in enumerate(tags): adv['T_'+t] = (1000+10*i,0)
fb.setupHorizontalMetrics(adv)
fb.setupHorizontalHeader(ascent=800, descent=-200)
fb.setupNameTable({'familyName':'LangProbe','styleName':'Regular'})
fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200)
fb.setupPost()
fea = []
for t in tags:
    fea.append('lookup L_%s { %s } L_%s;' % (t, ' '.join('sub base_%s by T_%s;'%(s,t) for s in SCRIPTS), t))
fea.append('feature locl {')
for s,(cp,sts) in SCRIPTS.items():
    for st in sts:
        fea.append(' script %s;' % st)
        for t in tags:
            fea.append('  language %-4s exclude_dflt; lookup L_%s;' % (t.ljust(4), t))
fea.append('} locl;')
addOpenTypeFeaturesFromString(fb.font, '\n'.join(fea))
fb.save(os.path.join(DATA, 'LangProbe.ttf'))
json.dump({'tags':tags,'baseWidth':500,'widthBase':1000,'widthStep':10,'glyphOrder':order,
  'scripts':{s:{'char':cp,'otScriptTags':sts} for s,(cp,sts) in SCRIPTS.items()}},
  open(os.path.join(DATA, 'probe-map.json'),'w'))
print('glyphs',len(order),'tags',len(tags))
