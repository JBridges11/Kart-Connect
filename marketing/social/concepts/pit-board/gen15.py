"""Launch countdown posts 9 days to 1 day. Reuses gen14 CSS and layout. Writes queue15.html."""
import os, importlib.util
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('gen14', os.path.join(HERE, 'gen14.py'))
g14 = importlib.util.module_from_spec(spec); spec.loader.exec_module(g14)
g4 = g14.g4

def tile(n):
    days = 'Day' if n == 1 else 'Days'
    live = 'goes live tomorrow' if n == 1 else f'goes live in {n} days'
    kick = {1: 'Final day', 3: 'Three. Two. One.', 5: 'Halfway there', 7: 'One week to go'}.get(n, 'The countdown is on')
    body = (
      f'<div class="kick">{kick}</div>'
      f'<div class="cd" style="margin-top:10px;"><div class="d o" style="font-size:150px;line-height:.85;">{n}</div>'
      f'<div class="lab">{days}<br>to go</div></div>'
      '<div class="track">' + '<span class="on"></span>' * (11 - n) + '<span></span>' * (n - 1) + '</div>'
      '<div class="d" style="font-size:36px;margin-top:14px;">Kart Connect</div>'
      f'<div class="d o" style="font-size:36px;">{live}</div>'
      '<ul class="feat"><li>Every setup, saved and shared with your team</li><li>Live weather and rain radar</li>'
      '<li>Data Logger and session reports</li></ul>'
      '<p class="sub" style="margin-top:auto;font-weight:800;">Stop guessing. Start winning. &nbsp;@kart_connect</p>')
    theme = 'dark' if n % 2 else 'light'   # 10 was light, so the grid keeps alternating
    return g4.tile4(theme, g4.shrink(body), f'{n} {days.lower()} to go')

html = ('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Countdown</title>'
        f'<style>{g14.CSS14}\n.s.dark .track span {{ background: rgba(255,255,255,.16); }}\n'
        '.s.dark .track span.on { background: linear-gradient(90deg, #F5C842, #5CC85A); }\n'
        '.s.dark .feat li::before { background: #F5C842; }</style></head><body>'
        + ''.join(tile(n) for n in range(9, 0, -1)) + '</body></html>')
open(os.path.join(HERE, 'queue15.html'), 'w').write(html)
print('ok')
