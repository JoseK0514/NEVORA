import SwiftUI

/// Direction B tokens (src/app/b-tokens.css, DESIGN.MD). Light mode only.
enum NV {
    enum Color {
        static let teal = SwiftUI.Color(hex: 0x0B6E69)
        static let tealPress = SwiftUI.Color(hex: 0x095E5A)
        static let teal50 = SwiftUI.Color(hex: 0xE8F3F1)
        static let tealEdge = SwiftUI.Color(hex: 0xC5DEDB)
        static let canvas = SwiftUI.Color(hex: 0xF2F5F4)
        static let card = SwiftUI.Color.white
        static let ink = SwiftUI.Color(hex: 0x111517)
        static let ink2 = SwiftUI.Color(hex: 0x3F464B)
        static let grey = SwiftUI.Color(hex: 0x6A7176)
        static let line = SwiftUI.Color(hex: 0xECEEEF)
        static let quiet = SwiftUI.Color(hex: 0xF0F2F3)
        /// Row chevrons and the outbound-link glyph: present without competing with the row's text.
        static let chevron = SwiftUI.Color(hex: 0xB5BBBF)
        /// Grey text on a tinted or canvas fill (DESIGN.MD contrast tokens, --b-grey-on-fill).
        static let greyOnFill = SwiftUI.Color(hex: 0x5E666B)
        /// Secondary text on the teal band and in its glass tiles: white (--b-on-band-2), so it holds 4.5:1 under the
        /// band's highlight. Hierarchy comes from size and weight.
        static let onBand = SwiftUI.Color.white
        static let fieldEdge = SwiftUI.Color(hex: 0x838A8F)
        static let coral = SwiftUI.Color(hex: 0xFF6B5E)
        static let amber = SwiftUI.Color(hex: 0x8A4B00)
        static let amber50 = SwiftUI.Color(hex: 0xFDF3E4)
        static let red = SwiftUI.Color(hex: 0xB42318)
        static let red50 = SwiftUI.Color(hex: 0xFDECEA)
        static let green = SwiftUI.Color(hex: 0x1D6B45)
        static let green50 = SwiftUI.Color(hex: 0xE7F4EC)
        static let disabledFill = SwiftUI.Color(hex: 0xF0F2F3)
        static let disabledText = SwiftUI.Color(hex: 0x8C9397)
        static let shadow = SwiftUI.Color(red: 16 / 255, green: 40 / 255, blue: 38 / 255)
        /// The teal band behind each screen's header (160°, #0C726C → #0B6E69 → #08504C).
        static let band = LinearGradient(stops: [.init(color: SwiftUI.Color(hex: 0x0C726C), location: 0),
                                                 .init(color: SwiftUI.Color(hex: 0x0B6E69), location: 0.4),
                                                 .init(color: SwiftUI.Color(hex: 0x08504C), location: 1)],
                                         startPoint: UnitPoint(x: 0.33, y: 0), endPoint: UnitPoint(x: 0.67, y: 1))
    }

    enum Radius { static let card: CGFloat = 22; static let field: CGFloat = 14; static let button: CGFloat = 10; static let small: CGFloat = 8 }
    /// Every button you press to do something (DESIGN.MD, Jose's pick Nov 21, 2026): 10 pt continuous corners, 8 pt at
    /// 36 pt and smaller. Choices, filters, badges and handles stay capsules.
    static let buttonShape = RoundedRectangle(cornerRadius: Radius.button, style: .continuous)
    static let smallButtonShape = RoundedRectangle(cornerRadius: Radius.small, style: .continuous)
    enum Space { static let gutter: CGFloat = 14; static let inset: CGFloat = 18; static let cardGap: CGFloat = 12 }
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
}

/// Card surface: white, 22pt corners, Direction B elevation-1.
struct CardSurface: ViewModifier {
    var padding: CGFloat = NV.Space.inset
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
            .overlay(RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous).strokeBorder(NV.Color.shadow.opacity(0.05), lineWidth: 1))
    }
}

extension View {
    func card(padding: CGFloat = NV.Space.inset) -> some View { modifier(CardSurface(padding: padding)) }
}

/// Press feedback: scale to .96 over 150 ms; none when Reduce Motion is on.
struct PressableStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.96 : 1)
            .opacity(configuration.isPressed && reduceMotion ? 0.7 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// Filled teal pill, 48pt high. Pass busy while a command sends and after it is done: the pill keeps its teal fill and
/// width under the white spinner and check, so the wait reads as progress, not as disabled.
struct PrimaryButtonStyle: ButtonStyle {
    var busy = false
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(NV.Font.bodyStrong)
            .foregroundStyle(enabled || busy ? .white : NV.Color.disabledText)
            .padding(.vertical, 8) // Room above and below the word at large text; 44 pt still governs at default sizes.
            .frame(maxWidth: .infinity, minHeight: NV.touch)
            .padding(.horizontal, 20)
            .background(NV.buttonShape.fill(busy ? NV.Color.tealPress : enabled ? (configuration.isPressed ? NV.Color.tealPress : NV.Color.teal) : NV.Color.disabledFill)
                .shadow(color: NV.Color.teal.opacity(enabled && !configuration.isPressed ? 0.28 : 0), radius: 10, y: 6)) // The glow is the button's, not the words'.
            // A light top edge and the teal glow (DESIGN.MD 1A). Full width, so it darkens on press and never scales.
            .overlay(NV.buttonShape.strokeBorder(LinearGradient(colors: [.white.opacity(enabled ? 0.28 : 0), .clear], startPoint: .top, endPoint: .center), lineWidth: 1))
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Secondary action (DESIGN.MD 1A): white, one hairline and a soft lift, ink words. A destructive one passes red words
/// and a red hairline. Full width, so the press tints at once (4% of its words' colour) and never scales.
struct SecondaryButtonStyle: ButtonStyle {
    var tint: Color = NV.Color.ink
    var edge: Color = NV.Color.shadow.opacity(0.14)
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(NV.Font.bodyStrong)
            .foregroundStyle(enabled ? tint : NV.Color.disabledText)
            .padding(.vertical, 8) // Room above and below the word at large text; 44 pt still governs at default sizes.
            .frame(maxWidth: .infinity, minHeight: NV.touch)
            .padding(.horizontal, 20)
            .background(NV.buttonShape.fill(NV.Color.card).overlay(NV.buttonShape.fill(tint.opacity(configuration.isPressed ? 0.06 : 0)))
                .shadow(color: NV.Color.shadow.opacity(configuration.isPressed ? 0.03 : 0.07), radius: 6, y: 3)) // On the button, not the words.
            .overlay(NV.buttonShape.strokeBorder(edge, lineWidth: 1))
    }
}

/// The same white surface sized to its words: a note's action, a row's action. Compact, so it scales to 0.96.
struct SurfaceButtonStyle: ButtonStyle {
    var compact = true
    var tint: Color = NV.Color.ink
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(NV.Font.bodySmallStrong)
            .foregroundStyle(tint)
            .padding(.horizontal, 18)
            .frame(minHeight: NV.target)
            .background(NV.buttonShape.fill(NV.Color.card).overlay(NV.buttonShape.fill(tint.opacity(configuration.isPressed ? 0.06 : 0)))
                .shadow(color: NV.Color.shadow.opacity(configuration.isPressed ? 0.03 : 0.07), radius: 6, y: 3)) // On the button, not the words.
            .overlay(NV.buttonShape.strokeBorder(NV.Color.shadow.opacity(0.14), lineWidth: 1))
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.96 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: configuration.isPressed)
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
    enum Tone { case info, wait, done, stop }
    let text: LocalizedStringKey
    let tone: Tone
    @Environment(\.surfaceInk) private var surface
    var body: some View {
        let ink: Color = switch tone {
        case .info: surface.accent
        case .wait: surface.warning
        case .done: surface.success
        case .stop: NV.Color.red
        }
        HStack(spacing: 6) {
            Circle().fill(ink).frame(width: 6, height: 6).accessibilityHidden(true)
            Text(text).font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(surface.ink2)
        }
        .frame(minHeight: 22)
    }
}
