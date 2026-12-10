import SwiftUI

// Depth beyond white cards on a flat canvas (Jose, Dec 8, 2026: "B + C", docs/product/employee-premium-direction-2026-12-08.md).
// B: on Employee screens the band's light follows the time of day. C: each screen's main card sits on deep teal with a
// lit rim, the one focal point; every other card stays white. Owner screens and sign-in keep today's band.
// Under Reduce Transparency and Increased Contrast the morning and night glows go, and the feature card is solid.

extension NV.Color {
    /// The feature card's deep teal, top to bottom, and its solid fill when glows are off.
    static let featureTop = SwiftUI.Color(hex: 0x0A4744)
    static let featureMid = SwiftUI.Color(hex: 0x073A38)
    static let featureBase = SwiftUI.Color(hex: 0x052E2D)
    /// Accents on deep teal: the mint arc and links, the light green and amber of a status (each over 7:1 on the card).
    static let mint = SwiftUI.Color(hex: 0x9FE7DF)
    static let mintArc = SwiftUI.Color(hex: 0x7FE0D6)
    static let greenOnDeep = SwiftUI.Color(hex: 0x8FE0B0)
    static let amberOnDeep = SwiftUI.Color(hex: 0xF5C27A)
    /// Secondary text on the feature card: white at 88% and 76% over its top colour, kept solid so Apple's contrast
    /// audit reads the colour it draws (each over 6.9:1 anywhere on the card).
    static let ink2OnDeep = SwiftUI.Color(hex: 0xE2E9E9)
    static let greyOnDeep = SwiftUI.Color(hex: 0xC4D3D2)
    /// The card's colour at its foot, within a few levels of the gradient there: a button on the card's last row fills
    /// with it, so Apple's contrast audit, which reads a button on its own, sees the deep teal its words sit on.
    static let featureFoot = SwiftUI.Color(hex: 0x05312F)
}

// MARK: - B · The band follows the day

/// The band's light. Owner screens and sign-in always show `.day`, the approved band.
enum HeroLight: Equatable {
    case morning, day, night

    /// Morning from 5 to 11, day from 11 to 5, evening and night after that, by the phone's clock.
    static func at(_ date: Date, calendar: Calendar = .current) -> HeroLight {
        #if DEBUG
        // Screenshots and UI tests pick a light: `-nevora-hero-light morning|day|night`.
        switch UserDefaults.standard.string(forKey: "nevora-hero-light") {
        case "morning": return .morning
        case "day": return .day
        case "night": return .night
        default: break
        }
        #endif
        switch calendar.component(.hour, from: date) {
        case 5..<11: return .morning
        case 11..<17: return .day
        default: return .night
        }
    }

    fileprivate var ramp: [Gradient.Stop] {
        switch self {
        // Day is the approved band (NV.Color.Band, deeper in dark mode); morning follows it into dark mode too.
        case .morning: [.init(color: Color(light: 0x0D6A65, dark: 0x0B5F5A), location: 0), .init(color: NV.Color.Band.mid, location: 0.45),
                        .init(color: Color(light: 0x07524E, dark: 0x053A37), location: 1)]
        case .day: [.init(color: NV.Color.Band.top, location: 0), .init(color: NV.Color.Band.mid, location: 0.4),
                    .init(color: NV.Color.Band.deep, location: 1)]
        case .night: [.init(color: Color(hex: 0x0A4A47), location: 0), .init(color: Color(hex: 0x073B39), location: 0.5),
                      .init(color: Color(hex: 0x04292A), location: 1)]
        }
    }

    /// The light from the top right: warm sunrise, the band's own teal highlight, or a cool glow at night.
    fileprivate var glow: (stops: [Gradient.Stop], center: UnitPoint, radius: CGFloat) {
        switch self {
        // Sunrise: a wide, low ellipse of warm light just above the top right (squashed in `layers`).
        // Kept soft enough that white text and the status bar stay at 4.5:1 or more anywhere under it: 4.6:1 at its
        // core on the light ramp, 5.1:1 on the dark one (Dec 9, 2026; at 0.62 on #138079 it fell to 2.5:1).
        case .morning: ([.init(color: Color(hex: 0xFFBE96).opacity(0.25), location: 0), .init(color: Color(hex: 0xFF8C6E).opacity(0.09), location: 0.4),
                         .init(color: .clear, location: 0.75)], UnitPoint(x: 0.94, y: -0.05), 0)
        case .day: ([.init(color: NV.Color.Band.glow.opacity(0.3), location: 0), .init(color: .clear, location: 1)], .topTrailing, 340)
        case .night: ([.init(color: NV.Color.mintArc.opacity(0.26), location: 0), .init(color: .clear, location: 1)], .topTrailing, 320)
        }
    }

    fileprivate var shade: Color {
        switch self {
        case .morning: Color(hex: 0x043432).opacity(0.85)
        case .day: NV.Color.Band.shade.opacity(0.85)
        case .night: Color(hex: 0x021D1D).opacity(0.8)
        }
    }

    /// What shows above the band when the page is pulled down.
    var top: Color { ramp[0].color }
}

extension EnvironmentValues {
    /// Set on the Employee tabs: the band there follows the time of day.
    @Entry var heroFollowsDay = false
    /// Set by a feature card for everything inside it: the colours of its text, lines and accents.
    @Entry var surfaceInk = SurfaceInk.card
}

/// Reads the light for now: the time of day on Employee screens, re-read each minute, or the approved band.
struct HeroLightReader<Content: View>: View {
    @ViewBuilder var content: (HeroLight) -> Content
    @Environment(\.heroFollowsDay) private var followsDay
    var body: some View {
        if followsDay {
            TimelineView(.everyMinute) { context in content(HeroLight.at(context.date)) }
        } else {
            content(.day)
        }
    }
}

/// One light's layers: the 160° ramp, the light from the top right, the deep shade from the bottom left and faint ruled
/// lines (mock `.hero`). A change of light crossfades over a second; at once under Reduce Motion.
struct HeroLightLayers: View {
    let light: HeroLight
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            layers.id(light).transition(.opacity)
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 1.2), value: light)
    }

    private var layers: some View {
        // The day light is the approved band and never changes; the time-of-day glows give way to the plain ramp.
        let glows = light == .day || !(reduceTransparency || contrast == .increased)
        return ZStack {
            LinearGradient(stops: light.ramp, startPoint: UnitPoint(x: 0.33, y: 0), endPoint: UnitPoint(x: 0.67, y: 1))
            if glows {
                if light == .morning {
                    // An ellipse 85% of the band wide and 62% of it tall (mock `.sky-morning`).
                    GeometryReader { box in
                        RadialGradient(stops: light.glow.stops, center: light.glow.center, startRadius: 0, endRadius: box.size.width * 0.85)
                            .scaleEffect(x: 1, y: box.size.width > 0 ? min(1, box.size.height * 0.62 / (box.size.width * 0.85)) : 1,
                                         anchor: light.glow.center)
                    }
                } else {
                    RadialGradient(stops: light.glow.stops, center: light.glow.center, startRadius: 0, endRadius: light.glow.radius)
                }
            }
            RadialGradient(colors: [light.shade, .clear], center: .bottomLeading, startRadius: 0, endRadius: 300)
            Rules().stroke(Color.white.opacity(0.05), lineWidth: 1)
                .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.4), .init(color: .clear, location: 1)],
                                     startPoint: .top, endPoint: .bottom))
        }
    }

    private struct Rules: Shape {
        func path(in rect: CGRect) -> Path {
            var path = Path()
            var y: CGFloat = 28
            while y < rect.maxY {
                path.move(to: CGPoint(x: rect.minX, y: y)); path.addLine(to: CGPoint(x: rect.maxX, y: y)); y += 28
            }
            return path
        }
    }
}

// MARK: - C · One feature card per screen

/// The colours a card's contents use. White cards use the kit's ink; the feature card swaps in white and mint.
struct SurfaceInk: Equatable {
    let ink: Color
    let ink2: Color
    let grey: Color
    let line: Color
    /// Tracks and placeholder bones.
    let quiet: Color
    /// Links and figures that carry the brand: teal on white, mint on deep teal.
    let accent: Color
    /// A link's words: teal on white; white on deep teal, beside a mint glyph (Apple's contrast audit misreads mint
    /// words near the card's edge, though they measure 10:1).
    let link: Color
    let chevron: Color
    let success: Color
    let warning: Color
    /// A pressed row's wash.
    let press: Color
    /// What a row button on the card's last row fills with: nothing on white, the card's foot colour on deep teal.
    let rowFill: Color
    /// The ring that lifts the dial's now dot off its track.
    let nowRing: Color
    /// The loading shimmer's peak.
    let shimmer: Double
    var onFeature: Bool { self == .feature || self == .featureSolid }

    static let card = SurfaceInk(ink: NV.Color.ink, ink2: NV.Color.ink2, grey: NV.Color.grey, line: NV.Color.line, quiet: NV.Color.quiet,
                                 accent: NV.Color.teal, link: NV.Color.teal, chevron: NV.Color.chevron, success: NV.Color.green, warning: NV.Color.amber,
                                 press: NV.Color.rowPress, rowFill: .clear, nowRing: NV.Color.card, shimmer: 0.55)
    static let feature = SurfaceInk(ink: .white, ink2: NV.Color.ink2OnDeep, grey: NV.Color.greyOnDeep, line: .white.opacity(0.14),
                                    quiet: .white.opacity(0.14), accent: NV.Color.mint, link: .white, chevron: .white.opacity(0.5),
                                    success: NV.Color.greenOnDeep, warning: NV.Color.amberOnDeep, press: .white.opacity(0.08), rowFill: NV.Color.featureFoot,
                                    nowRing: NV.Color.featureTop, shimmer: 0.16)
    /// The feature card when it is solid (Reduce Transparency, Increased Contrast): rows fill with its one colour.
    static let featureSolid = SurfaceInk(ink: .white, ink2: NV.Color.ink2OnDeep, grey: NV.Color.greyOnDeep, line: .white.opacity(0.14),
                                         quiet: .white.opacity(0.14), accent: NV.Color.mint, link: .white, chevron: .white.opacity(0.5),
                                         success: NV.Color.greenOnDeep, warning: NV.Color.amberOnDeep, press: .white.opacity(0.08), rowFill: NV.Color.featureTop,
                                         nowRing: NV.Color.featureTop, shimmer: 0.16)
}

/// The feature card: deep teal, a soft mint light from the top right, a lit top rim, and a deeper shadow so it sits clear
/// of the band it overlaps. Solid deep teal with a firmer rim under Reduce Transparency and Increased Contrast.
struct FeatureSurface: ViewModifier {
    var padding: CGFloat = NV.Space.inset
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var contrast

    func body(content: Content) -> some View {
        let plain = reduceTransparency || contrast == .increased
        let shape = RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous)
        content
            .environment(\.surfaceInk, plain ? .featureSolid : .feature)
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                ZStack {
                    if plain {
                        shape.fill(NV.Color.featureTop)
                    } else {
                        shape.fill(LinearGradient(stops: [.init(color: NV.Color.featureTop, location: 0), .init(color: NV.Color.featureMid, location: 0.55),
                                                          .init(color: NV.Color.featureBase, location: 1)],
                                                  startPoint: UnitPoint(x: 0.4, y: 0), endPoint: UnitPoint(x: 0.6, y: 1)))
                        shape.fill(RadialGradient(colors: [NV.Color.mintArc.opacity(0.16), .clear], center: .topTrailing, startRadius: 0, endRadius: 260))
                    }
                }
                // A short shadow upward parts it from the band; the long one below lifts it off the canvas.
                .shadow(color: .black.opacity(0.16), radius: 10, y: -1)
                .shadow(color: NV.Color.featureBase.opacity(0.35), radius: 18, y: 14)
            }
            .overlay(shape.strokeBorder(LinearGradient(colors: [.white.opacity(plain ? 0.4 : 0.3), .white.opacity(plain ? 0.4 : 0.06)],
                                                       startPoint: .top, endPoint: .bottom), lineWidth: 1))
    }
}

extension View {
    /// The screen's one feature card (Home's next shift, Time's right now). Other cards keep `card()`.
    func featureCard(padding: CGFloat = NV.Space.inset) -> some View { modifier(FeatureSurface(padding: padding)) }
}
