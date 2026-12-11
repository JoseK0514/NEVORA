import SwiftUI

// Direction B screen frame (DESIGN.MD "Employee phones: Direction B", mock 3): the brand teal is a place at the top of
// every screen, with the white wordmark, the title and at most two live figures on glass; white cards lift 40 pt over
// its lower edge. The status bar sits on teal at all times, so it stays legible while cards scroll under it.

/// The hero surface: a 160° teal ramp with a soft light from the top right, a deep shade from the bottom left and faint
/// ruled lines (mock `.hero`). On Employee screens its light follows the time of day (Depth.swift).
struct HeroBackground: View {
    var body: some View {
        HeroLightReader { light in HeroLightLayers(light: light) }
            .accessibilityHidden(true)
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

/// White wordmark on the left; Help, the bell and the person's initials on glass on the right. The initials open
/// Profile on every tab screen, for both roles (clean-up pass, Dec 10, 2026): the tab bar puts the way in into the
/// environment (`ProfileEntry`), and each tab's root asks for it with `profile: true`.
struct HeroTopBar: View {
    /// Shows the initials when the tab bar has set up a way into Profile.
    var profile = false
    /// The bell on Home: the unread count and the way into Notifications.
    var bell: (unread: Int, open: () -> Void)? = nil
    /// The Help topic this tab opens to ("" for the whole list); nil shows no Help button. See `HelpButton`.
    var help: String? = nil
    @Environment(\.profileAvatar) private var avatar
    var body: some View {
        HStack(spacing: 4) {
            Wordmark(color: .white, width: 104).accessibilityHidden(true) // The brand on every tab is noise to VoiceOver.
            Spacer()
            if let help { HelpButton(topic: help) }
            if let bell { InboxBell(unread: bell.unread, open: bell.open) }
            if profile, let avatar { ProfileAvatarButton(avatar: avatar) }
        }
        .frame(minHeight: 48)
    }
}

/// The person's initials and the way into Profile, set once by the tab bar for every tab screen.
struct ProfileAvatar {
    let initials: String
    let open: () -> Void
}

extension EnvironmentValues {
    @Entry var profileAvatar: ProfileAvatar? = nil
}

/// Initials in a glass circle. It opens Profile, and VoiceOver says so.
struct ProfileAvatarButton: View {
    let avatar: ProfileAvatar
    var body: some View {
        Button(action: avatar.open) {
            // Two letters in a fixed circle. They follow the text size until the circle is full, then shrink to fit
            // (never capped); a long press at the largest sizes shows them big, as iOS's own bar buttons do.
            Text(verbatim: avatar.initials).font(NV.Font.inter(13, .bold, relativeTo: .footnote)).foregroundStyle(.white)
                .lineLimit(1).minimumScaleFactor(0.4)
                .padding(.horizontal, 4)
                .frame(width: 36, height: 36).heroGlass(Circle())
                .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .accessibilityShowsLargeContentViewer { Text(verbatim: avatar.initials) }
        // The initials on screen and the meaning, so VoiceOver and Voice Control match what people see ("AC").
        .accessibilityLabel(Text("Your profile, \(avatar.initials)"))
        .accessibilityInputLabels([Text(verbatim: avatar.initials), Text("Your profile"), Text("Profile")])
        .accessibilityHint(Text("Opens your profile"))
        .accessibilityIdentifier("profile.avatar")
    }
}

/// On a tab's root, inside its NavigationStack: the avatar in the top bar pushes Profile onto this tab, as the name on
/// More does, so the way back is the tab you were on.
struct ProfileEntry<Profile: View>: ViewModifier {
    let initials: String
    @ViewBuilder var profile: () -> Profile
    @State private var showing = false
    func body(content: Content) -> some View {
        content
            .environment(\.profileAvatar, ProfileAvatar(initials: initials) { showing = true })
            .navigationDestination(isPresented: $showing) { profile() }
    }
}

extension View {
    func profileEntry<Profile: View>(initials: String, @ViewBuilder profile: @escaping () -> Profile) -> some View {
        modifier(ProfileEntry(initials: initials, profile: profile))
    }
}

/// Eyebrow, white title and an optional line under it (mock `.title` and `.big`).
struct HeroTitle: View {
    var eyebrow: Text? = nil
    let title: Text
    var sub: Text? = nil
    /// For UI tests that read the sub line; an identifier on the whole title would land on the title text.
    var subID = ""
    /// Keeps the sub line's height while it loads, without a blank line for VoiceOver or the audit to read.
    var reserveSub = false
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            if let eyebrow { eyebrow.font(NV.Font.inter(14, .medium, relativeTo: .subheadline)).foregroundStyle(NV.Color.onBand) }
            title.font(NV.Font.hero).tracking(-0.9).foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            if let sub {
                sub.font(NV.Font.inter(14, .regular, relativeTo: .subheadline)).foregroundStyle(NV.Color.onBand).monospacedDigit()
                    .accessibilityIdentifier(subID.isEmpty ? "hero.sub" : subID)
            } else if reserveSub {
                Text(verbatim: " ").font(NV.Font.inter(14, .regular, relativeTo: .subheadline)).accessibilityHidden(true)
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
                            // A 44 pt target without moving the band's layout (defect E-11).
                            .padding(.vertical, 13).contentShape(Rectangle()).padding(.vertical, -13)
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
                        .background(alignment: .top) { HeroLightReader { $0.top }.frame(height: 800).offset(y: -800) }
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
    @Environment(\.surfaceInk) private var surface
    init(title: Text, stacksTrailing: Bool = false, @ViewBuilder trailing: () -> Trailing) {
        self.title = title; self.stacksTrailing = stacksTrailing; self.trailing = trailing()
    }
    var body: some View {
        let below = stacksTrailing && typeSize.isAccessibilitySize
        (below ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 8))) {
            title.font(NV.Font.cardTitle).tracking(-0.2).foregroundStyle(surface.ink).accessibilityAddTraits(.isHeader)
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
    /// One text: on one line when it fits, otherwise broken after the dash and nowhere else, because every other space
    /// is a no-break space. One copy, so VoiceOver and the audit read it once (ViewThatFits kept a hidden second copy).
    var body: some View {
        let keep: (String) -> String = { $0.replacingOccurrences(of: " ", with: "\u{00A0}") }
        Text(verbatim: keep(start) + "\u{00A0}– " + keep(end)).fixedSize(horizontal: false, vertical: true)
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
    var dividerInset: CGFloat = NV.Space.rowText
    /// A card title above the rows, with no hairline under it (Profile's "Sign-in and security").
    var title: Text? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let title { CardHeader(title: title) }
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

/// A row's mark: a bare Phosphor icon in ink2 by default, in a 36 pt frame so rows align; a tinted circle only when a
/// tone means something (defect E-03: no grey icon circles).
struct RowGlyph: View {
    let name: String
    var tone: Tone? = nil
    var body: some View {
        IconBadge(name: name, tint: tone?.ink ?? NV.Color.ink2, fill: tone?.fill ?? .clear)
    }
}

/// The one navigation row (clean-up pass, Dec 10, 2026): a bare glyph, the title and an optional detail, then the mark
/// that says where it goes: a chevron for a screen, an arrow for outside the app, a caret for a menu. Pressing it takes
/// the row's faint wash. Use `NavRow` for an action and `NavLinkRow` for a pushed screen, so rows look the same
/// everywhere new features land.
struct NavRowLabel: View {
    enum Way { case push, external, menu, none }
    let icon: String
    var tone: Tone? = nil
    let title: Text
    var detail: Text? = nil
    var way: Way = .push
    var body: some View {
        CardRow(leading: { RowGlyph(name: icon, tone: tone) }, title: title, detail: detail, trailing: {
            switch way {
            case .push: Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            case .external: Icon("external", size: 15).foregroundStyle(NV.Color.chevron)
            case .menu: Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron)
            case .none: EmptyView()
            }
        })
    }
}

/// A row that runs an action (opens a sheet, a form, Settings).
struct NavRow: View {
    let icon: String
    var tone: Tone? = nil
    let title: Text
    var detail: Text? = nil
    var way: NavRowLabel.Way = .push
    var id: String = ""
    let action: () -> Void
    var body: some View {
        Button(action: action) { NavRowLabel(icon: icon, tone: tone, title: title, detail: detail, way: way) }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier(id)
    }
}

/// A row that pushes a screen.
struct NavLinkRow<Destination: View>: View {
    let icon: String
    var tone: Tone? = nil
    let title: Text
    var detail: Text? = nil
    var id: String = ""
    @ViewBuilder var destination: () -> Destination
    var body: some View {
        NavigationLink(destination: destination) { NavRowLabel(icon: icon, tone: tone, title: title, detail: detail) }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier(id)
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
