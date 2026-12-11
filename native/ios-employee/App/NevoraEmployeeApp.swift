import SwiftUI
import NevoraEmployeeKit

@main
struct NevoraEmployeeApp: App {
    @State private var app: AppModel?
    @State private var signup: SignupStore?
    @State private var billing: BillingStore?
    @State private var push: PushStore?
    @State private var shifts: LiveActivityCenter?
    @AppStorage(AppearanceChoice.key) private var appearance = AppearanceChoice.automatic.rawValue
    @State private var lock = AppLock(gate: NevoraEmployeeApp.biometrics(), memory: DefaultsLockMemory())
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var configurationProblem = false
    @Environment(\.scenePhase) private var scenePhase

    init() {
        // An hours file left from an earlier run (the app closed while the share sheet was open) goes now.
        HoursExportStore.sweep()
        // So does a pay stub left open when the app was closed.
        PayStubFile.sweep()
        NavigationTitles.apply()
        if let origin = Self.backendOrigin() {
            let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
            let service = Bundle.main.bundleIdentifier ?? "nevora"
            let tokens = KeychainTokenStore(service: service + ".session"), vault = KeychainSignupVault(service: service + ".signup")
            let workplaces = DefaultsWorkplaceMemory()
            let remembered = KeychainSignInMemory(service: service + ".signin")
            let offlineSchedule = FileOfflineScheduleStore()
            let pendingRequests = FilePendingRequestStore()
            let availabilityDrafts = FileAvailabilityDraftStore()
            #if DEBUG
            let development = true
            if ProcessInfo.processInfo.arguments.contains("-nevora-reset-session") {
                tokens.clear(); vault.clear(); workplaces.save(nil); remembered.clear(); offlineSchedule.clear(); pendingRequests.clear(); availabilityDrafts.clear()
                for key in UserDefaults.standard.dictionaryRepresentation().keys
                where key.hasPrefix("nevora.push.") || key.hasPrefix("nevora.schedule.seen.") || key.hasPrefix("nevora.lock.")
                    || key.hasPrefix("nevora.liveActivity.") || key == "nevora.intent.link" || key == AppearanceChoice.key { UserDefaults.standard.removeObject(forKey: key) }
            }
            #else
            let development = false
            #endif
            let client = APIClient(origin: origin, hosting: Self.hosting(), tokens: tokens, workplaces: workplaces,
                                   allowsDevelopmentHTTP: development, appVersion: version)
            let model = AppModel(client: client, signInMemory: remembered, offlineSchedule: offlineSchedule, pendingRequests: pendingRequests,
                                 availabilityDrafts: availabilityDrafts)
            _app = State(initialValue: model)
            _billing = State(initialValue: BillingStore(app: model, store: Self.appStore()))
            _push = State(initialValue: PushStore(app: model, system: Self.pushSystem(), keys: KeychainPushKeyStore(service: service + ".push"),
                                                  memory: DefaultsPushMemory()))
            _signup = State(initialValue: SignupStore(client: client, vault: vault))
            _shifts = State(initialValue: LiveActivityCenter(keys: KeychainPushKeyStore(service: service + ".push"), memory: DefaultsPushMemory()))
        } else {
            _configurationProblem = State(initialValue: true)
        }
    }

    /// Release reads one HTTPS origin from Info.plist. Debug may override it for local QA with
    /// `-nevora-debug-origin http://127.0.0.1:PORT` (simulator) or the Mac's LAN address (device).
    static func backendOrigin() -> BackendOrigin? {
        #if DEBUG
        let arguments = ProcessInfo.processInfo.arguments
        if let index = arguments.firstIndex(of: "-nevora-debug-origin"), arguments.indices.contains(index + 1) {
            return BackendOrigin(arguments[index + 1], allowDevelopmentHTTP: true)
        }
        if let saved = UserDefaults.standard.string(forKey: "nevora-debug-origin") {
            return BackendOrigin(saved, allowDevelopmentHTTP: true)
        }
        #endif
        let configured = Bundle.main.object(forInfoDictionaryKey: "NEVORABackendOrigin") as? String ?? ""
        #if DEBUG
        return BackendOrigin(configured, allowDevelopmentHTTP: true)
        #else
        return BackendOrigin(configured, allowDevelopmentHTTP: false)
        #endif
    }

    /// StoreKit, or in Debug UI tests (`-nevora-test-store`) a stand-in App Store with fixed prices.
    @MainActor static func appStore() -> AppStoreClient {
        #if DEBUG
        if TestAppStore.enabled { return TestAppStore() }
        #endif
        return StoreKitClient()
    }

    /// Face ID, or in Debug UI tests (`-nevora-test-faceid`) a stand-in that never shows iOS's prompt.
    static func biometrics() -> BiometricGate {
        #if DEBUG
        if TestBiometricGate.enabled { return TestBiometricGate() }
        #endif
        return LocalBiometricGate()
    }

    /// iOS notifications, or in Debug UI tests (`-nevora-test-push`) a stand-in that never contacts Apple.
    static func pushSystem() -> PushSystem {
        #if DEBUG
        if TestPushSystem.enabled { return TestPushSystem() }
        #endif
        return PushSystemClient()
    }

    /// Company hosting when the build names a portal domain (each company at `https://<workplace>.<domain>`), else the
    /// one configured server. Debug QA may pass `-nevora-companies` to accept local company origins from a stub.
    static func hosting() -> Hosting {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-nevora-companies") { return .companies(portalDomain: nil) }
        #endif
        let domain = (Bundle.main.object(forInfoDictionaryKey: "NEVORAPortalDomain") as? String ?? "").trimmingCharacters(in: .whitespaces)
        return domain.isEmpty ? .single : .companies(portalDomain: domain)
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if let app, let signup, let billing, let push, let shifts {
                    RootView()
                        .environment(app)
                        .environment(signup)
                        .environment(billing)
                        .environment(push)
                        .environment(shifts)
                        .environment(lock)
                        .environment(LinkInbox.shared)
                        .preferredColorScheme(AppearanceChoice(rawValue: appearance)?.scheme)
                        .task { await app.launch() }
                        .onChange(of: scenePhase) { _, phase in
                            if phase == .active { Task { await app.resume() } }
                        }
                        // Requests made with no signal go out as soon as the phone is back online.
                        .task { for await _ in NetworkReturns.events() { await app.sendPending() } }
                        // While something waits and the app is open, try again now and then (15 s, doubling to 5 min):
                        // a connection can come back without the phone noticing a change (Wi-Fi sign-in pages, a
                        // server outage, a weak signal that never quite dropped), and one failed try isn't the last.
                        .task(id: scenePhase == .active && app.pending.contains(where: \.isWaiting)) {
                            guard scenePhase == .active, app.pending.contains(where: \.isWaiting) else { return }
                            var wait: Double = 15
                            while (try? await Task.sleep(for: .seconds(wait))) != nil {
                                await app.sendPending()
                                wait = min(wait * 2, 300)
                            }
                        }
                } else {
                    UnconfiguredView()
                }
            }
            .tint(NV.Color.teal)
        }
    }
}

/// Shown only when a build has no valid backend origin; never in a correctly configured release.
struct UnconfiguredView: View {
    var body: some View {
        VStack(spacing: 12) {
            Icon("warning", size: 32).foregroundStyle(NV.Color.amber)
            Text("This build isn’t connected to a NEVORA server.").font(NV.Font.titleSmall).multilineTextAlignment(.center)
            Text("Install the version your company shared with you.").font(NV.Font.body).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NV.Color.canvas)
    }
}
