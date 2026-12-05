import SwiftUI

// Direction B screen frame (DESIGN.MD "Employee phones: Direction B", mock 3): the brand teal is a place at the top of
// every screen, with the white wordmark, the title and at most two live figures on glass; white cards lift 40 pt over
// its lower edge. The status bar sits on teal at all times, so it stays legible while cards scroll under it.

/// The hero surface: a 160° teal ramp with a soft light from the top right, a deep shade from the bottom left and faint
/// ruled lines (mock `.hero`).
struct HeroBackground: View {
    var body: some View {
        ZStack {
            LinearGradient(stops: [.init(color: Color(hex: 0x0E7A74), location: 0),
                                   .init(color: Color(hex: 0x0B6E69), location: 0.4),
                                   .init(color: Color(hex: 0x06403C), location: 1)],
                           startPoint: UnitPoint(x: 0.33, y: 0), endPoint: UnitPoint(x: 0.67, y: 1))
            RadialGradient(colors: [Color(hex: 0x3FB3A8).opacity(0.3), .clear], center: .topTrailing, startRadius: 0, endRadius: 340)
            RadialGradient(colors: [Color(hex: 0x05302E).opacity(0.85), .clear], center: .bottomLeading, startRadius: 0, endRadius: 300)
            Rules().stroke(Color.white.opacity(0.05), lineWidth: 1)
                .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.4), .init(color: .clear, location: 1)],
                                     startPoint: .top, endPoint: .bottom))
        }
        .accessibilityHidden(true)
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

extension View {
    /// Frosted figure surface on the hero (mock `.glass`).
    func heroGlass<S: InsettableShape>(_ shape: S) -> some View {
        background(shape.fill(Color.white.opacity(0.12)))
            .overlay(shape.strokeBorder(Color.white.opacity(0.16), lineWidth: 1))
    }

    /// Keeps the status bar on teal: the top slice of the hero, pinned over the safe area. At rest it is the same pixels as
    /// the hero under it; once content scrolls, cards slide beneath it.
    func heroStatusBand(heroHeight: CGFloat, top: CGFloat) -> some View {
        overlay(alignment: .top) {
            HeroBackground().frame(height: max(heroHeight, top)).frame(height: top, alignment: .top).clipped()
                .allowsHitTesting(false)
                .ignoresSafeArea(edges: .top)
        }
    }
}

/// White wordmark on the left; the person's initials on glass on the right, opening More.
struct HeroTopBar: View {
    var initials: String? = nil
    var openProfile: (() -> Void)? = nil
    var body: some View {
        HStack {
            Wordmark(color: .white, width: 104).accessibilityHidden(true) // The brand on every tab is noise to VoiceOver.
            Spacer()
            if let initials {
                Button { openProfile?() } label: {
                    Text(verbatim: initials).font(NV.Font.inter(13, .bold, relativeTo: .footnote)).foregroundStyle(.white)
                        .dynamicTypeSize(...DynamicTypeSize.xLarge) // Two letters in a fixed circle; the label carries the meaning.
                        .frame(width: 36, height: 36).heroGlass(Circle())
                        .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(PressableStyle())
                .accessibilityLabel(Text("Profile and settings"))
            }
        }
        .frame(minHeight: 48)
    }
}

/// Eyebrow, white title and an optional line under it (mock `.title` and `.big`).
struct HeroTitle: View {
    var eyebrow: Text? = nil
    let title: Text
    var sub: Text? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            if let eyebrow { eyebrow.font(NV.Font.inter(14, .medium, relativeTo: .subheadline)).foregroundStyle(NV.Color.onBand) }
            title.font(NV.Font.hero).tracking(-0.9).foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            if let sub { sub.font(NV.Font.inter(14, .regular, relativeTo: .subheadline)).foregroundStyle(NV.Color.onBand).monospacedDigit() }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Up to two live figures on one glass strip, split by a hairline (mock `.live`).
struct HeroFigure: Identifiable {
    let id: String
    let label: Text
    let value: Text?
    var unit: Text? = nil
    var action: (() -> Void)? = nil
}

struct HeroFigures: View {
    let figures: [HeroFigure]
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        // Side by side; one under the other at accessibility sizes, so a label is never cut.
        let stacked = typeSize.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
        layout {
            ForEach(Array(figures.enumerated()), id: \.element.id) { index, figure in
                if index > 0 { Rectangle().fill(Color.white.opacity(0.14)).frame(width: stacked ? nil : 1, height: stacked ? 1 : nil) }
                cell(figure)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .heroGlass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    @ViewBuilder private func cell(_ figure: HeroFigure) -> some View {
        let content = VStack(alignment: .leading, spacing: 2) {
            figure.label.font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white).lineLimit(typeSize.isAccessibilitySize ? nil : 2).fixedSize(horizontal: false, vertical: true)
            if let value = figure.value {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    value.font(NV.Font.inter(24, .semibold, relativeTo: .title)).tracking(-0.5).foregroundStyle(.white)
                    if let unit = figure.unit { unit.font(NV.Font.inter(14, .semibold, relativeTo: .subheadline)).foregroundStyle(.white) }
                }
                .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
            } else {
                RoundedRectangle(cornerRadius: 6).fill(Color.white.opacity(0.16)).frame(width: 56, height: 22).padding(.vertical, 4)
                    .modifier(Shimmer())
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        if let action = figure.action {
            Button(action: action) { content }.buttonStyle(PressableStyle())
        } else {
            content
        }
    }
}

/// A scrolling Direction B screen: hero first, cards lifting over it.
struct HeroScreen<Hero: View, Content: View>: View {
    var refresh: () async -> Void
    @ViewBuilder var hero: Hero
    @ViewBuilder var content: Content
    @State private var heroHeight: CGFloat = 0

    var body: some View {
        GeometryReader { outer in
            let top = outer.safeAreaInsets.top
            ScrollView {
                VStack(spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) { hero }
                        .padding(.horizontal, 20).padding(.top, top).padding(.bottom, 56)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(HeroBackground())
                        // Pulling down past the top shows more teal, not canvas.
                        .background(alignment: .top) { Color(hex: 0x0E7A74).frame(height: 800).offset(y: -800) }
                        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { heroHeight = $0 }
                    VStack(alignment: .leading, spacing: NV.Space.cardGap) { content }
                        .padding(.horizontal, NV.Space.gutter).padding(.top, -40).padding(.bottom, 28)
                }
            }
            .refreshable { await refresh() }
            .ignoresSafeArea(edges: .top)
            .heroStatusBand(heroHeight: heroHeight, top: top)
        }
        .background(NV.Color.canvas)
        .toolbar(.hidden, for: .navigationBar)
    }
}

// MARK: Cards

/// Card header: 17 pt bold title with an optional trailing piece (mock `.ch`).
struct CardHeader<Trailing: View>: View {
    let title: Text
    @ViewBuilder var trailing: Trailing
    var body: some View {
        HStack(spacing: 8) {
            title.font(NV.Font.cardTitle).tracking(-0.2).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            trailing
        }
        .padding(.horizontal, NV.Space.inset).padding(.top, 16).padding(.bottom, 6)
    }
}

extension CardHeader where Trailing == EmptyView {
    init(title: Text) { self.init(title: title) { EmptyView() } }
}

/// Count pill beside a card title.
struct CountPill: View {
    let count: Int
    var body: some View {
        Text(verbatim: "\(count)").font(NV.Font.inter(12.5, .bold, relativeTo: .caption)).monospacedDigit()
            .foregroundStyle(NV.Color.teal).padding(.horizontal, 8).frame(minWidth: 24, minHeight: 22)
            .background(Capsule().fill(NV.Color.teal50)).accessibilityHidden(true)
    }
}

/// One list row inside a card: 36 pt glyph, title and detail, a trailing piece. 64 pt tall (mock `.row`).
struct CardRow<Leading: View, Trailing: View>: View {
    @ViewBuilder var leading: Leading
    let title: Text
    var detail: Text? = nil
    @ViewBuilder var trailing: Trailing
    /// An action pill moves under the text at accessibility sizes, so the title keeps whole words.
    var stacksTrailing = false
    init(@ViewBuilder leading: () -> Leading, title: Text, detail: Text? = nil, stacksTrailing: Bool = false, @ViewBuilder trailing: () -> Trailing) {
        self.leading = leading(); self.title = title; self.detail = detail; self.stacksTrailing = stacksTrailing; self.trailing = trailing()
    }
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        let below = stacksTrailing && typeSize.isAccessibilitySize
        HStack(spacing: 12) {
            leading
            VStack(alignment: .leading, spacing: 2) {
                title.font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                if let detail { detail.font(NV.Font.meta).foregroundStyle(NV.Color.grey) }
                if below { trailing.padding(.top, 8) }
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            if !below { trailing }
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .frame(minHeight: 64)
        .contentShape(Rectangle())
    }
}

/// Hairline between rows, indented to the row text.
struct RowDivider: View {
    var inset: CGFloat = NV.Space.inset
    var body: some View { Rectangle().fill(NV.Color.line).frame(height: 1).padding(.leading, inset) }
}

/// 36 pt tinted circle. Grey by default; colour only when it means something (mock `.ico`).
struct RowGlyph: View {
    let name: String
    var tone: Tone? = nil
    var body: some View {
        IconBadge(name: name, tint: tone?.ink ?? NV.Color.ink2, fill: tone?.fill ?? NV.Color.quiet)
    }
}

/// Small teal pill for the one action a row asks for (mock `.cta`).
struct RowAction: View {
    let title: LocalizedStringKey
    var body: some View {
        Text(title).font(NV.Font.inter(14, .semibold, relativeTo: .subheadline)).foregroundStyle(.white)
            .padding(.horizontal, 14).frame(minHeight: 36)
            .background(Capsule().fill(NV.Color.teal))
            .shadow(color: NV.Color.teal.opacity(0.35), radius: 7, y: 6)
    }
}

/// Grey inset note inside a card (mock `.notice`).
struct InsetNote: View {
    let icon: String
    var tone: Tone? = nil
    let title: Text
    var detail: Text? = nil
    var body: some View {
        HStack(spacing: 12) {
            IconBadge(name: icon, tint: tone?.ink ?? NV.Color.teal, fill: .white)
            VStack(alignment: .leading, spacing: 1) {
                title.font(NV.Font.inter(14.5, .semibold, relativeTo: .subheadline)).foregroundStyle(NV.Color.ink)
                if let detail { detail.font(NV.Font.meta).foregroundStyle(NV.Color.grey) }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(Color(hex: 0xF4F7F6), in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Quiet full-width button inside a card (mock `.bigbtn.quiet`).
struct QuietButtonStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
            .frame(maxWidth: .infinity, minHeight: NV.touch)
            .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(configuration.isPressed ? NV.Color.line : NV.Color.quiet))
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.98 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.15), value: configuration.isPressed)
    }
}
