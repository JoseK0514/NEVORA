import Foundation
import Observation

/// The Owner's Today and Requests. Decisions go to the server, which keeps every rule; the lists reload after each one
/// so the screen shows the server's record, not an assumed one.
@MainActor @Observable
public final class OwnerStore {
    public private(set) var today: Loadable<OwnerToday> = .idle
    public private(set) var requests: Loadable<OwnerRequests> = .idle
    public private(set) var working: Set<String> = []
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func loadToday() async {
        today = .loading(previous: today.value)
        do { today = .loaded(try await app.client.ownerToday()) }
        catch let error as APIError { app.handle(error); today = .failed(error, previous: today.value) }
        catch is CancellationError { today = .cancelled(previous: today.value) }
        catch { today = .failed(.unavailable, previous: today.value) }
    }

    public func loadRequests() async {
        requests = .loading(previous: requests.value)
        do { requests = .loaded(try await app.client.ownerRequests()) }
        catch let error as APIError { app.handle(error); requests = .failed(error, previous: requests.value) }
        catch is CancellationError { requests = .cancelled(previous: requests.value) }
        catch { requests = .failed(.unavailable, previous: requests.value) }
    }

    /// One tap: the same decision (and operation ID) is resent on an unknown outcome or a dropped connection.
    public func decide(_ decision: OwnerDecision) async -> Result<CommandOutcome, APIError> {
        let key = decision.requestId
        guard !working.contains(key) else { return .failure(.invalid) }
        working.insert(key)
        defer { working.remove(key) }
        let result = await Retry.command(app: app) { try await self.app.client.decide(decision) }
        await loadRequests()
        return result
    }
}
