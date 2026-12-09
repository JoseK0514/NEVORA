# Dark mode for the iPhone app

Status: draft for Jose's review, December 8, 2026. iPhone only (`native/ios-employee`, Owner and Employee). The web stays
light only, and DESIGN.MD's "light only" line still holds there. When Jose approves, DESIGN.MD gets a dated refinement
pointing here.

## What doesn't change

- Light mode. Every light value below is the approved Direction B token, unchanged, so light screens are pixel for
  pixel what they were.
- The brand: Inter, Phosphor bold icons, the teal band at the top of every screen, the NEVORA wordmark alone, 22 pt
  cards, 10 pt buttons, capsules only for chips, segments, counts, avatars and handles.
- Status meanings: red stops you, amber means wait or check, green is done, teal is information.
- The DESIGN.MD rule that solid teal fills carry white words. Dark keeps it.

## How it switches

The app follows the iPhone's Appearance setting (Settings > Display & Brightness). The Info.plist no longer forces
Light. There's no in-app switch in this release; see "Proposed: an in-app choice" below.

Each `NV.Color` token is a `UIColor { traits in … }` with a light value, a dark value and, for text and outlines, a
brighter dark value for Increase Contrast. Screens that use tokens convert with no change of their own.

## Principles

1. **Elevation by lightness, not shadow.** Three surfaces step up in lightness: canvas, card, raised. Shadows stay in
   the code but turn black, so they mostly vanish; a faint white edge on cards and buttons shows where a surface ends.
2. **Off-white text.** Ink is `#E8EDEC`, not pure white, so long text doesn't glare.
3. **Two teals.** A bright teal for words, icons and indicators (it has to clear 4.5:1 on dark surfaces), and a deep
   solid teal for buttons and checked boxes (white words have to clear 4.5:1 on it). One colour can't do both: the
   luminance windows don't overlap.
4. **Accents lift and soften.** Amber, red and green move up in lightness and down in saturation, so they read on dark
   without vibrating. Their tints become deep, low-chroma washes.
5. **Neutrals keep the teal cast.** Light Direction B greys lean teal (`#F2F5F4` canvas). Dark surfaces lean the same
   way (`#0E1312`, `#171D1D`), so dark NEVORA still feels like NEVORA and not stock iOS grey.

## Tokens

Contrast is the WCAG 2.2 ratio, measured from the hex values (script: `cr.py` method, sRGB relative luminance). Text
tokens need 4.5:1; outlines and indicators 3:1; chevrons and disabled words are exempt in both modes, as before.

| Token | Role | Light | Dark | Dark + Increase Contrast | Measured contrast (light / dark) |
|---|---|---|---|---|---|
| `canvas` | Screen background (surface 0) | `#F2F5F4` | `#0E1312` | same | n/a |
| `card` | Cards and sheets (surface 1) | `#FFFFFF` | `#171D1D` | same | on canvas 1.10 / 1.10 |
| `raised` | New. Buttons and controls on a card (surface 2) | `#FFFFFF` | `#1F2626` | same | on card 1.00 / 1.11 |
| `quiet` | Inset fills, skeleton bones, tracks | `#F0F2F3` | `#222929` | `#2A3232` | on card 1.12 / 1.15 |
| `line` | Solid dividers | `#ECEEEF` | `#283030` | `#3D4747` | on card 1.16 / 1.26 |
| `ink` | Titles and body text | `#111517` | `#E8EDEC` | `#F4F7F6` (15.84 on card) | on card 18.37 / 14.44; on raised 18.37 / 13.02; on canvas 16.74 / 15.85 |
| `ink2` | Secondary text | `#3F464B` | `#B9C2C0` | `#D3DAD8` (12.03 on card) | on card 9.59 / 9.38; on raised 9.59 / 8.46; on quiet 8.54 / 8.14 |
| `grey` | Meta text | `#6A7176` | `#9AA3A1` | `#B7BFBD` (9.11 on card) | on card 4.96 / 6.61; on raised 4.96 / 5.96 |
| `greyOnFill` | Meta text on canvas or a tint | `#5E666B` | `#A3ACAA` | `#BDC5C3` (10.65 on canvas) | on canvas 5.33 / 8.07; on quiet 5.21 / 6.38; on teal50 5.16 / 5.84 |
| `greyFill` | Fill under a white mark (locked checkbox) | `#5E666B` | `#5A6362` | same | white on it 5.85 / 6.18 |
| `teal` | Teal words, icons, rings, dots | `#0B6E69` | `#5EC4B9` | `#7AD3C9` (9.75 on card) | on card 6.09 / 8.19; on raised 6.09 / 7.39; on teal50 5.37 / 6.51 |
| `tealFill` | New. Solid teal under white words | `#0B6E69` | `#0F7D76` | `#0B6E69` | white on it 6.09 / 4.98; on canvas 5.55 / 3.76 |
| `tealPress` | Pressed solid teal | `#095E5A` | `#0C6A64` | same | white on it 7.61 / 6.44 |
| `teal50` | Teal tint (badges, info notes) | `#E8F3F1` | `#143331` | same | n/a |
| `tealEdge` | Teal hairline | `#C5DEDB` | `#23514D` | same | n/a |
| `fieldEdge` | Field and radio outlines (UI, 3:1) | `#838A8F` | `#77807E` | `#9AA3A1` | on card 3.50 / 4.21; on raised 3.50 / 3.79 |
| `chevron` | Row chevrons (decorative, as in light) | `#B5BBBF` | `#5F6867` | `#7F8886` | on card 1.94 / 2.98 |
| `amber` | Wait or check | `#8A4B00` | `#F0B45A` | `#F6C77E` (10.89 on card) | on card 6.80 / 9.25; on amber50 6.19 / 7.72 |
| `amber50` | Amber tint | `#FDF3E4` | `#372811` | same | n/a |
| `red` | Stop, errors, destructive words | `#B42318` | `#FF8A80` | `#FFA49C` (8.98 on card) | on card 6.57 / 7.48; on raised 6.57 / 6.75; on red50 5.75 / 6.68 |
| `redFill` | New. Solid red under white words | `#B42318` | `#C2382D` | same | white on it 6.57 / 5.39; on card 6.57 / 3.17 |
| `red50` | Red tint | `#FDECEA` | `#3B1D1B` | same | n/a |
| `green` | Done | `#1D6B45` | `#74CF9E` | `#92DDB4` (10.75 on card) | on card 6.48 / 9.07; on green50 5.72 / 7.57 |
| `greenFill` | New. Solid green under a white check | `#1D6B45` | `#1F7A50` | same | white on it 6.48 / 5.31; on card 6.48 / 3.22 |
| `green50` | Green tint | `#E7F4EC` | `#15301F` | same | n/a |
| `disabledFill` | Disabled control | `#F0F2F3` | `#222929` | same | n/a |
| `disabledText` | Disabled words (exempt, as in light) | `#8C9397` | `#6F7876` | same | on quiet 2.78 / 3.26 |
| `coral` | Brand coral (not used in the app today) | `#FF6B5E` | `#FF7A6E` | same | n/a |
| `bandPill` | New. Selected choice on the band | `#FFFFFF` | `#E2EEEC` | same | n/a |
| `bandPillInk` | New. Words on bandPill | `#0B6E69` | `#0A5A55` | same | on bandPill 6.09 / 6.78 |
| `shadow` | Shadow colour | `#102826` | `#000000` | same | n/a |
| `hairline` | New. Base for edges, always with an opacity | `#102826` | `#FFFFFF` | same | n/a |
| `onBand` | Words on the band | `#FFFFFF` | `#FFFFFF` | same | see "The band" |

### Which teal to use

- Words, icons, a selected ring, an unread dot, a progress tint: `teal`.
- A shape with white words or a white mark on it (primary button, checked box, swipe action, count capsule): `tealFill`.
  The same goes for `redFill` and `greenFill`.
- A selected pill on the band: `bandPill` with `bandPillInk` words.

## Surfaces and edges

| Surface | Light | Dark |
|---|---|---|
| Card (`.card()`) | White, two soft shadows, `#102826` edge at 5% | `#171D1D`, shadows unseen, white edge at 7% |
| Primary button | `tealFill`, white top highlight, teal glow | Same recipe on the dark `tealFill`; the glow is faint on dark |
| Secondary and surface buttons | White, `hairline` at 14%, soft lift | `raised` (`#1F2626`), white edge at 14% |
| Sheets | System sheet over `canvas` or `card` | Same tokens; iOS dims what's behind |
| Skeleton bones | `quiet` with a white 55% sweep | `quiet` with a white 10% sweep, so bones never flash brighter than the text that replaces them |

## The band

The teal hero band stays the signature at the top of every screen. In dark it deepens, so the top of the screen isn't
the brightest thing on it, and the white words gain contrast.

| Stop | Light | Dark |
|---|---|---|
| Top | `#0E7A74` | `#0A5853` |
| Mid | `#0B6E69` | `#094F4B` |
| Deep | `#06403C` | `#04302D` |
| Glow (top right, 30%) | `#3FB3A8` | `#2E8A82` |
| Shade (bottom left, 85%) | `#05302E` | `#021E1C` |

White words on the band: light 5.18 at the top stop, dark 8.29. On a glass tile (white 12% over the top stop): light
4.14, dark 6.12. The glass recipe (white 12% fill, 16% edge) is unchanged. The status bar stays light on the band in
both modes. Overscroll above the band, the saved-schedule and Time backgrounds use the same stops.

The launch screen colour (`LaunchBackground`) takes the dark mid stop, `#094F4B`, so a dark launch doesn't flash the
light teal before the first screen.

The selected day and segment pills on the band use `bandPill` (`#FFFFFF` / `#E2EEEC`) with `bandPillInk` (`#0B6E69` /
`#0A5A55`, 6.78 on the dark pill) and `Band.dayInk` (`#0B3B38`, 10.42 on the dark pill). The Team filter keeps
`tealPress` on the pill (5.42 in dark).

## Tab bar and chrome

The tab bar is iOS's own (glass on iOS 26 and later), so it picks up dark by itself. Its tint is `teal`, which lifts to
`#5EC4B9` in dark. Reduce Transparency makes iOS draw it solid; nothing in the app overrides that.

## Spot drawings

`docs/design/illustrations/dark.py` makes a dark version of each drawing and of its Increased Contrast version, and adds
both to each imageset with the dark appearance. The style rules in `illustrations/brief.md` still hold.

| Colour | Light | Dark |
|---|---|---|
| Line | `#111517` | `#DCE3E1` |
| Paper, cups, aprons (white) | `#FFFFFF` | `#273131` |
| Wash | `#E8F3F1` | `#173735` |
| Blush | `#F6DCD5` | `#5C3D37` |
| Accent teal | `#0B6E69` | `#3FA89E` |
| Amber | `#E9B44C` | `#D5A143` |
| Skin and hair | as drawn | as drawn |

## Wordmark

The wordmark is a template image tinted by the code, so it needs no dark file: white on the band in both modes, and
`ink` (off-white in dark) wherever it sits on a surface.

## Exceptions that stay light in dark

- The Clocker setup QR code and the invite QR code keep a white tile: scanners need dark modules on a light ground.

## Accessibility

- Every text token clears 4.5:1 and every outline and indicator 3:1 on each surface it's used on (table above).
- Increase Contrast (dark): ink, ink2, grey, greyOnFill, teal, amber, red, green and the outlines step brighter; the
  drawings drop the wash and speckle, as in light.
- Reduce Transparency: system chrome turns solid; the band's glass tiles are a 12% fill, legible either way.
- Dynamic Type: no size, weight or layout changes; dark is colour only.

## Proposed: an in-app choice

Not built. If Jose wants it: More > Appearance with three options, Automatic (default), Light and Dark, stored on the
phone, applied with `preferredColorScheme` at the root. Spanish: Apariencia: Automática, Clara, Oscura.

## Known gaps

- The widgets, Live Activity and notification banner extensions keep their own colours; they're not part of this pass.
- The web stays light only.
