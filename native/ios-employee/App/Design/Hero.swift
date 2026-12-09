import SwiftUI

// Direction B screen frame (DESIGN.MD "Employee phones: Direction B", mock 3): the brand teal is a place at the top of
// every screen, with the white wordmark, the title and at most two live figures on glass; white cards lift 40 pt over
// its lower edge. The status bar sits on teal at all times, so it stays legible while cards scroll under it.

/// The hero surface (deeper in dark, see NV.Color.Band): a 160° teal ramp with a soft light from the top right, a deep shade from the bottom left and faint
/// ruled lines (mock `.hero`).
struct HeroBackground: View {
    var body: some View {
        ZStack {
            LinearGradient(stops: [.init(color: NV.Color.Band.top, location: 0),
                                   .init(color: NV.Color.Band.mid, location: 0.4),
                                   .init(color: NV.Color.Band.deep, location: 1)],
                           startPoint: UnitPoint(x: 0.33, y: 0), endPoint: UnitPoint(x: 0.67, y: 1))
            RadialGradient(colors: [NV.Color.Band.glow.opacity(0.3), .clear], center: .topTrailing, startRadius: 0, endRadius: 340)
            RadialGradient(colors: [NV.Color.Band.shade.opacity(0.85), .clear], center: .bottomLeading, startRadius: 0, endRadius: 300)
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
                // Paint only: the clipped frame around the hidden hero still showed up as an unlabeled element.
                .accessibilityHidden(true)
        }
        // Outside the tab bar (sign-in, paused, the saved schedule) the hidden band still showed up as an unlabeled
        // element; as a container the screen lists only its real elements.
        .accessibilityElement(children: .contain)
    }
}

/// White wordmark on the left; the person's initials on glass on the right, opening More.
struct HeroTopBar: View {
    var initials: String? = nil
    var openProfile: (() -> Void)? = nil
    /// The bell on Home: the unread count and the way into Notifications.
    var bell: (unread: Int, open: () -> Void)? = nil
    var body: some View {
        HStack(spacing: 4) {
            Wordmark(color: .white, width: 104).accessibilityHidden(true) // The brand on every tab is noise to VoiceOver.
            Spacer()
            if let bell { InboxBell(unread: bell.unread, open: bell.open) }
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
    /// For UI tests that read the sub line; an identifier on the whole title would land on the title text.
    var subID = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            if let eyebrow { eyebrow.font(NV.Font.inter(14, .medium, relativeTo: .subheadline)).foregroundStyle(NV.Color.onBand) }
            title.font(NV.Font.hero).tracking(-0.9).foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            if let sub {
                sub.font(NV.Font.inter(14, .regular, relativeTo: .subheadline)).foregroundStyle(NV.Color.onBand).monospacedDigit()
                    .accessibilityIdentifier(subID)
            }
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
        // Figures roll to a new value instead of jumping. Text has no value to compare, so its description stands in.
        .motion(Motion.settle, value: figures.map { $0.value.map { "\($0)" } ?? "" })
        .fixedSize(horizontal: false, vertical: true)
        .heroGlass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    @ViewBuilder private func cell(_ figure: HeroFigure) -> some View {
        let content = VStack(alignment: .leading, spacing: 2) {
            figure.label.font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white).lineLimit(typeSize.isAccessibilitySize ? nil : 2).fixedSize(horizontal: false, vertical: true)
            if let value = figure.value {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    value.font(NV.Font.inter(24, .semibold, relativeTo: .title)).tracking(-0.5).foregroundStyle(.white)
                        .contentTransition(.numericText())
                    if let unit = figure.unit { unit.font(NV.Font.inter(14, .semibold, relativeTo: .subheadline)).foregroundStyle(.white) }
                }
                .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                .transition(.inPlace)
            } else {
                RoundedRectangle(cornerRadius: 6).fill(Color.white.opacity(0.16)).frame(width: 56, height: 22).padding(.vertical, 4)
                    .modifier(Shimmer())
                    .transition(.inPlace)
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

/// The week on the hero's glass, shared by Schedule and Time so both turn weeks the same way: the range, "This week" or
/// the way back to it, then ‹ › in glass circles. `ids` is the identifier prefix ("schedule", "time") on the page on
/// screen, and nil on the pages beside it, so UI tests find exactly one.
struct WeekPager: View {
    let weekStart: String
    let current: String?
    let previous: String?
    let next: String?
    var ids: String? = nil
    let turn: (String) -> Void

    var body: some View {
        HStack(spacing: 4) {
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: Format.weekRange(weekStart)).font(NV.Font.inter(15.5, .bold, relativeTo: .headline))
                    .foregroundStyle(.white).monospacedDigit()
                if weekStart == current {
                    Text("This week").font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white)
                } else if let current {
                    Button { turn(current) } label: {
                        HStack(spacing: 3) { Text("Back to this week"); Icon("caretRight", size: 11) }
                    }
                    .font(NV.Font.inter(12.5, .semibold, relativeTo: .caption)).foregroundStyle(.white)
                    .accessibilityIdentifier(ids.map { "\($0).thisWeek" } ?? "")
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            button("caretLeft", label: "Previous week", to: previous, id: "previous")
            button("caretRight", label: "Next week", to: next, id: "next")
        }
    }

    private func button(_ icon: String, label: LocalizedStringKey, to target: String?, id: String) -> some View {
        Button { if let target { turn(target) } } label: {
            Icon(icon, size: 16).foregroundStyle(.white.opacity(target == nil ? 0.35 : 1))
                .frame(width: 34, height: 34).background(Circle().fill(Color.white.opacity(target == nil ? 0.04 : 0.12)))
                .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .disabled(target == nil)
        .accessibilityLabel(Text(label))
        .accessibilityIdentifier(ids.map { "\($0).\(id)" } ?? "")
    }
}

/// A scrolling Direction B screen: hero first, cards lifting over it.
struct HeroScreen<Hero: View, Content: View>: View {
    var refresh: () async -> Void
    @ViewBuilder var hero: Hero
    @ViewBuilder var content: Content
    @State private var heroHeight: CGFloat = 0
    /// A drag inside the content (the Owner's Day grid) holds the page still while it runs.
    @State private var scrollLocked = false

    var body: some View {
        GeometryReader { outer in
            let top = outer.safeAreaInsets.top
            ScrollView {
                VStack(spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) { hero }.turnsWithTab(0)
                        .padding(.horizontal, 20).padding(.top, top).padding(.bottom, 56)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(HeroBackground())
                        // Pulling down past the top shows more teal, not canvas.
                        .background(alignment: .top) { NV.Color.Band.top.frame(height: 800).offset(y: -800) }
                        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { heroHeight = $0 }
                    VStack(alignment: .leading, spacing: NV.Space.cardGap) { content }
                        .turnsWithTab(1)
                        .padding(.horizontal, NV.Space.gutter).padding(.top, -40).padding(.bottom, 28)
                }
            }
            // SwiftUI can cancel a pull's task while the screen redraws. A cancelled request reads as offline, so the
            // screen kept what it had (a schedule's older revision) without saying so; the reload runs on its own instead.
            .refreshable { await Task { await refresh() }.value }
            .scrollDisabled(scrollLocked)
            .onPreferenceChange(ScrollLockKey.self) { [lock = $scrollLocked] locked in
                MainActor.assumeIsolated { lock.wrappedValue = locked }
            }
            .ignoresSafeArea(edges: .top)
            .heroStatusBand(heroHeight: heroHeight, top: top)
        }
        .background(NV.Color.canvas)
        .toolbar(.hidden, for: .navigationBar)
    }
}

/// Set by content whose drag would fight the page's scroll.
struct ScrollLockKey: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

// MARK: Cards

/// Card header: 17 pt bold title with an optional trailing piece (mock `.ch`).
struct CardHeader<Trailing: View>: View {
    let title: Text
    /// Opt-in: at accessibility sizes the trailing count moves under a long title, so the title keeps whole words.
    var stacksTrailing = false
    @ViewBuilder var trailing: Trailing
    @Environment(\.dynamicTypeSize) private var typeSize
    init(title: Text, stacksTrailing: Bool = false, @ViewBuilder trailing: () -> Trailing) {
        self.title = title; self.stacksTrailing = stacksTrailing; self.trailing = trailing()
    }
    var body: some View {
        let below = stacksTrailing && typeSize.isAccessibilitySize
        (below ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 8))) {
            title.font(NV.Font.cardTitle).tracking(-0.2).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
            if !below { Spacer(minLength: 8) }
            trailing
        }
        .frame(maxWidth: .infinity, alignment: .leading)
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
        // A grey numeral beside the title, no circle (DESIGN.MD premium pass).
        Text(verbatim: "\(count)").font(NV.Font.inter(15, .semibold, relativeTo: .subheadline)).monospacedDigit()
            .foregroundStyle(NV.Color.grey).accessibilityHidden(true)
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
        let large = typeSize.isAccessibilitySize
        let below = stacksTrailing && large
        HStack(spacing: 12) {
            // At accessibility sizes the date tile or glyph sits above the text, so names and dates keep the width.
            (large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))) {
                leading
                VStack(alignment: .leading, spacing: 2) {
                    title.font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    if let detail { detail.font(NV.Font.meta).foregroundStyle(NV.Color.grey) }
                    if below { trailing.padding(.top, 8) }
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if !below { trailing }
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .frame(minHeight: 64)
        .contentShape(Rectangle())
        .transition(.inPlace)
    }
}

/// Hairline between rows, indented to the row text.
struct RowDivider: View {
    var inset: CGFloat = NV.Space.inset
    var body: some View { Rectangle().fill(NV.Color.line).frame(height: 1).padding(.leading, inset).transition(.inPlace) }
}

/// A time range as a row's title: one line when it fits; when it can't (the largest text, Spanish "a. m."), it breaks
/// after the dash, "9:00 a. m. –" over "5:00 p. m.", instead of leaving the dash alone on a line between the two times.
struct RangeTitle: View {
    let start: String
    let end: String
    var body: some View {
        ViewThatFits(in: .horizontal) {
            Text(verbatim: start + Format.rangeDash + end).lineLimit(1).fixedSize(horizontal: true, vertical: false)
            Text(verbatim: start + "\u{00A0}–\n" + end).fixedSize(horizontal: false, vertical: true)
        }
    }
}

extension EnvironmentValues {
    /// True inside a `CardGroup`, so a row that would draw its own card leaves the card to the group.
    @Entry var inCardGroup = false
}

/// Rows that belong together in one card, split by hairlines at the row text, instead of a stack of one-row cards
/// (DESIGN.MD "facts between hairlines"). A row that hides itself (Face ID on a phone without it) leaves no gap or
/// hairline behind.
struct CardGroup<Content: View>: View {
    var dividerInset: CGFloat = NV.Space.inset + 48
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Group(subviews: content) { rows in
                ForEach(Array(rows.enumerated()), id: \.element.id) { index, row in
                    if index > 0 { RowDivider(inset: dividerInset) }
                    row
                }
            }
        }
        .environment(\.inCardGroup, true)
        .card(padding: 0)
    }
}

/// A row's own card, or none inside a `CardGroup`.
struct RowCard: ViewModifier {
    @Environment(\.inCardGroup) private var grouped
    func body(content: Content) -> some View {
        if grouped { content } else { content.card(padding: 0) }
    }
}

extension View {
    func rowCard() -> some View { modifier(RowCard()) }
}

/// 36 pt tinted circle. Grey by default; colour only when it means something (mock `.ico`).
struct RowGlyph: View {
    let name: String
    var tone: Tone? = nil
    var body: some View {
        IconBadge(name: name, tint: tone?.ink ?? NV.Color.ink2, fill: tone?.fill ?? NV.Color.quiet)
    }
}

/// A note inside a card: the duotone mark in its tinted circle, the title in ink 600, the detail in ink2. No grey panel
/// behind the words (DESIGN.MD "facts between hairlines"); the card's inset places it.
struct InsetNote: View {
    let icon: String
    var tone: Tone? = nil
    let title: Text
    var detail: Text? = nil
    var body: some View {
        Note(tone: tone ?? .info, glyph: icon, title: title, detail: detail)
            .padding(.horizontal, 14).padding(.vertical, 12)
            .transition(.inPlace)
    }
}

/// The quiet way on (Done, Not now): the white surface with ink words. Grey fill belongs to disabled controls only.
struct QuietButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        SecondaryButtonStyle().makeBody(configuration: configuration)
    }
}
