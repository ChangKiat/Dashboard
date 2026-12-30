"""Draws the icon options and the preview sheet. Run: python docs/brand/make.py"""
import pathlib
here = pathlib.Path(__file__).parent
ROSE, CREAM, AMBER, GREEN, INK = '#a5545b', '#fbf8f2', '#f2bd62', '#2f6b57', '#1a2e2a'

def svg(bg, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
            f'<rect width="512" height="512" rx="116" fill="{bg}"/>{body}</svg>\n')

def beads(r, cols):
    # Beads on three abacus rods; the filled places spell a K.
    rows = [(0, 2), (0, 1), (0, 2)]
    out = ''
    out += ''.join(f'<path d="M72 {y}H440" stroke="{CREAM}" stroke-opacity=".38" stroke-width="16" stroke-linecap="round"/>' for y in cols)
    for y, places in zip(cols, rows):
        for p in places:
            fill = AMBER if (y == cols[1] and p == 1) else CREAM
            out += f'<circle cx="{cols[p]}" cy="{y}" r="{r}" fill="{fill}"/>'
    return out

icons = {
    'kira': svg(ROSE, beads(50, (140, 256, 372))),
    'kira-small': svg(ROSE, f'<rect x="76" y="66" width="112" height="380" rx="56" fill="{CREAM}"/>'
                      f'<path d="M262 256L374 126M262 256L374 386" stroke="{CREAM}" stroke-width="84" stroke-linecap="round"/>'
                      f'<circle cx="262" cy="256" r="60" fill="{AMBER}"/>'),
    'tally': svg(GREEN, ''.join(f'<path d="M{x} 136V376" stroke="{CREAM}" stroke-width="40" stroke-linecap="round"/>' for x in (136, 216, 296, 376))
                 + f'<path d="M92 330L420 182" stroke="{AMBER}" stroke-width="40" stroke-linecap="round"/>'),
    'daybook': svg(INK, f'<rect x="120" y="92" width="272" height="328" rx="44" fill="{CREAM}"/>'
                   f'<path d="M176 280a80 80 0 0 1 160 0z" fill="{AMBER}"/>'
                   f'<path d="M164 300H348M164 352H280" stroke="{ROSE}" stroke-width="26" stroke-linecap="round"/>'),
}
for name, s in icons.items():
    (here / f'{name}.svg').write_text(s, encoding='utf-8')

opts = [('kira', 'kira-small', 'Kira', 'Malay for “count”. Abacus beads that spell a K.'),
        ('tally', 'tally', 'Tally', 'Keeping count, one mark at a time.'),
        ('daybook', 'daybook', 'Daybook', 'The old word for a daily record book.')]
img = lambda f, s: f'<img src="{f}.svg" width="{s}" height="{s}">'
cards = ''.join(f'''<section><div class="big">{img(a,176)}</div><h2>{n}</h2><p>{d}</p>
<div class="sizes">{img(a,64)}{img(b,32)}{img(b,16)}</div>
<div class="tab">{img(b,16)}<span>{n}</span><i>×</i></div>
<div class="menu">{img(a,34)}<b>{n}</b></div><div class="menu dark">{img(a,34)}<b>{n}</b></div></section>''' for a, b, n, d in opts)
(here / 'preview.html').write_text(f'''<!doctype html><meta charset="utf-8"><title>Name and icon options</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700;800&display=swap">
<style>*{{box-sizing:border-box}}body{{margin:0;padding:36px;background:#fbf8f2;color:#1a2e2a;font-family:'DM Sans',system-ui,sans-serif;display:grid;grid-template-columns:repeat(3,1fr);gap:24px}}
section{{background:#fff;border:1px solid #e6dfd2;border-radius:18px;padding:28px}}img{{display:block;flex:none}}h2{{font-size:32px;font-weight:800;margin:22px 0 2px}}p{{margin:0 0 22px;color:#5f6e68;min-height:48px}}
.sizes{{display:flex;align-items:end;gap:18px;margin-bottom:22px}}.tab{{display:flex;align-items:center;gap:9px;background:#f1ebe0;border-radius:10px 10px 0 0;padding:9px 12px;font-size:13px;width:200px}}.tab i{{margin-left:auto;font-style:normal;color:#5f6e68}}
.menu{{display:flex;align-items:center;gap:11px;padding:14px;border:1px solid #e6dfd2;background:#f7f3ec;border-radius:12px;margin-top:14px;font-size:20px}}.dark{{background:#161b26;color:#f3f4f6;border-color:#3f4a5c}}</style>{cards}''', encoding='utf-8')
