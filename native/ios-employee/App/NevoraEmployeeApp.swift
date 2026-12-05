import SwiftUI
import NevoraEmployeeKit

@main
struct NevoraEmployeeApp: App {
    @State private var app: AppModel?
    @State private var configurationProblem = false
    @Environment(\.scenePhase) private var scenePhase

    init() {
        if let origin = Self.backendOrigin() {
            let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
            let tokens = KeychainTokenStore(service: (Bundle.main.bundleIdentifier ?? "nevora") + ".session")
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("-nevora-reset-session") { tokens.clear() }
            #endif
            _app = State(initialValue: AppModel(client: APIClient(origin: origin, tokens: tokens, appVersion: version)))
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

    var body: some Scene {
        WindowGroup {
            Group {
                if let app {
                    RootView()
                        .environment(app)
                        .task { await app.launch() }
                        .onChange(of: scenePhase) { _, phase in
                            if phase == .active { Task { await app.resume() } }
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
