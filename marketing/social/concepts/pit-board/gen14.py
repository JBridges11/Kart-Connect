"""New Year 2027 post + 10-day countdown post. Reuses gen13 CSS. Writes queue14.html."""
import os, importlib.util
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('gen13', os.path.join(HERE, 'gen13.py'))
g13 = importlib.util.module_from_spec(spec); spec.loader.exec_module(g13)
g4 = g13.g4

CSS14 = g13.CSS13 + r'''
.fw { position: absolute; pointer-events: none; }
.fw i { position: absolute; left: 0; top: 0; height: 2px; border-radius: 2px; transform-origin: 0 50%; }
.fw b { position: absolute; width: 4px; height: 4px; border-radius: 50%; margin: -2px 0 0 -2px; }
.cd { display: flex; align-items: flex-end; gap: 12px; }
.cd .num { font-family: Anton, sans-serif; font-size: 150px; line-height: .82;
  background: linear-gradient(135deg, #F5C842, #5CC85A 55%, #A07FE0); -webkit-background-clip: text; background-clip: text; color: transparent; }
.cd .lab { font-family: Anton, sans-serif; text-transform: uppercase; font-size: 34px; line-height: .95; padding-bottom: 4px; }
.track { display: flex; gap: 4px; margin-top: 14px; }
.track span { flex: 1; height: 8px; border-radius: 4px; background: rgba(26,16,51,.12); }
.track span.on { background: linear-gradient(90deg, #F5C842, #5CC85A); }
.feat { list-style: none; display: flex; flex-direction: column; gap: 5px; margin-top: 14px; }
.feat li { display: flex; align-items: center; gap: 8px; font-size: 11.5px; font-weight: 700; }
.feat li::before { content: ""; flex: none; width: 10px; height: 10px; border-radius: 3px; background: #7B5EA7; transform: skewX(-20deg); }
'''

def burst(x, y, r, col, n=14):
    rays = ''.join(f'<i style="width:{r}px;transform:rotate({k*360/n:.0f}deg) translateX({r*0.25:.0f}px);'
                   f'background:linear-gradient(90deg,transparent,{col});"></i>' for k in range(n))
    dots = ''.join(f'<b style="left:{r*1.35*__import__("math").cos(k*6.283/n+0.2):.0f}px;top:{r*1.35*__import__("math").sin(k*6.283/n+0.2):.0f}px;background:{col};"></b>' for k in range(0, n, 2))
    return f'<div class="fw" style="left:{x}px;top:{y}px;">{rays}{dots}</div>'

fireworks = (burst(292, 100, 32, '#F5C842') + burst(232, 66, 18, '#5CC85A', 12)
             + burst(318, 196, 18, '#A07FE0', 10))

ny = (
  '<div class="kick">Happy New Year</div>'
  '<div class="d" style="font-size:60px;margin-top:10px;">Hello</div>'
  '<div class="d o" style="font-size:108px;">2027</div>'
  '<div class="d" style="font-size:26px;margin-top:8px;">New year. New season.</div>'
  '<div class="star">&#9733; &#9733; &#9733;</div>'
  '<div class="msg" style="margin-top:12px;">Thank you for being part of 2026. Here\'s to more laps, more podiums '
  'and more good days at the track.<br><b>Something big is coming. Watch this space &#128064;</b>'
  '<br><span style="opacity:.75;">From all of us at Kart Connect</span></div>')

cd = (
  '<div class="kick">The countdown is on</div>'
  '<div class="cd" style="margin-top:10px;"><div class="d o" style="font-size:150px;line-height:.85;">10</div><div class="lab">Days<br>to go</div></div>'
  '<div class="track">' + '<span class="on"></span>' + '<span></span>' * 9 + '</div>'
  '<div class="d" style="font-size:36px;margin-top:14px;">Kart Connect</div>'
  '<div class="d o" style="font-size:36px;">goes live in 10 days</div>'
  '<ul class="feat"><li>Every setup, saved and shared with your team</li><li>Live weather and rain radar</li>'
  '<li>Data Logger and session reports</li></ul>'
  '<p class="sub" style="margin-top:auto;font-weight:800;">Stop guessing. Start winning. &nbsp;@kart_connect</p>')

html = ('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>New Year</title>'
        f'<style>{CSS14}</style></head><body>'
        + g4.tile4('dark', g4.shrink(ny), 'Happy New Year').replace('<div class="lines"></div>',
            f'<div class="lines"></div><div class="snow">{g13.g12.flakes}</div>{fireworks}', 1)
        + g4.tile4('light', g4.shrink(cd), '10 days to go')
        + '</body></html>')
open(os.path.join(HERE, 'queue14.html'), 'w').write(html)
print('ok')
