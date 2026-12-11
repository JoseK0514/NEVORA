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
            if scenePhase != .active, app.shownId != nil {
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
        .onOpenURL { url in
            if let link = GlanceLink(url: url) { links.pending = link } else { openAccountLink(url) }
        }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in openAccountLink(activity.webpageURL) }
        #if DEBUG
        .task {
            let args = ProcessInfo.processInfo.arguments
            for flag in ["-nevora-open-account-link", "-nevora-open-invitation", "-nevora-open-signup-link"] {
                if let index = args.firstIndex(of: flag), args.indices.contains(index + 1) {
                    openAccountLink(URL(string: args[index + 1]))
                    break
                }
            }
        }
        #endif
        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: phaseKey)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: app.billingUnavailable)
        // Signing in lands with a light success tap; resuming a saved session stays quiet.
        .feedback(.done, trigger: phaseKey) { old, new in old == "signedOut" && new.hasPrefix("in-") }
        // A purchase or a plan change reopens a paused company: the same light tap as NEVORA opens.
        .feedback(.done, trigger: phaseKey) { old, new in old.hasSuffix("-paused") && new.hasPrefix("in-") && !new.hasSuffix("-paused") }
    }

    private var covered: Bool { lock.locked && app.shownId != nil }

    private var sessionKey: String {
        switch app.phase {
        case .launching: "launching"
        case .signedOut: "signedOut"
        case .signedIn(let me): "employee-\(me.employee.id)"
        case .signedInOwner(let owner): "owner-\(owner.employee.id)"
        case .unreachable: "unreachable-\(app.savedSchedule?.employeeId ?? "")"
        }
    }

    /// Mail links belong to the signed-out flow. A cold launch waits for the saved session to be checked.
    private func openAccountLink(_ url: URL?) {
        switch app.phase {
        case .launching, .signedOut:
            if let url, let link = app.client.accountLink(url) { links.account = link }
        default:
            break
        }
    }

    private func sessionChanged() {
        switch app.phase {
        case .signedOut:
            lock.signedOut(); shifts.stop(); GlanceWriter.clear(); SessionShare.clear()
        case .signedIn(let me):
            links.account = nil
            lock.signedIn(me.employee.id); shifts.start(employeeId: me.employee.id, client: app.client); SessionShare.sync(owner: false)
        case .signedInOwner(let owner):
            links.account = nil
            lock.signedIn(owner.employee.id); shifts.stop(); SessionShare.sync(owner: true)
            #if DEBUG
            Task { await TestBanner.schedule(app.client) }
            #endif
        case .unreachable:
            links.account = nil
            // The saved schedule is behind the same Face ID cover as the app. Face ID works without a signal.
            if let id = app.savedSchedule?.employeeId { lock.signedIn(id) }
        case .launching:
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
            .opacity(shown || reduceMotion ? 1 : 0)
            .scaleEffect(shown || reduceMotion ? 1 : 0.96)
        }
        .onAppear { withAnimation(reduceMotion ? nil : Motion.arrive) { shown = true } }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: "NEVORA"))
    }
}

/// A saved session exists but NEVORA didn't answer. The person stays signed in. An Employee whose schedule this phone
/// kept sees it, read-only and dated; nothing else is shown until the server confirms the session again.
struct UnreachableView: View {
    @Environment(AppModel.self) private var app
    @Environment(AppLock.self) private var lock
    var body: some View {
        // Only once the Face ID cover knows whose schedule this is and is open.
        if let saved = app.savedSchedule, lock.person == saved.employeeId, !lock.locked, let weeks = current(saved), !weeks.isEmpty {
            HeroScreen(refresh: { await app.confirm() }) {
                HeroTopBar()
                HeroTitle(title: Text("Your schedule"), sub: Text("Changes made after it was saved don’t show here."))
                    .padding(.top, 10)
                SavedStatus(savedAt: saved.savedAt) { await app.confirm() }.padding(.top, 16).arrive(1)
            } content: {
                ForEach(Array(weeks.enumerated()), id: \.element.weekStart) { index, week in
                    DayList(week: week, title: title(week))
                        .accessibilityElement(children: .contain)
                        .accessibilityIdentifier("offline.week.\(week.weekStart)")
                        .arrive(index + 2)
                }
            }
        } else {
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

    /// The kept weeks whose last day hasn't passed, by the company's date.
    private func current(_ saved: OfflineSchedule) -> [ScheduleWeek]? {
        guard let zone = saved.weeks.first?.timeZone else { return nil }
        return saved.weeks(from: Format.today(in: zone))
    }

    private func title(_ week: ScheduleWeek) -> Text {
        let thisWeek = CalendarMath.weekStart(of: Format.today(in: week.timeZone))
        if week.weekStart == thisWeek { return Text("This week") }
        if let thisWeek, week.weekStart == CalendarMath.addWeeks(1, to: thisWeek) { return Text("Next week") }
        return Text("Week of \(Format.weekRange(week.weekStart))")
    }
}

/// The saved schedule's status on the band, on the same glass strip as Home's live figures: a hollow ring (not
/// connected, nothing alarming), "Offline" over when it was saved, a hairline, then Try again. Side by side; one under
/// the other at accessibility sizes so nothing is cut.
private struct SavedStatus: View {
    let savedAt: Date
    let retry: () async -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .subheadline) private var ringTop: CGFloat = 6.5
    @ScaledMetric(relativeTo: .subheadline) private var ring: CGFloat = 8
    @State private var working = false

    var body: some View {
        let stacked = typeSize.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
        layout {
            HStack(alignment: .top, spacing: 10) {
                Circle().strokeBorder(.white, lineWidth: ring * 0.19).frame(width: ring, height: ring).padding(.top, ringTop)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Offline").font(NV.Font.inter(15, .semibold, relativeTo: .subheadline))
                    Text("Saved \(savedAt.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day().hour().minute()))")
                        .font(NV.Font.inter(13, .regular, relativeTo: .footnote)).monospacedDigit()
                }
                .foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 14).padding(.vertical, 11)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("offline.saved")
            Rectangle().fill(Color.white.opacity(0.14)).frame(width: stacked ? nil : 1, height: stacked ? 1 : nil)
                .accessibilityHidden(true)
            Button {
                working = true
                Task { await retry(); working = false }
            } label: {
                ZStack {
                    HStack(spacing: 6) {
                        Icon("refresh", size: 16)
                        Text("Try again")
                    }
                    .opacity(working ? 0 : 1)
                    if working { ProgressView().controlSize(.small).tint(.white) }
                }
                .font(NV.Font.inter(15, .semibold, relativeTo: .subheadline)).foregroundStyle(.white)
                .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: NV.touch)
                .frame(maxWidth: stacked ? .infinity : nil, maxHeight: .infinity)
                .contentShape(Rectangle())
            }
            .buttonStyle(PressableStyle())
            .disabled(working)
            .accessibilityLabel(Text("Try again"))
            .accessibilityIdentifier("offline.retry")
        }
        .fixedSize(horizontal: false, vertical: true)
        .heroGlass(RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous))
    }
}
