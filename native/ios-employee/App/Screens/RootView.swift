import SwiftUI
import NevoraEmployeeKit

struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            switch app.phase {
            case .launching:
                LaunchView()
            case .signedOut(let reason):
                SignInView(reason: reason)
                    .transition(.opacity)
            case .signedIn(let me):
                MainTabs(me: me)
                    .id(me.employee.id)
                    .transition(.opacity)
            case .signedInOwner(let owner):
                OwnerTabs(owner: owner)
                    .id(owner.employee.id)
                    .transition(.opacity)
            case .unreachable:
                UnreachableView()
            }
            // App-switcher privacy: schedule and request details are covered while the app is not active.
            if scenePhase != .active, app.signedInId != nil {
                LaunchView().transition(.opacity)
            }
        }
        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: phaseKey)
        // Signing in lands with a light success tap; resuming a saved session stays quiet.
        .sensoryFeedback(.success, trigger: phaseKey) { old, new in old == "signedOut" && new.hasPrefix("in-") }
    }

    private var phaseKey: String {
        switch app.phase {
        case .launching: "launching"
        case .signedOut: "signedOut"
        case .signedIn(let me): "in-\(me.employee.id)"
        case .signedInOwner(let owner): "in-\(owner.employee.id)"
        case .unreachable: "unreachable"
        }
    }
}

/// Launch and app-switcher cover: the official wordmark on the teal band. The system launch screen is the
/// same teal, so the hand-off is seamless; the brand settles in once, quietly.
struct LaunchView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false
    var body: some View {
        ZStack {
            HeroBackground().ignoresSafeArea()
            Wordmark(color: .white, width: 168)
            .opacity(shown ? 1 : 0)
            .scaleEffect(shown || reduceMotion ? 1 : 0.96)
        }
        .onAppear { withAnimation(reduceMotion ? .easeOut(duration: 0.2) : Motion.arrive) { shown = true } }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: "NEVORA"))
    }
}

/// A saved session exists but NEVORA didn't answer. The person stays signed in; nothing is shown until the server
/// confirms the session again.
struct UnreachableView: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        HeroScreen(refresh: { await app.confirm() }) {
            HeroTopBar()
            HeroTitle(title: Text("Can’t reach NEVORA")).padding(.top, 10)
        } content: {
            StatePanel(tone: .warning, icon: "offline", title: Text("NEVORA didn’t respond."),
                       message: Text("Check your connection, then try again. You’re still signed in."),
                       actionTitle: "Try again") { await app.confirm() }
        }
    }
}
