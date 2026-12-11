import NevoraEmployeeKit
import SwiftUI
import UIKit

// The interaction kit (docs/native/ios-app-roadmap.md, "Interaction, motion and state standards"). Screens build their
// motion, haptics, loading, waiting, confirming and problem states from these parts only, so every screen behaves the
// same way and every part honours Reduce Motion.

// MARK: - Motion

extension Motion {
    /// A value changing in place (counts, totals): paired with `.contentTransition(.numericText())`.
    static let settle = Animation.smooth(duration: 0.3)
    /// A row changing state (waiting to approved): a short cross-fade.
    static let swap = Animation.easeInOut(duration: 0.2)
    /// One beat of attention (a new conflict, a changed value). Never repeats.
    static let emphasis = Animation.spring(response: 0.25, dampingFraction: 0.6)
    /// What every animation becomes under Reduce Motion: a plain fade, no movement or bounce.
    static let reduced = Animation.easeOut(duration: 0.15)

    /// The animation to use right now: the requested one, or a fade when Reduce Motion is on.
    @MainActor static func resolved(_ animation: Animation) -> Animation {
        UIAccessibility.isReduceMotionEnabled ? reduced : animation
    }
}

/// `withAnimation` that honours Reduce Motion. Use it for every state change an action animates.
@MainActor @discardableResult
func withMotion<Result>(_ animation: Animation = Motion.arrive, _ body: () throws -> Result) rethrows -> Result {
    try withAnimation(Motion.resolved(animation), body)
}

private struct MotionModifier<Value: Equatable>: ViewModifier {
    let animation: Animation
    let value: Value
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func body(content: Content) -> some View {
        content.animation(reduceMotion ? Motion.reduced : animation, value: value)
    }
}

extension View {
    /// `.animation(_:value:)` that honours Reduce Motion.
    func motion<Value: Equatable>(_ animation: Animation, value: Value) -> some View {
        modifier(MotionModifier(animation: animation, value: value))
    }
}

// MARK: - Exits

extension AnyTransition {
    /// How anything leaves: at once. SwiftUI's default exit is a fade, and a view fading where the rows below are
    /// already sliding up shows its words through theirs. So exits never wait on a fade, as on the web (b-motion.css).
    /// The transition carries its own instant animation, so it holds whatever animates the rest of the screen.
    static var leaveAtOnce: AnyTransition { .opacity.animation(.linear(duration: 0)) }
    /// Content that appears in place or opens below a row: a fade in, gone at once on the way out. The shared rows,
    /// notes, panels and placeholders carry it, so a screen's own `if` gets it without asking.
    static var inPlace: AnyTransition { .asymmetric(insertion: .opacity, removal: .leaveAtOnce) }
}

// MARK: - Haptics

/// One haptic per outcome, from one map. Writes play `done`, `refused` or `failed` when the server answers, never on
/// the tap itself.
enum Feedback {
    /// A choice changed: a toggle, a segment, a day or week.
    case selection
    /// A gesture passed its threshold, or a menu opened.
    case threshold
    /// The server confirmed a write.
    case done
    /// The server refused, or a field needs fixing.
    case refused
    /// The outcome is unknown, or the request couldn't leave the phone.
    case failed
    /// A confirmation for something that can't be undone appeared.
    case weighty

    var sensory: SensoryFeedback {
        switch self {
        case .selection: .selection
        case .threshold: .impact(weight: .light)
        case .done: .success
        case .refused: .warning
        case .failed: .error
        case .weighty: .impact(weight: .medium)
        }
    }
}

extension View {
    func feedback<T: Equatable>(_ kind: Feedback, trigger: T) -> some View {
        sensoryFeedback(kind.sensory, trigger: trigger)
    }

    func feedback<T: Equatable>(_ kind: Feedback, trigger: T, condition: @escaping (_ old: T, _ new: T) -> Bool) -> some View {
        sensoryFeedback(kind.sensory, trigger: trigger, condition: condition)
    }
}

// MARK: - Loading

/// Content that loads from the server, in its four states: a skeleton shaped like the content on the first load; the
/// content once it's here; the content with a note above it when a refresh fails; a problem panel when nothing loaded.
/// Its parts sit directly in the caller's stack, so the stack's spacing applies to them.
struct LoadableContent<Value: Equatable & Sendable, Content: View, Placeholder: View>: View {
    let state: Loadable<Value>
    /// "Team didn't load."
    let failed: Text
    /// "Team didn't refresh."
    let stale: Text
    /// Show the note when a refresh fails offline. Off where a freshness line already says "Offline".
    var noteWhenOffline = true
    let retry: () async -> Void
    @ViewBuilder let content: (Value) -> Content
    @ViewBuilder let placeholder: () -> Placeholder

    var body: some View {
        if let value = state.value {
            if let error = state.error, noteWhenOffline || error != .offline {
                StaleNote(error: error, stale: stale, retry: retry)
            }
            content(value)
        } else if let error = state.error {
            LoadProblem(error: error, failed: failed, retry: retry)
        } else {
            placeholder()
        }
    }
}

/// Nothing loaded. Offline is a fact about the phone, so it's informational; anything else is a warning.
/// `drawing` shows the offline drawing, only on screens that already have a moment (Schedule, Inbox, Owner Requests),
/// so a screen never shows two and Home and work screens keep none (docs/design/illustrations/brief.md).
struct LoadProblem: View {
    let error: APIError
    let failed: Text
    var drawing = false
    let retry: () async -> Void
    var body: some View {
        if error == .offline, drawing {
            Moment(art: .offline, title: Text("You’re offline"), message: Text("Connect to Wi‑Fi or cellular data, then try again."),
                   actionTitle: "Try again", action: retry)
        } else if error == .offline {
            StatePanel(tone: .info, icon: "offline", title: Text("You’re offline."),
                       message: Text("Connect to Wi‑Fi or cellular data, then try again."), actionTitle: "Try again", action: retry)
        } else {
            StatePanel(tone: .warning, title: failed, message: Text("Try again in a moment."), actionTitle: "Try again", action: retry)
        }
    }
}

/// A refresh failed, so the screen shows what loaded earlier and says so.
struct StaleNote: View {
    let error: APIError
    let stale: Text
    /// When what's shown last came back, so the note can say how old it is.
    var updated: Date? = nil
    let retry: () async -> Void
    var body: some View {
        StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                   title: error == .offline ? Text("You’re offline.") : stale,
                   message: updated.map { Text("You’re seeing what loaded at \($0.formatted(date: .omitted, time: .shortened)).") }
                       ?? Text("You’re seeing what loaded earlier."),
                   actionTitle: "Try again", action: retry)
    }
}

// MARK: - Waiting

/// Shown under a command button when the server takes longer than 8 seconds, so the person doesn't tap again.
struct StillWorking: View {
    let busy: Bool
    @State private var shown = false
    var body: some View {
        // The stack stays in the layout, empty, so its task can watch `busy`; it only takes space once shown.
        VStack(spacing: 0) {
            if shown {
                HStack(spacing: 8) {
                    Icon("hourglass", size: 14).foregroundStyle(NV.Color.grey).accessibilityHidden(true)
                    Text("Still working. There’s no need to tap again.")
                        .font(NV.Font.caption).foregroundStyle(NV.Color.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity)
                .padding(.top, 2)
                .dropIn()
                .onAppear { UIAccessibility.post(notification: .announcement, argument: String(localized: "Still working. There’s no need to tap again.")) }
            }
        }
        .task(id: busy) {
            if !busy { withMotion(Motion.leave) { shown = false }; return }
            try? await Task.sleep(for: .seconds(8))
            guard !Task.isCancelled, busy else { return }
            withMotion { shown = true }
        }
    }
}

// MARK: - Problems after a write

/// What went wrong with a write, and how sure we are. The kind picks the panel's tone and mark; the text says what
/// happened and what to do (docs/design/voice.md, Errors).
struct Problem: Equatable {
    enum Kind: Equatable {
        /// The request never left the phone.
        case offline
        /// It may have gone through; sending again is safe.
        case unconfirmed
        /// The server answered no, with a reason.
        case refused
        /// The server couldn't do it right now.
        case unavailable
    }
    let kind: Kind
    let text: String

    static func offline(_ text: String) -> Problem { Problem(kind: .offline, text: text) }
    static func unconfirmed(_ text: String) -> Problem { Problem(kind: .unconfirmed, text: text) }
    static func refused(_ text: String) -> Problem { Problem(kind: .refused, text: text) }
    static func unavailable(_ text: String) -> Problem { Problem(kind: .unavailable, text: text) }

    var tone: Tone { kind == .offline ? .info : .warning }
    var icon: String? {
        switch kind { case .offline: "offline"; case .unconfirmed: "wait"; case .refused, .unavailable: nil }
    }
    var feedback: Feedback { kind == .refused ? .refused : .failed }
}

extension View {
    /// The haptic for a write problem as it appears: `refused` when the server said no, `failed` otherwise.
    func problemFeedback(_ problem: Problem?) -> some View {
        self.feedback(.refused, trigger: problem) { _, new in new?.kind == .refused }
            .feedback(.failed, trigger: problem) { _, new in new != nil && new?.kind != .refused }
    }
}

struct ProblemNote: View {
    let problem: Problem
    var body: some View {
        StatePanel(tone: problem.tone, icon: problem.icon, title: Text(verbatim: problem.text))
    }
}

// MARK: - Confirming

/// The confirmation for account, money and company actions (delete an account, close a company, change a plan): the
/// whole consequence, what's kept, and a button that repeats the verb. "Cancel" only closes. Simple confirmations use
/// the system dialog instead.
struct ConfirmSheet<Facts: View>: View {
    let title: Text
    let consequence: Text
    let confirmTitle: LocalizedStringKey
    var destructive = true
    let phase: CommandPhase
    var problem: Problem? = nil
    let confirm: () -> Void
    let cancel: () -> Void
    @ViewBuilder var facts: Facts
    @State private var appeared = false

    var body: some View {
        SheetScaffold(title: title, close: cancel) {
            consequence.font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            facts
            if let problem { ProblemNote(problem: problem).dropIn() }
            VStack(spacing: 10) {
                Button(action: confirm) {
                    CommandLabel(phase: phase, tint: destructive ? NV.Color.red : .white) { Text(confirmTitle) }
                }
                .buttonStyle(destructive ? AnyButtonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.45)))
                                          : AnyButtonStyle(PrimaryButtonStyle(busy: phase != .idle)))
                .disabled(phase != .idle)
                .accessibilityIdentifier("confirm.primary")
                StillWorking(busy: phase == .busy)
                Button("Cancel", action: cancel)
                    .buttonStyle(QuietButtonStyle())
                    .disabled(phase != .idle)
                    .accessibilityIdentifier("confirm.cancel")
            }
            .padding(.top, 4)
        }
        .motion(Motion.arrive, value: problem)
        .feedback(.weighty, trigger: appeared) { _, new in new }
        .onAppear { appeared = true }
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .interactiveDismissDisabled(phase != .idle)
    }
}

/// A simple yes-or-no confirmation, as a full-width alert at every text size. The system dialog was tried at default
/// sizes, but at accessibility sizes iOS draws it as a narrow pop-up that splits words and hides its buttons, and every
/// way of swapping between the two lost something: swapping the content rebuilt the screen and reset what someone
/// chose or typed, and hanging either presentation anywhere but the content kept the alert out of VoiceOver.
/// Every caller supplies its own cancel button ("Keep it", "Not now").
struct Confirmation<Actions: View, Message: View>: ViewModifier {
    let title: Text
    @Binding var isPresented: Bool
    let actions: Actions
    let message: Message

    func body(content: Content) -> some View {
        content.alert(title, isPresented: $isPresented) { actions } message: { message }
    }
}

extension View {
    func confirmation<A: View, M: View>(_ title: Text, isPresented: Binding<Bool>, @ViewBuilder actions: () -> A, @ViewBuilder message: () -> M) -> some View {
        modifier(Confirmation(title: title, isPresented: isPresented, actions: actions(), message: message()))
    }
    func confirmation<A: View, M: View>(_ title: LocalizedStringKey, isPresented: Binding<Bool>, @ViewBuilder actions: () -> A, @ViewBuilder message: () -> M) -> some View {
        confirmation(Text(title), isPresented: isPresented, actions: actions, message: message)
    }
    func confirmation<A: View>(_ title: LocalizedStringKey, isPresented: Binding<Bool>, @ViewBuilder actions: () -> A) -> some View {
        confirmation(Text(title), isPresented: isPresented, actions: actions, message: { EmptyView() })
    }
}

/// A button with no shape or padding of its own; it dims a little while pressed.
struct BareButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.85 : 1)
    }
}

/// Type-erased button style, so a view can choose its style at run time.
struct AnyButtonStyle: ButtonStyle {
    private let make: (Configuration) -> AnyView
    init<S: ButtonStyle>(_ style: S) { make = { AnyView(style.makeBody(configuration: $0).transition(.inPlace)) } }
    func makeBody(configuration: Configuration) -> some View { make(configuration) }
}

// MARK: - Swipe

/// A row in a card that reveals actions with a horizontal swipe: the leading action from the left edge, the trailing
/// one from the right. Tapping a revealed action runs it; a tap on the row while open closes it. The same actions are
/// offered to VoiceOver and Voice Control as named actions, and screens keep a visible way to reach them, so the swipe
/// is a shortcut, never the only way.
struct SwipeRow<Content: View>: View {
    struct Action {
        let title: LocalizedStringKey
        let icon: String
        let tint: Color
        let run: () -> Void
    }

    var leading: Action? = nil
    var trailing: Action? = nil
    /// What a plain tap on the row does.
    let tap: () -> Void
    /// The row's accessibility identifier.
    let identifier: String
    @ViewBuilder var content: Content

    @State private var offset: CGFloat = 0
    /// True from the moment a horizontal drag is recognised until just after it ends, so lifting the finger after a
    /// swipe doesn't also open the row.
    @State private var swiping = false
    @State private var settledOffset: CGFloat = 0
    @State private var passed = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.layoutDirection) private var direction
    @Environment(\.dynamicTypeSize) private var typeSize

    /// How far a swipe opens: wide enough for the action's word, and wider when text is larger.
    @ScaledMetric(relativeTo: .caption) private var revealWidth: CGFloat = 96
    private var reveal: CGFloat { min(revealWidth, 160) }
    private var open: Bool { settledOffset != 0 }

    var body: some View {
        Button { if !swiping { tap() } } label: { content }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier(identifier)
            .accessibilityActions {
                if let leading { Button(leading.title, action: leading.run) }
                if let trailing { Button(trailing.title, action: trailing.run) }
            }
            .allowsHitTesting(!open)
            // While open, a tap on the row closes it; this layer moves with the row so it never covers the action.
            .overlay { if open { Color.clear.contentShape(Rectangle()).onTapGesture { close() } } }
            .offset(x: offset)
            // The text that slides toward the card's edge fades out there instead of being cut mid-letter.
            .mask(edgeFade)
            // The action fills the row's full height behind it, a plain block that the card's rounded edge clips.
            .background {
                HStack(spacing: 0) {
                    if let leading, offset > 0 { actionBlock(leading, edge: .trailing).frame(width: offset) }
                    Spacer(minLength: 0)
                    if let trailing, offset < 0 { actionBlock(trailing, edge: .leading).frame(width: -offset) }
                }
            }
            .clipped()
            .simultaneousGesture(drag)
            .feedback(.threshold, trigger: passed)
    }

    /// The fade spans the whole distance the row has moved, and its outer third is fully clear, so words have faded out
    /// before they reach the card's edge and nothing reads as cut off.
    private var edgeFade: some View {
        let fade = min(abs(offset), reveal)
        let stops: [Gradient.Stop] = [.init(color: .clear, location: 0), .init(color: .clear, location: 0.35), .init(color: .black, location: 1)]
        return HStack(spacing: 0) {
            if offset < 0 { LinearGradient(stops: stops, startPoint: .leading, endPoint: .trailing).frame(width: fade) }
            Rectangle()
            if offset > 0 { LinearGradient(stops: stops, startPoint: .trailing, endPoint: .leading).frame(width: fade) }
        }
    }

    /// `edge` keeps the icon and word beside the row while the block widens, so they're revealed, not stretched.
    private func actionBlock(_ action: Action, edge: Alignment) -> some View {
        Button {
            close()
            action.run()
        } label: {
            // A row at accessibility sizes runs taller than the screen; the label stays at its top, beside the name.
            ZStack(alignment: Alignment(horizontal: edge.horizontal, vertical: typeSize.isAccessibilitySize ? .top : .center)) {
                Rectangle().fill(action.tint)
                VStack(spacing: 4) {
                    Icon(action.icon, size: 20)
                    Text(action.title).font(NV.Font.caption).lineLimit(1).minimumScaleFactor(0.8)
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 8)
                .padding(.vertical, typeSize.isAccessibilitySize ? 20 : 0)
                .frame(width: reveal)
            }
            .clipped()
        }
        .buttonStyle(BareButtonStyle())
        // Shown only while the row is open; VoiceOver reaches the same choice through the row's named actions, and
        // Voice Control can say the word it sees.
    }

    private var drag: some Gesture {
        DragGesture(minimumDistance: 18)
            .onChanged { value in
                let dx = value.translation.width * (direction == .rightToLeft ? -1 : 1)
                guard swiping || abs(dx) > abs(value.translation.height) * 1.4 else { return }
                swiping = true
                var next = settledOffset + dx
                if leading == nil { next = min(next, 0) }
                if trailing == nil { next = max(next, 0) }
                // Past the reveal width the row follows the finger more slowly.
                if abs(next) > reveal { next = (next > 0 ? 1 : -1) * (reveal + (abs(next) - reveal) * 0.25) }
                if (abs(offset) < reveal * 0.6) != (abs(next) < reveal * 0.6) { passed += 1 }
                offset = next
            }
            .onEnded { _ in
                Task { try? await Task.sleep(for: .milliseconds(80)); swiping = false }
                let target: CGFloat = abs(offset) >= reveal * 0.6 ? (offset > 0 ? reveal : -reveal) : 0
                // Under Reduce Motion the row jumps to where it settles instead of gliding there.
                withAnimation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.86)) {
                    offset = target
                    settledOffset = target
                }
            }
    }

    private func close() {
        withAnimation(reduceMotion ? nil : Motion.leave) { offset = 0; settledOffset = 0 }
    }
}

/// Half and full height, or full height only at accessibility sizes, where the half sheet shows little more than its
/// title (defect E-28).
private struct MediumOrLarge: ViewModifier {
    @Environment(\.dynamicTypeSize) private var typeSize
    func body(content: Content) -> some View {
        content.presentationDetents(typeSize.isAccessibilitySize ? [.large] : [.medium, .large])
    }
}

extension View {
    func mediumOrLarge() -> some View { modifier(MediumOrLarge()) }
}

/// A two- or three-way switch on a light surface: a quiet track and a white thumb that slides to the choice (a fade
/// under Reduce Motion). Side by side, or stacked at accessibility sizes so no label shrinks or wraps inside a pill.
struct QuietSegments<Value: Hashable>: View {
    @Binding var selection: Value
    let options: [(Value, LocalizedStringKey)]
    let label: LocalizedStringKey
    @Namespace private var thumb
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let stacked = typeSize.isAccessibilitySize
        (stacked ? AnyLayout(VStackLayout(spacing: 4)) : AnyLayout(HStackLayout(spacing: 0))) {
            ForEach(Array(options.enumerated()), id: \.offset) { _, option in
                let chosen = option.0 == selection
                Button {
                    withAnimation(reduceMotion ? nil : .snappy(duration: 0.25)) { selection = option.0 } // Under Reduce Motion the thumb moves at once.
                } label: {
                    Text(option.1).font(NV.Font.bodySmallStrong).lineLimit(1)
                        .foregroundStyle(chosen ? NV.Color.ink : NV.Color.greyOnFill)
                        .padding(.vertical, stacked ? 8 : 0)
                        // Each segment is a full 44 pt target; on one line the thumb sits 4 pt inside it.
                        .frame(maxWidth: .infinity, minHeight: NV.target)
                        .background {
                            if chosen {
                                RoundedRectangle(cornerRadius: stacked ? 20 : 100, style: .continuous).fill(NV.Color.thumb)
                                    .padding(.vertical, stacked ? 0 : 4)
                                    .matchedGeometryEffect(id: "thumb", in: thumb)
                                    .shadow(color: .black.opacity(0.1), radius: 4, y: 1)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(chosen ? [.isSelected] : [])
            }
        }
        .padding(.horizontal, 4).padding(.vertical, stacked ? 4 : 0)
        .frame(minHeight: NV.target)
        .background(RoundedRectangle(cornerRadius: stacked ? 24 : 100, style: .continuous).fill(NV.Color.quiet))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(label))
        .feedback(.selection, trigger: selection)
    }
}
