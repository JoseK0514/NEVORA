import SwiftUI

/// NEVORA's spot drawings (docs/design/illustrations/brief.md). Each marks one calm or happy moment that is true now.
/// The SVG sources live in docs/design/illustrations/svg; make.py draws them.
enum Art: String {
    case emptyWeek = "empty-week"
    case allCaughtUp = "all-caught-up"
    case hoursApproved = "hours-approved"
    case timeOffApproved = "time-off-approved"
    case noOpenShifts = "no-open-shifts"
    case offline
    case firstSetup = "first-setup"
    case paused
    case nothingYet = "nothing-yet"
    case nothingWaiting = "nothing-waiting"
}

/// The drawing alone. VoiceOver skips it, because the words beside it say what's true. Increased Contrast picks the
/// asset catalog's variant without the wash and speckle. At accessibility text sizes it shrinks, so the words and the
/// action stay on the first screen.
struct Illustration: View {
    let art: Art
    var width: CGFloat = 176
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        Image("Illustrations/\(art.rawValue)")
            .resizable()
            .scaledToFit()
            .frame(width: type.isAccessibilitySize ? 96 : width)
            .accessibilityHidden(true)
    }
}

/// A full-panel moment: the drawing, what's true, one sentence and at most one action. Use it only for a result the
/// server returned. Loading, errors and anything the server hasn't confirmed keep StatePanel.
struct Moment: View {
    let art: Art
    let title: Text
    var message: Text? = nil
    var actionTitle: LocalizedStringKey? = nil
    var action: (() async -> Void)? = nil
    @State private var working = false

    var body: some View {
        VStack(spacing: 8) {
            Illustration(art: art)
                .entrance()
                .padding(.bottom, 8)
            title
                .font(NV.Font.title).foregroundStyle(NV.Color.ink)
                .accessibilityAddTraits(.isHeader)
            if let message {
                message.font(NV.Font.body).foregroundStyle(NV.Color.ink2)
            }
            if let actionTitle, let action {
                Button {
                    working = true
                    Task { await action(); working = false }
                } label: {
                    ZStack {
                        Text(actionTitle).opacity(working ? 0 : 1)
                        if working { ProgressView().controlSize(.small).tint(NV.Color.ink) }
                    }
                }
                .buttonStyle(SurfaceButtonStyle(compact: true))
                .disabled(working)
                .padding(.top, 8)
                .accessibilityLabel(Text(actionTitle))
            }
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28).padding(.horizontal, 22)
        .card(padding: 0)
        .transition(.inPlace)
    }
}

/// The brief's one entrance for a drawing: fade and rise 8 pt over 0.4 s, once. None under Reduce Motion.
private struct Entrance: ViewModifier {
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .opacity(shown || reduceMotion ? 1 : 0)
            .offset(y: shown || reduceMotion ? 0 : 8)
            .onAppear { if !reduceMotion && !shown { withAnimation(.easeOut(duration: 0.4)) { shown = true } } }
    }
}

extension Illustration {
    func entrance() -> some View { modifier(Entrance()) }
}
