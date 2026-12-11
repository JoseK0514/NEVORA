"""Draws the NEVORA illustration set as original SVG. Run: python3 -I make.py svg (from this folder)"""
import math
import random
import sys
from pathlib import Path

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

INK = "#111517"
TEAL = "#0B6E69"
WASH = "#E8F3F1"
BLUSH = "#F6DCD5"
WHITE = "#FFFFFF"
AMBER = "#E9B44C"
LINE = f'stroke="{INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'


def wash(cx, cy, rx, ry, seed):
    rnd = random.Random(seed)
    pts = []
    for i in range(12):
        a = i / 12 * math.tau
        k = 1 + rnd.uniform(-0.06, 0.06)
        pts.append((cx + math.cos(a) * rx * k, cy + math.sin(a) * ry * k))
    n = len(pts)
    d = f"M{pts[0][0]:.1f} {pts[0][1]:.1f} "
    for i in range(n):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f} "
    d += "Z"
    dots = []
    for _ in range(70):
        a, r = rnd.uniform(0, math.tau), math.sqrt(rnd.uniform(0, 1))
        x, y = cx + math.cos(a) * rx * 0.92 * r, cy + math.sin(a) * ry * 0.92 * r
        dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rnd.uniform(0.5, 1.1):.2f}"/>')
    return (f'<g class="wash"><path d="{d}" fill="{WASH}"/>'
            f'<g fill="{TEAL}" opacity="0.28">{"".join(dots)}</g></g>')


def speckle(box, n, seed, color=INK, opacity=0.55):
    rnd = random.Random(seed)
    x0, y0, x1, y1 = box
    dots = "".join(f'<circle cx="{rnd.uniform(x0, x1):.1f}" cy="{rnd.uniform(y0, y1):.1f}" r="{rnd.uniform(0.45, 0.9):.2f}"/>'
                   for _ in range(n))
    return f'<g class="speckle" fill="{color}" opacity="{opacity}">{dots}</g>'


def svg(name, body, title):
    doc = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200" width="240" height="200" '
           f'aria-hidden="true" focusable="false">\n<!-- NEVORA illustration pilot: {title}. Original SVG by Claude, Dec 7 2026. -->\n'
           f'{body}\n</svg>\n')
    (OUT / f"{name}.svg").write_text(doc)
    import re as _re
    hc = _re.sub(r'<g class="wash">.*?</g></g>', '', doc, flags=_re.S)
    hc = _re.sub(r'<g class="speckle"[^>]*>.*?</g>', '', hc, flags=_re.S)
    (OUT / "hc").mkdir(exist_ok=True)
    (OUT / "hc" / f"{name}.svg").write_text(hc.replace("illustration pilot:", "illustration (Increased Contrast):"))


# 1. Empty week: a cat asleep on a folded apron, a small plant beside it.
cat_clip = '<clipPath id="catbody"><path d="M84 134 C80 108 100 88 128 88 C158 88 176 106 172 132 Z"/></clipPath>'
empty_week = f"""
<defs>{cat_clip}</defs>
{wash(120, 112, 96, 78, 1)}
<path d="M34 170 C80 166 150 171 208 167" fill="none" {LINE}/>
<path d="M58 152 C56 141 66 133 80 132 L170 130 C184 130 192 139 190 151 C188 161 178 166 166 166 L78 167 C66 167 59 160 58 152 Z" fill="{BLUSH}" {LINE}/>
<path d="M74 150 C110 149 150 148 178 147" fill="none" {LINE} opacity="0.5"/>
<path d="M150 152 L168 151 L168 160 L150 161 Z" fill="none" {LINE} opacity="0.7"/>
<path d="M66 146 C54 148 50 160 58 166 C62 169 68 168 70 166" fill="none" stroke="{TEAL}" stroke-width="3" stroke-linecap="round"/>
<path d="M84 134 C80 108 100 88 128 88 C158 88 176 106 172 132 Z" fill="{WHITE}" {LINE}/>
<g clip-path="url(#catbody)">{speckle((86, 90, 172, 134), 55, 11)}</g>
<path d="M104 96 C92 92 82 100 82 112 C82 124 92 132 104 131 C116 130 122 121 121 111 C120 101 113 97 104 96 Z" fill="{WHITE}" {LINE}/>
<path d="M87 99 L86 84 L97 94" fill="{WHITE}" {LINE}/>
<path d="M110 95 L117 83 L119 99" fill="{WHITE}" {LINE}/>
<path d="M89 84.5 L91.5 92" stroke="{BLUSH}" stroke-width="2.4" stroke-linecap="round"/>
<path d="M115 87 L114 94" stroke="{BLUSH}" stroke-width="2.4" stroke-linecap="round"/>
<path d="M89 112 C91 115 95 115 97 112" fill="none" {LINE}/>
<path d="M105 112 C107 115 111 115 113 112" fill="none" {LINE}/>
<path d="M99 118 L101 120 L103 118" fill="none" {LINE}/>
<path d="M86 121 L76 119 M86 124 L77 126 M116 121 L126 119 M116 124 L125 126" fill="none" stroke="{INK}" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>
<path d="M170 128 C182 136 170 148 146 147 C130 146 120 142 118 138" fill="none" {LINE}/>
<path d="M190 167 L186 146 L206 146 L202 167 Z" fill="{WHITE}" {LINE}/>
<path d="M196 146 C190 128 178 124 176 112 C188 114 196 126 196 146 Z" fill="{TEAL}" {LINE}/>
<path d="M196 146 C200 124 210 116 218 112 C218 126 208 136 196 146 Z" fill="{TEAL}" {LINE}/>
<path d="M196 146 C196 132 198 120 200 106" fill="none" {LINE}/>
"""
svg("empty-week", empty_week, "empty schedule week")

# 2. All caught up: coffee on a saucer, a pastry, a sprig.
caught_up = f"""
{wash(120, 110, 94, 76, 2)}
<path d="M30 170 C90 166 150 171 210 167" fill="none" {LINE}/>
<path d="M60 162 C60 154 90 150 118 150 C146 150 176 154 176 162 C176 170 146 172 118 172 C90 172 60 170 60 162 Z" fill="{WHITE}" {LINE}/>
<path d="M80 98 L86 152 C88 160 98 164 118 164 C138 164 148 160 150 152 L156 98 Z" fill="{WHITE}" {LINE}/>
{speckle((86, 104, 150, 156), 30, 22)}
<path d="M86 120 L150 120 L148 136 L88 136 Z" fill="{TEAL}" opacity="0.95"/>
<path d="M86 120 L150 120 M88 136 L148 136" fill="none" {LINE}/>
<ellipse cx="118" cy="98" rx="38" ry="8" fill="#6B4A36" {LINE}/>
<path d="M98 97 C106 94 120 94 130 97" fill="none" stroke="{BLUSH}" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>
<path d="M155 108 C172 106 176 126 160 134 C156 136 152 136 149 135" fill="none" {LINE}/>
<path d="M104 82 C98 74 108 68 102 58 C98 52 104 46 102 40" fill="none" stroke="{INK}" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>
<path d="M122 80 C116 70 128 64 122 54 C118 46 124 42 122 36" fill="none" stroke="{INK}" stroke-width="1.8" stroke-linecap="round" opacity="0.4"/>
<path d="M176 160 C176 148 188 140 200 142 C212 144 216 154 212 162 C208 168 182 168 176 160 Z" fill="{AMBER}" {LINE}/>
<path d="M186 146 C188 154 188 160 186 165 M198 143 C200 152 200 160 198 166" fill="none" {LINE} opacity="0.7"/>
{speckle((180, 146, 210, 164), 12, 23, opacity=0.45)}
<path d="M44 166 C40 146 44 124 56 106" fill="none" {LINE}/>
<path d="M50 136 C38 130 34 120 36 112 C46 116 52 126 50 136 Z" fill="{TEAL}" {LINE}/>
<path d="M53 118 C60 110 70 108 74 110 C70 120 62 124 53 118 Z" fill="{TEAL}" {LINE}/>
<path d="M47 150 C38 148 30 140 30 132 C40 134 46 142 47 150 Z" fill="{BLUSH}" {LINE}/>
"""
svg("all-caught-up", caught_up, "inbox all caught up")

# 3. Hours approved: a person in an apron cheering, confetti around.
confetti = []
rnd = random.Random(3)
for (x, y) in [(44, 60), (62, 34), (176, 40), (196, 66), (58, 96), (188, 104), (88, 24), (150, 22), (36, 128), (206, 132), (120, 14)]:
    kind = rnd.choice(["rect", "rect", "curl"])
    color = rnd.choice([TEAL, BLUSH, AMBER, TEAL])
    rot = rnd.randint(-50, 50)
    if kind == "rect":
        confetti.append(f'<rect x="{x - 4}" y="{y - 2.5}" width="8" height="5" rx="1" fill="{color}" stroke="{INK}" stroke-width="1.2" transform="rotate({rot} {x} {y})"/>')
    else:
        confetti.append(f'<path d="M{x - 6} {y} C{x - 3} {y - 5} {x} {y + 5} {x + 3} {y} S{x + 7} {y - 3} {x + 8} {y}" fill="none" stroke="{color}" stroke-width="2.4" stroke-linecap="round"/>')
SKIN = "#B97A52"
HAIR = "#2A1E1A"
cheer = f"""
{wash(120, 112, 92, 80, 3)}
<ellipse cx="120" cy="178" rx="46" ry="6" fill="{INK}" opacity="0.12"/>
{''.join(confetti)}
<path d="M101 98 C90 84 84 66 80 48" fill="none" stroke="{INK}" stroke-width="10" stroke-linecap="round"/>
<path d="M101 98 C90 84 84 66 80 48" fill="none" stroke="{SKIN}" stroke-width="6" stroke-linecap="round"/>
<path d="M139 98 C150 84 156 66 160 48" fill="none" stroke="{INK}" stroke-width="10" stroke-linecap="round"/>
<path d="M139 98 C150 84 156 66 160 48" fill="none" stroke="{SKIN}" stroke-width="6" stroke-linecap="round"/>
<circle cx="79" cy="44" r="6" fill="{SKIN}" {LINE}/>
<circle cx="161" cy="44" r="6" fill="{SKIN}" {LINE}/>
<path d="M108 150 L104 172 L114 173 L118 152 Z" fill="{INK}" {LINE}/>
<path d="M132 150 L136 172 L126 173 L122 152 Z" fill="{INK}" {LINE}/>
<path d="M100 173 C100 169 112 168 116 172 C116 176 100 177 100 173 Z" fill="{INK}"/>
<path d="M140 173 C140 169 128 168 124 172 C124 176 140 177 140 173 Z" fill="{INK}"/>
<path d="M97 96 C104 88 136 88 143 96 L137 152 C126 156 114 156 104 152 Z" fill="{TEAL}" {LINE}/>
<path d="M108 106 C116 104 124 104 132 106 L134 156 C124 160 116 160 106 156 Z" fill="{BLUSH}" {LINE}/>
{speckle((108, 108, 132, 156), 18, 31, opacity=0.4)}
<path d="M108 106 C112 98 116 94 120 92 C124 94 128 98 132 106" fill="none" {LINE}/>
<path d="M112 128 L128 128 L127 140 L113 140 Z" fill="none" {LINE} opacity="0.7"/>
<g transform="translate(120 92) scale(0.8) translate(-120 -92)">
<path d="M114 82 L114 90 C116 93 124 93 126 90 L126 82" fill="{SKIN}" {LINE}/>
<path d="M120 50 C106 50 100 60 100 70 C100 82 108 88 120 88 C132 88 140 82 140 70 C140 60 134 50 120 50 Z" fill="{SKIN}" {LINE}/>
<path d="M99 70 C96 56 106 44 120 44 C136 44 144 56 141 70 C138 62 130 56 120 57 C110 56 102 62 99 70 Z" fill="{HAIR}" {LINE}/>
<circle cx="120" cy="38" r="9" fill="{HAIR}" {LINE}/>
<path d="M108 68 C110 65 114 65 116 68" fill="none" {LINE}/>
<path d="M124 68 C126 65 130 65 132 68" fill="none" {LINE}/>
<path d="M112 76 C116 82 124 82 128 76" fill="{WHITE}" {LINE}/>
<circle cx="106" cy="74" r="2.6" fill="{BLUSH}"/>
<circle cx="134" cy="74" r="2.6" fill="{BLUSH}"/>
</g>
"""
svg("hours-approved", cheer, "hours approved celebration")
exec(open(Path(__file__).with_name("more.py")).read())
exec(open(Path(__file__).with_name("extra.py")).read())
print("wrote", sorted(p.name for p in OUT.glob("*.svg")))
