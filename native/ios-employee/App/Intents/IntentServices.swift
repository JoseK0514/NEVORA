import Foundation
import NevoraEmployeeKit

/// What App Intents use when they run: the same server, session and snapshot as the app. Intents run in the app's
/// process, sometimes without a window, so they build their own client from the same Keychain items rather than
/// reaching into the running screens.
enum IntentServices {
    static var bundleId: String { Bundle.main.bundleIdentifier ?? "nevora" }

    /// The signed-in client, or nil when this phone has no session or the build has no server.
    @MainActor static func client() async -> APIClient? {
        guard let origin = NevoraEmployeeApp.backendOrigin() else { return nil }
        #if DEBUG
        let development = true
        #else
        let development = false
        #endif
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        let client = APIClient(origin: origin, hosting: NevoraEmployeeApp.hosting(), tokens: KeychainTokenStore(service: bundleId + ".session"),
                               workplaces: DefaultsWorkplaceMemory(), allowsDevelopmentHTTP: development, appVersion: version)
        return await client.hasSession ? client : nil
    }

    /// The App Group snapshot, or nil until the App Group entitlement is on.
    static var glance: GlanceStore? { FileGlanceStore(appGroup: GlanceGroup.identifier(appBundleId: bundleId)) }

    static let links: PendingLinkStore = DefaultsPendingLink()

    /// Gives up on a slow server so Siri can answer from the snapshot instead.
    static func quickly<T: Sendable>(seconds: Double = 6, _ work: @escaping @Sendable () async throws -> T) async -> T? {
        await withTaskGroup(of: T?.self) { group in
            group.addTask { try? await work() }
            group.addTask { try? await Task.sleep(for: .seconds(seconds)); return nil }
            let first = await group.next() ?? nil
            group.cancelAll()
            return first
        }
    }

    /// A fresh Employee snapshot, saved for the widgets; nil when the server didn't answer in time.
    @MainActor static func refreshEmployee(_ client: APIClient) async -> GlanceSnapshot? {
        let snapshot = await quickly {
            async let me = client.me()
            async let home = client.home()
            async let hours = try? client.hoursNow()
            return GlanceSnapshot.employee(id: try await me.employee.id, home: try await home, hours: await hours, now: .now)
        }
        if let snapshot { GlanceWriter.save(snapshot) }
        return snapshot
    }

    /// A fresh Owner snapshot (Today, and Requests when it answers), saved for the widgets.
    @MainActor static func refreshOwner(_ client: APIClient) async -> GlanceSnapshot? {
        let snapshot = await quickly {
            async let me = client.ownerMe()
            async let today = client.ownerToday()
            async let requests = try? client.ownerRequests()
            return GlanceSnapshot.owner(id: try await me.employee.id, today: try await today, requests: await requests, now: .now)
        }
        if let snapshot { GlanceWriter.save(snapshot) }
        return snapshot
    }
}
