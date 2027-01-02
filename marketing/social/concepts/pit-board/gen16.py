"""Pre-launch tester call-out: 5 testers wanted. Reuses gen14 CSS. Writes queue16.html."""
import os, importlib.util
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('gen14', os.path.join(HERE, 'gen14.py'))
g14 = importlib.util.module_from_spec(spec); spec.loader.exec_module(g14)
g4 = g14.g4

body = (
  '<div class="kick">10 days to launch</div>'
  '<div class="cd" style="margin-top:8px;"><div class="d o" style="font-size:118px;line-height:.85;">5</div>'
  '<div class="lab" style="font-size:31px;">Testers<br>wanted</div></div>'
  '<div class="d" style="font-size:31px;margin-top:14px;">Try Kart Connect</div>'
  '<div class="d o" style="font-size:31px;">before it goes live</div>'
  '<p class="sub" style="margin-top:8px;font-size:11.5px;">We want your honest feedback before launch day.</p>'
  '<ul class="feat" style="margin-top:10px;gap:5px;"><li>Use Kart Connect for the next 10 days</li>'
  '<li>Tell us what you think</li>'
  '<li>Get 30 days free on Team and Pro Team</li></ul>'
  '<div style="margin-top:10px;"><span class="sticker" style="transform:none;font-size:11.5px;">Only 5 places &nbsp;&middot;&nbsp; DM @kart_connect</span></div>'
  '<p class="sub" style="margin-top:auto;font-weight:800;">Stop guessing. Start winning.</p>')

html = ('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Testers</title>'
        f'<style>{g14.CSS14}\n.s.dark .feat li::before {{ background: #F5C842; }}</style></head><body>'
        + g4.tile4('dark', g4.shrink(body), 'Testers wanted') + '</body></html>')
open(os.path.join(HERE, 'queue16.html'), 'w').write(html)
print('ok')
