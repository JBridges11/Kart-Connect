"""Christmas post in the v4 style. Reuses gen10's CSS. Writes queue12.html."""
import os, random, importlib.util
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('gen10', os.path.join(HERE, 'gen10.py'))
g10 = importlib.util.module_from_spec(spec); spec.loader.exec_module(g10)
g4 = g10.g4

random.seed(25)
flakes = ''.join(
    f'<i style="left:{random.uniform(0,100):.1f}%;top:{random.uniform(0,100):.1f}%;'
    f'width:{(s:=random.choice([2,2,3,3,4,5]))}px;height:{s}px;opacity:{random.uniform(.25,.8):.2f};"></i>'
    for _ in range(70))

CSS12 = g10.CSS10 + r'''
.snow { position: absolute; inset: 0; pointer-events: none; }
.snow i { position: absolute; border-radius: 50%; background: #fff; }
.wish { border-radius: 12px; padding: 12px 14px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.16); }
.wish h6 { font-size: 8.5px; font-weight: 800; letter-spacing: .22em; text-transform: uppercase; color: #F5C842; margin-bottom: 6px; }
.wish ul { list-style: none; display: flex; flex-direction: column; gap: 4px; }
.wish li { display: flex; align-items: center; gap: 9px; font-size: 11.5px; font-weight: 700; }
.wish li::before { content: ""; flex: none; width: 14px; height: 14px; border-radius: 4px; border: 2px solid rgba(255,255,255,.45); }
.wish li.x { opacity: .55; text-decoration: line-through; text-decoration-thickness: 2px; text-decoration-color: #F5C842; }
.wish li.ok::before { background: #5CC85A; border-color: #5CC85A; }
.wish li.ok { color: #5CC85A; }
.bauble { position: absolute; right: 30px; top: 30px; width: 40px; height: 40px; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #fff 0 6%, #F5C842 7% 40%, #C8930F 100%); box-shadow: 0 6px 18px rgba(0,0,0,.4); }
.bauble::before { content: ""; position: absolute; left: 50%; top: -7px; width: 12px; height: 8px; margin-left: -6px; border-radius: 2px; background: #A07FE0; }
.bauble::after { content: ""; position: absolute; left: 50%; top: -30px; width: 1.5px; height: 23px; margin-left: -.75px; background: rgba(255,255,255,.4); }
.bauble.b2 { right: 84px; top: 14px; width: 26px; height: 26px; background: radial-gradient(circle at 35% 30%, #fff 0 6%, #5CC85A 7% 40%, #2E8F2C 100%); }
.bauble.b2::after { top: -12px; height: 5px; }
'''

inner = (
  '<div class="bauble"></div><div class="bauble b2"></div>'
  '<div class="kick">Merry Christmas</div>'
  '<div class="d" style="font-size:40px;margin-top:8px;">All I want for</div>'
  '<div class="d" style="font-size:40px;">Christmas is</div>'
  '<div class="d o" style="font-size:60px;">0.2 seconds.</div>'
  '<div class="wish" style="margin-top:14px;"><h6>Dear Santa</h6><ul>'
  '<li class="x">A new chassis</li><li class="x">Another set of tyres</li>'
  '<li class="x">&ldquo;Same as last week&rdquo;</li>'
  '<li class="ok">Every setup, every lap, logged</li></ul></div>'
  '<p class="sub" style="margin-top:auto;font-weight:700;">Merry Christmas from all of us at Kart Connect.</p>')

html = ('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Christmas</title>'
        f'<style>{CSS12}</style></head><body>'
        + g4.tile4('dark', g4.shrink(inner), 'Merry Christmas').replace('<div class="lines"></div>', f'<div class="lines"></div><div class="snow">{flakes}</div>', 1)
        + '</body></html>')
open(os.path.join(HERE, 'queue12.html'), 'w').write(html)
print('ok')
