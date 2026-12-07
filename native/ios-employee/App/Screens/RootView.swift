import SwiftUI
import NevoraEmployeeKit

struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(BillingStore.self) private var billing
    @Environment(PushStore.self) private var push
    @Environment(AppLock.self) private var lock
    @Environment(LiveActivityCenter.self) private var shifts
    @Environment(LinkInbox.self) private var links
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            // Behind the Face ID cover nothing can be reached, VoiceOver included.
            Group {
                switch app.phase {
                case .launching:
                    LaunchView()
                case .signedOut(let reason):
                    SignInView(reason: reason)
                        .transition(.opacity)
                case .signedIn(let me):
                    if let access = app.access, access.isPaused {
                        PausedView(access: access, workspace: me.profile.workspace, employeeId: me.employee.id, owner: false)
                            .transition(.opacity)
                    } else {
                        MainTabs(me: me)
                            .id(me.employee.id)
                            .transition(.opacity)
                    }
                case .signedInOwner(let owner):
                    if let access = app.access, access.isPaused {
                        PausedView(access: access, workspace: owner.profile.workspace, employeeId: owner.employee.id, owner: true)
                            .transition(.opacity)
                    } else {
                        OwnerTabs(owner: owner)
                            .id(owner.employee.id)
                            .transition(.opacity)
                    }
                case .unreachable:
                    UnreachableView()
                }
            }
            .accessibilityHidden(covered)
            if app.billingUnavailable, app.access?.isPaused != true, app.signedInId != nil, !covered {
                VStack { Spacer(); BillingUnavailableNote().padding(.horizontal, 16).padding(.bottom, 96) }
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            // App-switcher privacy: schedule and request details are covered while the app is not active.
            if scenePhase != .active, app.signedInId != nil {
                LaunchView().transition(.opacity)
            }
        }
        // While an Owner is signed in, App Store purchases and renewals reach NEVORA; sign-out ends it.
        .task(id: app.owner?.employee.id) { if app.owner != nil { await billing.watch() } }
        // Whether this iPhone gets notifications, read at sign-in and on every return; sign-out forgets what it showed.
        .task(id: app.signedInId) { if app.signedInId != nil { await push.refresh() } else { push.reset() } }
        .onChange(of: scenePhase) { _, now in if now == .active, app.signedInId != nil { Task { await push.refresh() } } }
        // Phase 3: the Face ID cover, the widgets' snapshot, the On shift Live Activity and the banner's shared session
        // follow who is signed in; sign-out and every session end clear them.
        .onChange(of: sessionKey, initial: true) { sessionChanged() }
        // Face ID is on and NEVORA was away: the cover sits over everything, sheets included, until Face ID or the password.
        .onChange(of: covered, initial: true) { _, on in if on { LockWindow.shared.show(lock: lock, app: app) } else { LockWindow.shared.hide() } }
        .onChange(of: scenePhase) { _, now in
            switch now {
            case .background: lock.didEnterBackground()
            case .active: lock.willEnterForeground(); links.collect()
            default: break
            }
        }
        .onOpenURL { url in if let link = GlanceLink(url: url) { links.pending = link } }
        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: phaseKey)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: app.billingUnavailable)
        // Signing in lands with a light success tap; resuming a saved session stays quiet.
        .feedback(.done, trigger: phaseKey) { old, new in old == "signedOut" && new.hasPrefix("in-") }
        // A purchase or a plan change reopens a paused company: the same light tap as NEVORA opens.
        .feedback(.done, trigger: phaseKey) { old, new in old.hasSuffix("-paused") && new.hasPrefix("in-") && !new.hasSuffix("-paused") }
    }

    private var covered: Bool { lock.locked && app.signedInId != nil }

    private var sessionKey: String {
        switch app.phase {
        case .launching: "launching"
        case .signedOut: "signedOut"
        case .signedIn(let me): "employee-\(me.employee.id)"
        case .signedInOwner(let owner): "owner-\(owner.employee.id)"
        case .unreachable: "unreachable"
        }
    }

    private func sessionChanged() {
        switch app.phase {
        case .signedOut:
            lock.signedOut(); shifts.stop(); GlanceWriter.clear(); SessionShare.clear()
        case .signedIn(let me):
            lock.signedIn(me.employee.id); shifts.start(employeeId: me.employee.id, client: app.client); SessionShare.sync(owner: false)
        case .signedInOwner(let owner):
            lock.signedIn(owner.employee.id); shifts.stop(); SessionShare.sync(owner: true)
            #if DEBUG
            Task { await TestBanner.schedule(app.client) }
            #endif
        case .launching, .unreachable:
            break
        }
    }

    private var phaseKey: String {
        switch app.phase {
        case .launching: "launching"
        case .signedOut: "signedOut"
        case .signedIn(let me): "in-\(me.employee.id)" + (app.access?.isPaused == true ? "-paused" : "")
        case .signedInOwner(let owner): "in-\(owner.employee.id)" + (app.access?.isPaused == true ? "-paused" : "")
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
            // The one full-screen offline moment (brief: offline): a saved session, and NEVORA can't be reached.
            Moment(art: .offline, title: Text("NEVORA didn’t respond"),
                   message: Text("Check your connection, then try again. You’re still signed in."),
                   actionTitle: "Try again") { await app.confirm() }
        }
    }
}
