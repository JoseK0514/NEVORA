# Two more quiet moments, same style (Dec 7, 2026): Notifications with nothing yet, Employee Requests with nothing waiting.

# Nothing yet: a service bell on the counter, waiting, a folded napkin and a small plant beside it.
bell = f"""
{wash(120, 112, 96, 76, 9)}
<path d="M30 168 C90 165 150 170 210 166" fill="none" {LINE}/>
<ellipse cx="120" cy="166" rx="46" ry="5" fill="{INK}" opacity="0.12"/>
<path d="M78 158 L78 150 C78 146 162 146 162 150 L162 158 C162 164 78 164 78 158 Z" fill="{TEAL}" {LINE}/>
<path d="M78 150 C78 154 162 154 162 150" fill="none" {LINE}/>
<path d="M88 148 C88 122 102 108 120 108 C138 108 152 122 152 148 C140 152 100 152 88 148 Z" fill="{WHITE}" {LINE}/>
{speckle((94, 116, 146, 146), 22, 91, opacity=0.4)}
<path d="M100 134 C101 124 107 117 114 114" fill="none" stroke="{TEAL}" stroke-width="2.4" stroke-linecap="round" opacity="0.6"/>
<path d="M120 108 L120 96" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>
<path d="M110 96 C110 89 130 89 130 96 C130 99 110 99 110 96 Z" fill="{AMBER}" {LINE}/>
<path d="M180 166 L186 140 L214 146 L206 168 Z" fill="{BLUSH}" {LINE}/>
<path d="M184 150 L210 155" fill="none" {LINE} opacity="0.5"/>
<path d="M44 166 L41 148 L59 148 L56 166 Z" fill="{WHITE}" {LINE}/>
<path d="M50 148 C42 136 42 124 48 116 C56 124 56 138 50 148 Z" fill="{TEAL}" {LINE}/>
<path d="M50 148 C54 138 62 132 68 132 C66 142 58 148 50 148 Z" fill="{TEAL}" {LINE}/>
"""
svg("nothing-yet", bell, "no notifications yet")

# Nothing waiting: a kitchen ticket rail with its clips empty, and the done tickets on the spike below.
rail = f"""
{wash(120, 112, 96, 78, 10)}
<path d="M30 170 C90 166 150 171 210 167" fill="none" {LINE}/>
<rect x="40" y="44" width="160" height="12" rx="6" fill="{WHITE}" {LINE}/>
{speckle((46, 46, 194, 54), 16, 101, opacity=0.35)}
<path d="M40 50 L32 50 M200 50 L208 50" fill="none" {LINE}/>
"""
for cx in (70, 104, 138, 172):
    rail += f'<path d="M{cx - 6} 56 L{cx - 5} 68 C{cx - 3} 72 {cx + 3} 72 {cx + 5} 68 L{cx + 6} 56" fill="{TEAL}" {LINE}/>\n'
rail += f"""
<ellipse cx="120" cy="164" rx="30" ry="5" fill="{INK}" opacity="0.12"/>
<path d="M92 162 C92 156 148 156 148 162 C148 168 92 168 92 162 Z" fill="{AMBER}" {LINE}/>
<path d="M120 160 L120 92" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>
<path d="M96 148 L142 140 L146 156 L100 162 Z" fill="{WHITE}" {LINE}/>
<path d="M94 134 L140 130 L142 146 L96 150 Z" fill="{BLUSH}" {LINE}/>
<path d="M98 120 L144 124 L142 138 L96 136 Z" fill="{WHITE}" {LINE}/>
<path d="M104 128 L134 130 M106 144 L130 141" fill="none" stroke="{INK}" stroke-width="1.6" stroke-linecap="round" opacity="0.35"/>
<path d="M172 168 L168 146 L192 146 L188 168 Z" fill="{WHITE}" {LINE}/>
<path d="M176 146 L173 112 M184 146 L189 108" fill="none" stroke="{INK}" stroke-width="4.5" stroke-linecap="round"/>
<path d="M176 146 L173 112" fill="none" stroke="{TEAL}" stroke-width="2" stroke-linecap="round"/>
<path d="M184 146 L189 108" fill="none" stroke="{BLUSH}" stroke-width="2" stroke-linecap="round"/>
"""
svg("nothing-waiting", rail, "no requests waiting")
