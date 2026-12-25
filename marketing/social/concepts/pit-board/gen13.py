"""Christmas post v2: purely festive. Reuses gen12 CSS. Writes queue13.html."""
import os, importlib.util
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('gen12', os.path.join(HERE, 'gen12.py'))
g12 = importlib.util.module_from_spec(spec); spec.loader.exec_module(g12)
g4 = g12.g4

CSS13 = g12.CSS12 + r'''
.garland { position: absolute; left: 0; right: 0; top: 0; height: 120px; pointer-events: none; }
.garland .bauble { top: auto; right: auto; }
.msg { border-radius: 12px; padding: 14px 16px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16);
  font-size: 11.5px; font-weight: 600; line-height: 1.45; }
.msg b { color: #F5C842; }
.star { color: #F5C842; font-size: 16px; letter-spacing: .4em; margin-top: 6px; }
'''

def b(x, y, size, col):
    grad = {'y': 'radial-gradient(circle at 35% 30%, #fff 0 6%, #F5C842 7% 40%, #C8930F 100%)',
            'g': 'radial-gradient(circle at 35% 30%, #fff 0 6%, #5CC85A 7% 40%, #2E8F2C 100%)',
            'p': 'radial-gradient(circle at 35% 30%, #fff 0 6%, #A07FE0 7% 40%, #5B3F8C 100%)'}[col]
    return f'<div class="bauble" style="left:{x}px;top:{y}px;width:{size}px;height:{size}px;background:{grad};"></div>'

garland = '<div class="garland">' + b(222, 74, 22, 'g') + b(258, 96, 32, 'y') + b(302, 78, 24, 'p') + '</div>'

inner = (
  '<div class="kick">Season\'s greetings</div>'
  '<div class="d" style="font-size:68px;margin-top:10px;">Merry</div>'
  '<div class="d o" style="font-size:68px;">Christmas</div>'
  '<div class="d" style="font-size:26px;margin-top:6px;">&amp; a happy new year</div>'
  '<div class="star">&#9733; &#9733; &#9733;</div>'
  '<div class="msg" style="margin-top:12px;">Thank you to every driver, mechanic, team manager and family who made this season so special. '
  'Rest up, eat well and enjoy time with the people who matter most.<br><b>See you on track in 2027.</b><br><span style="opacity:.75;">From all of us at Kart Connect &#127876;</span></div>')

html = ('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Christmas</title>'
        f'<style>{CSS13}</style></head><body>'
        + g4.tile4('dark', g4.shrink(inner), 'Merry Christmas').replace('<div class="lines"></div>',
            f'<div class="lines"></div><div class="snow">{g12.flakes}</div>{garland}', 1)
        + '</body></html>')
open(os.path.join(HERE, 'queue13.html'), 'w').write(html)
print('ok')
