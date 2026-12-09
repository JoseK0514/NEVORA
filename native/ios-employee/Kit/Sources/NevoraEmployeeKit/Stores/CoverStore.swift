import Foundation
import Observation

/// Find cover for one approved can't-work. The server keeps every rule; this store reads the cover, follows it while it's
/// open, and sends offers with one operation ID per tap so a retry never sends twice.
@MainActor @Observable
public final class CoverStore {
    public private(set) var cover: Loadable<OwnerCover> = .idle
    public private(set) var offering = false
    public let calloutId: String
    let app: AppModel

    /// How often the screen refreshes while the cover is open, so a claim shows without a pull.
    public static let followInterval: Duration = .seconds(15)

    public init(app: AppModel, calloutId: String) { self.app = app; self.calloutId = calloutId }

    public func load() async {
        cover = .loading(previous: cover.value)
        do { cover = .loaded(try await app.client.ownerCover(calloutId: calloutId)) }
        catch let error as APIError { app.handle(error); cover = .failed(error, previous: cover.value) }
        catch is CancellationError { cover = .cancelled(previous: cover.value) }
        catch { cover = .failed(.unavailable, previous: cover.value) }
    }

    /// Whether the screen should keep refreshing: only while someone could still take the shift or it waits on the Owner.
    public var isLive: Bool {
        guard let status = cover.value?.status else { return true }
        return status == .open || status == .waiting
    }

    /// Refreshes every `followInterval` while the cover is live. Run it from the screen's `.task`; it stops when the
    /// screen goes away (the task is cancelled) or the cover settles.
    public func follow(every interval: Duration = CoverStore.followInterval) async {
        while !Task.isCancelled && isLive {
            try? await Task.sleep(for: interval)
            guard !Task.isCancelled else { return }
            await load()
        }
    }

    /// One tap, one operation ID: resent on an unknown outcome or a dropped connection, then the cover reloads so the
    /// screen shows who was asked.
    public func offer(_ employeeIds: [String]) async -> Result<CoverOfferOutcome, APIError> {
        guard !offering, !employeeIds.isEmpty else { return .failure(.invalid) }
        offering = true
        defer { offering = false }
        let operationId = UUID()
        var result: Result<CoverOfferOutcome, APIError> = .failure(.unavailable)
        for attempt in 0..<3 {
            do {
                let outcome = try await app.client.offerCover(calloutId: calloutId, employeeIds: employeeIds, operationId: operationId)
                result = .success(outcome)
                if outcome != .unknown { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
            if attempt < 2 { try? await Task.sleep(for: .milliseconds(400 * (attempt + 1))) }
        }
        await load()
        return result
    }
}
