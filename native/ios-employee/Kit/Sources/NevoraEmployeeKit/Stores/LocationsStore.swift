import Foundation
import Observation

/// The Owner's locations: the list, and one add, edit, close or reopen at a time.
@MainActor @Observable
public final class LocationsStore {
    public private(set) var list: Loadable<OwnerLocations> = .idle
    public private(set) var saving = false
    /// What the last refused close said must be finished first; empty otherwise.
    public private(set) var blockers: [String] = []
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        list = .loading(previous: list.value)
        do { list = .loaded(try await app.client.locations()) }
        catch let error as APIError { app.handle(error); list = .failed(error, previous: list.value) }
        catch is CancellationError { list = .cancelled(previous: list.value) }
        catch { list = .failed(.unavailable, previous: list.value) }
    }

    /// Sends one draft, then reloads, so the list and every version are the server's. The draft's operation ID makes
    /// a resend of an add land once; an edit made from an older list comes back `changed`.
    public func save(_ draft: LocationDraft) async -> Result<CommandOutcome, APIError> {
        guard !saving, draft.problem == nil else { return .failure(.invalid) }
        saving = true
        defer { saving = false }
        var refusedWith: [String] = []
        let result = await app.sendRetrying { _ in
            let reply = try await self.app.client.saveLocation(draft)
            refusedWith = reply.blockers
            return reply.outcome
        }
        blockers = refusedWith
        await load()
        return result
    }

    public func clearBlockers() { blockers = [] }
}
