// The 24-hour dial as Home draws it (HomeShiftDetails.swift ShiftDial): midnight at the top, clockwise, the shift as one
// teal arc, a coral dot for now. Used at every size so the mocks share one time language.
function pt(cx, cy, r, h) { const a = (h / 24) * 2 * Math.PI - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
function arc(cx, cy, r, h0, h1) {
  const [x0, y0] = pt(cx, cy, r, h0), [x1, y1] = pt(cx, cy, r, h1);
  const large = ((h1 - h0 + 24) % 24) > 12 ? 1 : 0;
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
}
// opts: size, start, end, now (hours, decimals ok), track, arcColor, width, ticks, label (html in centre), sub, done (share of shift done)
function dial(o) {
  const s = o.size || 120, c = s / 2, w = o.width || Math.max(3, s * 0.085), r = c - w / 2 - (o.pad ?? 2);
  const track = o.track || '#ECEEEF', col = o.arcColor || '#0B6E69';
  let g = `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true">`;
  g += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${track}" stroke-width="${w}"/>`;
  if (o.ticks) for (let h = 0; h < 24; h += 6) { const [a, b] = pt(c, c, r - w * 1.15, h), [x, y] = pt(c, c, r - w * 1.75, h);
    g += `<line x1="${a}" y1="${b}" x2="${x}" y2="${y}" stroke="${o.tickColor || '#C9CED1'}" stroke-width="1.5" stroke-linecap="round"/>`; }
  if (o.done !== undefined) {
    const mid = o.start + (((o.end - o.start + 24) % 24) * o.done);
    g += `<path d="${arc(c, c, r, o.start, o.end)}" fill="none" stroke="${o.arcFaint || 'rgba(11,110,105,.28)'}" stroke-width="${w}" stroke-linecap="round"/>`;
    g += `<path d="${arc(c, c, r, o.start, mid)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  } else g += `<path d="${arc(c, c, r, o.start, o.end)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  if (o.now !== undefined) { const [x, y] = pt(c, c, r, o.now); g += `<circle cx="${x}" cy="${y}" r="${w * 0.62}" fill="#FF6B5E" stroke="${o.nowRing || '#fff'}" stroke-width="${Math.max(1.5, w * 0.3)}"/>`; }
  g += `</svg>`;
  return `<div style="position:relative;width:${s}px;height:${s}px;flex:none">${g}${o.label ? `<div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center">${o.label}</div>` : ''}</div>`;
}
