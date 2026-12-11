# The other five moments, same style.
time_off = f"""
{wash(120, 110, 96, 78, 4)}
<circle cx="182" cy="50" r="15" fill="{AMBER}" {LINE}/>
<path d="M182 26 L182 20 M200 34 L205 30 M206 50 L212 50 M164 34 L159 30" fill="none" {LINE}/>
<path d="M30 170 C90 166 150 171 210 167" fill="none" {LINE}/>
<path d="M36 178 C46 174 56 182 66 178 C76 174 86 182 96 178" fill="none" stroke="{TEAL}" stroke-width="2.2" stroke-linecap="round"/>
<path d="M98 56 L108 168" fill="none" {LINE}/>
<path d="M46 84 Q94 20 152 70 Q140 80 128 74 Q114 84 100 78 Q86 88 72 80 Q58 90 46 84 Z" fill="{BLUSH}" {LINE}/>
<path d="M98 46 L100 78 M98 46 L72 80 M98 46 L128 74" fill="none" stroke="{INK}" stroke-width="1.6" stroke-linecap="round" opacity="0.6"/>
<path d="M140 108 L176 104 L188 150 L150 156 Z" fill="{TEAL}" {LINE}/>
<path d="M146 126 L182 121 M148 141 L185 136" fill="none" stroke="{WHITE}" stroke-width="3" stroke-linecap="round"/>
<path d="M140 108 L128 168 M176 104 L196 168 M150 156 L146 168 M188 150 L178 168" fill="none" {LINE}/>
<ellipse cx="162" cy="104" rx="17" ry="5" fill="#F0D59A" {LINE}/>
<path d="M152 104 C152 94 172 94 172 104" fill="#F0D59A" {LINE}/>
<path d="M153 101 L171 101" stroke="{TEAL}" stroke-width="2.4" stroke-linecap="round"/>
"""
svg("time-off-approved", time_off, "time off approved")

no_open = f"""
{wash(120, 110, 94, 78, 5)}
<path d="M30 170 C90 166 150 171 210 167" fill="none" {LINE}/>
<rect x="78" y="44" width="84" height="120" rx="9" fill="#D9A066" {LINE}/>
{speckle((82, 48, 158, 160), 26, 51, opacity=0.35)}
<rect x="88" y="60" width="64" height="94" rx="3" fill="{WHITE}" {LINE}/>
<rect x="102" y="36" width="36" height="15" rx="4" fill="{TEAL}" {LINE}/>
<path d="M99 80 L141 80 M99 96 L141 96 M99 112 L141 112 M99 128 L128 128" fill="none" stroke="{INK}" stroke-width="2" stroke-linecap="round" opacity="0.3"/>
<g transform="rotate(20 180 110)">
<rect x="174" y="66" width="12" height="76" rx="2" fill="{AMBER}" {LINE}/>
<path d="M174 142 L180 156 L186 142 Z" fill="#F2E2C6" {LINE}/>
<path d="M178.5 151 L180 156 L181.5 151 Z" fill="{INK}"/>
<rect x="174" y="58" width="12" height="9" rx="2" fill="{BLUSH}" {LINE}/>
</g>
<path d="M52 150 C44 140 46 128 56 124 C60 134 60 142 52 150 Z" fill="{TEAL}" {LINE}/>
<path d="M54 166 L52 150" fill="none" {LINE}/>
"""
svg("no-open-shifts", no_open, "no open shifts")

offline = f"""
{wash(120, 112, 96, 76, 6)}
<path d="M24 146 C48 156 64 118 88 120" fill="none" stroke="{INK}" stroke-width="3.4" stroke-linecap="round"/>
<rect x="86" y="104" width="30" height="30" rx="7" fill="{WHITE}" {LINE}/>
<path d="M116 112 L128 112 M116 126 L128 126" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>
<rect x="150" y="96" width="46" height="46" rx="11" fill="{WHITE}" {LINE}/>
{speckle((154, 100, 192, 138), 14, 61)}
<rect x="164" y="108" width="5" height="9" rx="2" fill="{INK}"/>
<rect x="177" y="108" width="5" height="9" rx="2" fill="{INK}"/>
<path d="M196 132 C210 144 210 160 218 174" fill="none" stroke="{INK}" stroke-width="3.4" stroke-linecap="round"/>
<path d="M136 100 L140 94 M139 119 L146 119 M136 138 L140 144" fill="none" stroke="{TEAL}" stroke-width="2.4" stroke-linecap="round"/>
<path d="M34 64 C40 56 52 56 56 62 C64 58 74 64 70 72 L36 72 C30 72 30 66 34 64 Z" fill="{WHITE}" {LINE} opacity="0.9"/>
"""
svg("offline", offline, "offline")

setup = f"""
{wash(120, 112, 98, 78, 7)}
<path d="M30 168 C90 165 150 170 210 166" fill="none" {LINE}/>
<rect x="58" y="78" width="124" height="88" fill="{WHITE}" {LINE}/>
{speckle((60, 96, 180, 164), 30, 71, opacity=0.35)}
<rect x="94" y="46" width="52" height="18" rx="4" fill="{WHITE}" {LINE}/>
<path d="M100 64 L100 78 M140 64 L140 78" fill="none" {LINE}/>
"""
x = 50
cols = [TEAL, WHITE] * 5
for i in range(7):
    w = 20
    fill = TEAL if i % 2 == 0 else WHITE
    setup += f'<path d="M{x} 78 L{x + w} 78 L{x + w} 94 Q{x + w / 2} 104 {x} 94 Z" fill="{fill}" {LINE}/>\n'
    x += w
setup += f"""
<rect x="72" y="108" width="44" height="38" rx="2" fill="{WASH}" {LINE}/>
<path d="M94 108 L94 146 M72 127 L116 127" fill="none" {LINE} opacity="0.7"/>
<rect x="128" y="108" width="34" height="58" rx="2" fill="{BLUSH}" {LINE}/>
<circle cx="155" cy="138" r="2.4" fill="{INK}"/>
<path d="M190 166 L186 148 L204 148 L200 166 Z" fill="{WHITE}" {LINE}/>
<path d="M195 148 C188 134 190 124 196 118 C202 126 202 138 195 148 Z" fill="{TEAL}" {LINE}/>
"""
svg("first-setup", setup, "setting up the business")

paused = f"""
{wash(120, 112, 94, 78, 8)}
<path d="M30 170 C90 166 150 171 210 167" fill="none" {LINE}/>
<path d="M120 0 L120 26" fill="none" {LINE}/>
<path d="M104 40 L136 40 L128 26 L112 26 Z" fill="{TEAL}" {LINE}/>
<path d="M178 40 C168 46 166 62 176 70 C184 76 196 74 200 66 C190 68 180 62 180 52 C180 46 182 42 178 40 Z" fill="{AMBER}" {LINE}/>
<path d="M120 128 L120 166 M100 168 L140 168" fill="none" {LINE}/>
<ellipse cx="120" cy="124" rx="52" ry="9" fill="{WHITE}" {LINE}/>
<rect x="94" y="106" width="52" height="9" rx="2" fill="{BLUSH}" {LINE}/>
<path d="M98 106 L92 68 M142 106 L148 68 M108 106 L106 74 M132 106 L134 74" fill="none" {LINE}/>
<path d="M146 112 L150 152 L158 152 L154 112" fill="{BLUSH}" {LINE}/>
"""
svg("paused", paused, "workspace paused")
