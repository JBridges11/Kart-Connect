"""Launch countdown posts 5 days to 1 day, each on a different feature. Reuses gen14 CSS. Writes queue15.html."""
import os, importlib.util
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('gen14', os.path.join(HERE, 'gen14.py'))
g14 = importlib.util.module_from_spec(spec); spec.loader.exec_module(g14)
g4 = g14.g4

POSTS = {
  5: ('Your setups', 'Every setup.', 'Saved and shared.', 'Every run and every change, in one place.', 'app-setup.png', '200% auto', '0 22%'),
  4: ('Live weather', 'See the rain', 'before it lands.', 'Live weather and rain radar for your race day.', 'live-weather.png', '100% auto', '0 0'),
  3: ('Data Logger', 'Every lap.', 'Side by side.', 'Load your data and see where the time is.', 'logger-g-zoom.png', '100% auto', '0 50%'),
  2: ('Session reports', 'What changed.', 'What it did.', 'Compare two setups and share the report.', 'compare-report.png', '135% auto', '0 100%'),
}

def head(n, kick, size=96):
    days = 'Day' if n == 1 else 'Days'
    return (f'<div class="kick">{n} {days.lower()} to go &nbsp;&middot;&nbsp; {kick}</div>'
            f'<div class="cd" style="margin-top:8px;"><div class="d o" style="font-size:{size}px;line-height:.85;">{n}</div>'
            f'<div class="lab" style="font-size:27px;">{days}<br>to go</div></div>'
            '<div class="track" style="margin-top:10px;">' + '<span class="on"></span>' * (11 - n) + '<span></span>' * (n - 1) + '</div>')

def tile(n):
    theme = 'dark' if n % 2 else 'light'
    if n == 1:
        body = (head(1, 'Final day', 130)
          + '<div class="d" style="font-size:40px;margin-top:16px;">Kart Connect</div>'
            '<div class="d o" style="font-size:40px;">goes live tomorrow</div>'
            '<ul class="feat" style="margin-top:10px;gap:4px;"><li>Your setups, saved and shared</li><li>Live weather and rain radar</li>'
            '<li>Data Logger</li><li>Session reports</li></ul>'
            '<p class="sub" style="margin-top:auto;font-weight:800;">Stop guessing. Start winning. &nbsp;@kart_connect</p>')
    else:
        kick, h1, h2, sub, shot, size, pos = POSTS[n]
        body = (head(n, kick)
          + f'<div class="d" style="font-size:33px;margin-top:12px;">{h1}</div>'
            f'<div class="d o" style="font-size:33px;">{h2}</div>'
            f'<p class="sub" style="margin-top:7px;font-size:11.5px;">{sub}</p>'
            f'<div class="dev shot" style="margin-top:9px;background:#fff url({shot}) {pos} / {size} no-repeat;"></div>'
            '<p class="sub" style="margin-top:auto;font-weight:800;">Stop guessing. Start winning. &nbsp;@kart_connect</p>')
    return g4.tile4(theme, g4.shrink(body), f'{n} day{"" if n == 1 else "s"} to go')

html = ('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Countdown</title>'
        f'<style>{g14.CSS14}\n.s.dark .track span {{ background: rgba(255,255,255,.16); }}\n'
        '.s.dark .track span.on { background: linear-gradient(90deg, #F5C842, #5CC85A); }\n'
        '.s.dark .feat li::before { background: #F5C842; }\n'
        '.shot { border-width: 5px; border-radius: 10px; background: #fff; }\n'
        '.shot { height: 104px; flex: none; }</style></head><body>'
        + ''.join(tile(n) for n in range(5, 0, -1)) + '</body></html>')
open(os.path.join(HERE, 'queue15.html'), 'w').write(html)
print('ok')
