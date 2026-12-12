import SwiftUI

/// Direction B tokens (src/app/b-tokens.css, DESIGN.MD). Each colour follows the system appearance: the light value is
/// the approved Direction B token, unchanged; the dark value and its contrast are in docs/design/dark-mode.md. A third
/// value, where given, is for dark with Increase Contrast.
enum NV {
    enum Color {
        /// Teal for words, icons, rings and dots. In dark it lifts to stay 4.5:1 on every surface.
        static let teal = SwiftUI.Color(light: 0x0B6E69, dark: 0x5EC4B9, darkContrast: 0x7AD3C9)
        /// Solid teal that carries white words or a white mark (buttons, checked boxes, swipe actions). In dark it stays
        /// deep enough for white to hold 4.5:1.
        static let tealFill = SwiftUI.Color(light: 0x0B6E69, dark: 0x0F7D76, darkContrast: 0x0B6E69)
        static let tealPress = SwiftUI.Color(light: 0x095E5A, dark: 0x0C6A64)
        static let teal50 = SwiftUI.Color(light: 0xE8F3F1, dark: 0x143331)
        static let tealEdge = SwiftUI.Color(light: 0xC5DEDB, dark: 0x23514D)
        static let canvas = SwiftUI.Color(light: 0xF2F5F4, dark: 0x0E1312)
        /// Surface 1: cards and sheets.
        static let card = SwiftUI.Color(light: 0xFFFFFF, dark: 0x171D1D)
        /// Surface 2: a button or control that sits on a card. White in light, a step lighter than the card in dark.
        static let raised = SwiftUI.Color(light: 0xFFFFFF, dark: 0x1F2626)
        /// The selected segment's thumb on a quiet track: white in light, a lifted grey in dark (ink on it 8.88).
        static let thumb = SwiftUI.Color(light: 0xFFFFFF, dark: 0x384141)
        static let ink = SwiftUI.Color(light: 0x111517, dark: 0xE8EDEC, darkContrast: 0xF4F7F6)
        static let ink2 = SwiftUI.Color(light: 0x3F464B, dark: 0xB9C2C0, darkContrast: 0xD3DAD8)
        static let grey = SwiftUI.Color(light: 0x6A7176, dark: 0x9AA3A1, darkContrast: 0xB7BFBD)
        static let line = SwiftUI.Color(light: 0xECEEEF, dark: 0x283030, darkContrast: 0x3D4747)
        static let quiet = SwiftUI.Color(light: 0xF0F2F3, dark: 0x222929, darkContrast: 0x2A3232)
        /// Row chevrons and the outbound-link glyph: present without competing with the row's text.
        static let chevron = SwiftUI.Color(light: 0xB5BBBF, dark: 0x5F6867, darkContrast: 0x7F8886)
        /// Grey text on a tinted or canvas fill (DESIGN.MD contrast tokens, --b-grey-on-fill).
        static let greyOnFill = SwiftUI.Color(light: 0x5E666B, dark: 0xA3ACAA, darkContrast: 0xBDC5C3)
        /// A grey fill under a white mark (a locked checkbox). White on it: 5.85 light, 6.18 dark.
        static let greyFill = SwiftUI.Color(light: 0x5E666B, dark: 0x5A6362)
        /// Secondary text on the teal band and in its glass tiles: white (--b-on-band-2), so it holds 4.5:1 under the
        /// band's highlight. Hierarchy comes from size and weight.
        static let onBand = SwiftUI.Color.white
        /// The selected choice on the band (a day, a segment): white in light, soft white in dark, with deep teal words.
        static let bandPill = SwiftUI.Color(light: 0xFFFFFF, dark: 0xE2EEEC)
        static let bandPillInk = SwiftUI.Color(light: 0x0B6E69, dark: 0x0A5A55)
        /// An example shown in an empty field, where it carries meaning (Tablet name): the secondary grey, readable at
        /// 4.96:1 on white and 6.6:1 on the dark card, yet lighter than typed ink. iOS's placeholder grey read 1.72:1
        /// (UI-22, Dec 12, 2026).
        static let fieldHint = grey
        static let fieldEdge = SwiftUI.Color(light: 0x838A8F, dark: 0x77807E, darkContrast: 0x9AA3A1)
        static let coral = SwiftUI.Color(light: 0xFF6B5E, dark: 0xFF7A6E)
        static let amber = SwiftUI.Color(light: 0x8A4B00, dark: 0xF0B45A, darkContrast: 0xF6C77E)
        static let amber50 = SwiftUI.Color(light: 0xFDF3E4, dark: 0x372811)
        static let red = SwiftUI.Color(light: 0xB42318, dark: 0xFF8A80, darkContrast: 0xFFA49C)
        /// Solid red that carries white words (a destructive confirm, a Decline swipe).
        static let redFill = SwiftUI.Color(light: 0xB42318, dark: 0xC2382D)
        static let red50 = SwiftUI.Color(light: 0xFDECEA, dark: 0x3B1D1B)
        static let green = SwiftUI.Color(light: 0x1D6B45, dark: 0x74CF9E, darkContrast: 0x92DDB4)
        /// Solid green that carries a white check.
        static let greenFill = SwiftUI.Color(light: 0x1D6B45, dark: 0x1F7A50)
        static let green50 = SwiftUI.Color(light: 0xE7F4EC, dark: 0x15301F)
        static let disabledFill = SwiftUI.Color(light: 0xF0F2F3, dark: 0x222929)
        static let disabledText = SwiftUI.Color(light: 0x8C9397, dark: 0x6F7876)
        /// Shadow colour. Dark surfaces show depth by lightness, so in dark the shadow is plain black and mostly unseen.
        static let shadow = SwiftUI.Color(light: 0x102826, dark: 0x000000)
        /// A pressed row's wash: 4% ink in light, 6% white in dark.
        static let rowPress = SwiftUI.Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? UIColor(white: 1, alpha: 0.06) : UIColor(red: 16 / 255, green: 24 / 255, blue: 32 / 255, alpha: 0.04)
        })
        /// Base for hairline edges, always used with an opacity: teal-black in light, white in dark.
        static let hairline = SwiftUI.Color(light: 0x102826, dark: 0xFFFFFF)
        /// The teal band behind each screen's header (160°, #0C726C → #0B6E69 → #08504C).
        static let band = LinearGradient(stops: [.init(color: SwiftUI.Color(hex: 0x0C726C), location: 0),
                                                 .init(color: SwiftUI.Color(hex: 0x0B6E69), location: 0.4),
                                                 .init(color: SwiftUI.Color(hex: 0x08504C), location: 1)],
                                         startPoint: UnitPoint(x: 0.33, y: 0), endPoint: UnitPoint(x: 0.67, y: 1))
        /// The hero band's stops. Dark deepens the teal so the top of the screen isn't the brightest thing on it.
        enum Band {
            static let top = SwiftUI.Color(light: 0x0E7A74, dark: 0x0A5853)
            static let mid = SwiftUI.Color(light: 0x0B6E69, dark: 0x094F4B)
            static let deep = SwiftUI.Color(light: 0x06403C, dark: 0x04302D)
            static let glow = SwiftUI.Color(light: 0x3FB3A8, dark: 0x2E8A82)
            static let shade = SwiftUI.Color(light: 0x05302E, dark: 0x021E1C)
            /// Selected day numbers on a band pill.
            static let dayInk = SwiftUI.Color(light: 0x0B3B38, dark: 0x0B3B38)
        }
    }

    enum Radius { static let card: CGFloat = 22; static let field: CGFloat = 14; static let button: CGFloat = 10; static let small: CGFloat = 8 }
    /// Every button you press to do something (DESIGN.MD, Jose's pick Nov 21, 2026): 10 pt continuous corners, 8 pt at
    /// 36 pt and smaller. Choices, filters, badges and handles stay capsules.
    static let buttonShape = RoundedRectangle(cornerRadius: Radius.button, style: .continuous)
    static let smallButtonShape = RoundedRectangle(cornerRadius: Radius.small, style: .continuous)
    enum Space {
        static let gutter: CGFloat = 14; static let inset: CGFloat = 18; static let cardGap: CGFloat = 12
        /// The one hairline indent between rows that lead with a mark (a glyph, date key or face): the row's text edge,
        /// the 36 pt mark and its 12 pt gap past the card inset (clean-up pass, Dec 10, 2026).
        static let rowText: CGFloat = inset + 48
    }
    /// HIG touch target; Direction B uses 48 for primary touch controls.
    static let target: CGFloat = 44
    static let touch: CGFloat = 48

    /// Inter at the Direction B scale, scaled with Dynamic Type through the matching text style.
    enum Font {
        static func inter(_ size: CGFloat, _ weight: SwiftUI.Font.Weight = .regular, relativeTo style: SwiftUI.Font.TextStyle) -> SwiftUI.Font {
            .custom("Inter", size: size, relativeTo: style).weight(weight)
        }
        static let display = inter(30, .bold, relativeTo: .largeTitle)
        /// Hero title on teal (mock `.big`, 34/40 bold, -0.03em).
        static let hero = inter(34, .bold, relativeTo: .largeTitle)
        static let cardTitle = inter(17, .bold, relativeTo: .headline)
        static let rowTitle = inter(15.5, .semibold, relativeTo: .body)
        static let figure = inter(24, .bold, relativeTo: .title)
        static let title = inter(20, .semibold, relativeTo: .title2)
        static let titleSmall = inter(17, .semibold, relativeTo: .headline)
        static let body = inter(15.5, .regular, relativeTo: .body)
        static let bodyStrong = inter(15.5, .semibold, relativeTo: .body)
        static let bodySmall = inter(14.5, .regular, relativeTo: .subheadline)
        static let bodySmallStrong = inter(14.5, .semibold, relativeTo: .subheadline)
        static let meta = inter(13.5, .regular, relativeTo: .footnote)
        static let metaStrong = inter(13.5, .semibold, relativeTo: .footnote)
        static let caption = inter(12.5, .medium, relativeTo: .caption)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }

    /// A colour that follows the appearance: light, dark, and dark with Increase Contrast (dark when not given).
    init(light: UInt32, dark: UInt32, darkContrast: UInt32? = nil) {
        self.init(uiColor: UIColor { traits in
            guard traits.userInterfaceStyle == .dark else { return UIColor(hex: light) }
            return UIColor(hex: traits.accessibilityContrast == .high ? darkContrast ?? dark : dark)
        })
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

/// Card surface: white, 22pt corners, Direction B elevation-1. In dark the shadow is unseen; the lighter surface and a
/// faint white edge carry the lift.
struct CardSurface: ViewModifier {
    var padding: CGFloat = NV.Space.inset
    @Environment(\.colorScheme) private var scheme
    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            // The elevation sits on the surface alone: a shadow on the whole card would also draw a soft halo around
            // every word in it, which blurs the text and lowers its contrast.
            .background {
                RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous).fill(NV.Color.card)
                    .shadow(color: NV.Color.shadow.opacity(0.06), radius: 1, y: 1)
                    .shadow(color: NV.Color.shadow.opacity(0.10), radius: 14, y: 12)
            }
            .overlay(RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous).strokeBorder(NV.Color.hairline.opacity(scheme == .dark ? 0.07 : 0.05), lineWidth: 1))
    }
}

extension View {
    func card(padding: CGFloat = NV.Space.inset) -> some View { modifier(CardSurface(padding: padding)) }
}

/// Press feedback: scale to .96 over 150 ms; none when Reduce Motion is on.
///
/// The styles here read the environment (enabled, Reduce Motion) in the view they return, not in the style itself: a
/// style built inside another style (HoldStyle, QuietButtonStyle, ActionStyle, AnyButtonStyle) is never installed on a
/// view, so its own @Environment read only the defaults, and a disabled button could look enabled (Codex Build 9
/// verification, Dec 10, 2026: SwiftUI's environment warning on Time).
struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Look(configuration: configuration) }
    private struct Look: View {
        let configuration: Configuration
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        var body: some View {
            configuration.label
                .scaleEffect(configuration.isPressed && !reduceMotion ? 0.96 : 1)
                .opacity(configuration.isPressed && reduceMotion ? 0.7 : 1)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: configuration.isPressed)
        }
    }
}

/// Filled teal pill, 48pt high. Pass busy while a command sends and after it is done: the pill keeps its teal fill and
/// width under the white spinner and check, so the wait reads as progress, not as disabled.
struct PrimaryButtonStyle: ButtonStyle {
    var busy = false
    func makeBody(configuration: Configuration) -> some View { Look(configuration: configuration, busy: busy) }
    private struct Look: View {
        let configuration: Configuration
        let busy: Bool
        @Environment(\.isEnabled) private var enabled
        var body: some View {
        configuration.label
            .font(NV.Font.bodyStrong)
            .foregroundStyle(enabled || busy ? .white : NV.Color.disabledText)
            .padding(.vertical, 8) // Room above and below the word at large text; 44 pt still governs at default sizes.
            .frame(maxWidth: .infinity, minHeight: NV.touch)
            .padding(.horizontal, 20)
            .background(NV.buttonShape.fill(busy ? NV.Color.tealPress : enabled ? (configuration.isPressed ? NV.Color.tealPress : NV.Color.tealFill) : NV.Color.disabledFill)
                .shadow(color: NV.Color.tealFill.opacity(enabled && !configuration.isPressed ? 0.28 : 0), radius: 10, y: 6)) // The glow is the button's, not the words'.
            // A light top edge and the teal glow (DESIGN.MD 1A). Full width, so it darkens on press and never scales.
            .overlay(NV.buttonShape.strokeBorder(LinearGradient(colors: [.white.opacity(enabled ? 0.28 : 0), .clear], startPoint: .top, endPoint: .center), lineWidth: 1))
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
        }
    }
}

/// Secondary action (DESIGN.MD 1A): white, one hairline and a soft lift, ink words. A destructive one passes red words
/// and a red hairline. Full width, so the press tints at once (4% of its words' colour) and never scales.
struct SecondaryButtonStyle: ButtonStyle {
    var tint: Color = NV.Color.ink
    var edge: Color = NV.Color.hairline.opacity(0.14)
    func makeBody(configuration: Configuration) -> some View { Look(configuration: configuration, tint: tint, edge: edge) }
    private struct Look: View {
        let configuration: Configuration
        let tint: Color
        let edge: Color
        @Environment(\.isEnabled) private var enabled
        var body: some View {
        configuration.label
            .font(NV.Font.bodyStrong)
            .foregroundStyle(enabled ? tint : NV.Color.disabledText)
            .padding(.vertical, 8) // Room above and below the word at large text; 44 pt still governs at default sizes.
            .frame(maxWidth: .infinity, minHeight: NV.touch)
            .padding(.horizontal, 20)
            .background(NV.buttonShape.fill(NV.Color.raised).overlay(NV.buttonShape.fill(tint.opacity(configuration.isPressed ? 0.06 : 0)))
                .shadow(color: NV.Color.shadow.opacity(configuration.isPressed ? 0.03 : 0.07), radius: 6, y: 3)) // On the button, not the words.
            .overlay(NV.buttonShape.strokeBorder(edge, lineWidth: 1))
        }
    }
}

/// The same white surface sized to its words: a note's action, a row's action. Compact, so it scales to 0.96.
struct SurfaceButtonStyle: ButtonStyle {
    var compact = true
    var tint: Color = NV.Color.ink
    func makeBody(configuration: Configuration) -> some View { Look(configuration: configuration, tint: tint) }
    private struct Look: View {
        let configuration: Configuration
        let tint: Color
        @Environment(\.accessibilityReduceMotion) private var reduceMotion
        var body: some View {
        configuration.label
            .font(NV.Font.bodySmallStrong)
            .foregroundStyle(tint)
            .padding(.horizontal, 18)
            .frame(minHeight: NV.target)
            .background(NV.buttonShape.fill(NV.Color.raised).overlay(NV.buttonShape.fill(tint.opacity(configuration.isPressed ? 0.06 : 0)))
                .shadow(color: NV.Color.shadow.opacity(configuration.isPressed ? 0.03 : 0.07), radius: 6, y: 3)) // On the button, not the words.
            .overlay(NV.buttonShape.strokeBorder(NV.Color.hairline.opacity(0.14), lineWidth: 1))
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.96 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: configuration.isPressed)
        }
    }
}

/// Phosphor icon from the asset catalog (generated by tools/icons.mjs). Always decorative unless labelled by its caller.
struct Icon: View {
    let name: String
    var size: CGFloat = 20
    var filled = false
    @ScaledMetric private var scale: CGFloat = 1

    init(_ name: String, size: CGFloat = 20, filled: Bool = false) {
        self.name = name; self.size = size; self.filled = filled
    }

    var body: some View {
        Image("Icons/\(name)\(filled ? ".fill" : "")")
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(width: size * min(scale, 1.6), height: size * min(scale, 1.6))
            .accessibilityHidden(true)
    }
}

/// 36pt tinted circle holding an icon (Direction B list and tile glyph).
struct IconBadge: View {
    let name: String
    var tint: Color = NV.Color.teal
    var fill: Color = NV.Color.teal50
    @ScaledMetric(relativeTo: .body) private var side: CGFloat = 36
    var body: some View {
        Icon(name, size: 18).foregroundStyle(tint)
            .frame(width: min(side, 48), height: min(side, 48)) // Grows a little with text, never crowding the row.
            .background(Circle().fill(fill))
    }
}

/// Status label (DESIGN.MD premium pass): one 6pt dot in the tone's colour, then the words in ink2 600. No pill.
struct StatusChip: View {
    /// `off`: something turned off on purpose (a break type, a policy), a grey dot: not a problem, not waiting.
    enum Tone { case info, wait, done, stop, off }
    let text: LocalizedStringKey
    let tone: Tone
    @Environment(\.surfaceInk) private var surface
    var body: some View {
        let ink: Color = switch tone {
        case .info: surface.accent
        case .wait: surface.warning
        case .done: surface.success
        case .stop: NV.Color.red
        case .off: surface.grey
        }
        HStack(spacing: 6) {
            Circle().fill(ink).frame(width: 6, height: 6).accessibilityHidden(true)
            Text(text).font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(surface.ink2)
        }
        .frame(minHeight: 22)
    }
}
