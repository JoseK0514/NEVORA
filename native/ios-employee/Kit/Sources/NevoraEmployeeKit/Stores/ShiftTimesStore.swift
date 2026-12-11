import Foundation
import Observation

/// The Owner's shift times: every location's list, and one add, change or remove at a time.
@MainActor @Observable
public final class ShiftTimesStore {
    public private(set) var times: Loadable<OwnerShiftTimes> = .idle
    /// The location whose save is on its way.
    public private(set) var saving: String?
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        times = .loading(previous: times.value)
        do { times = .loaded(try await app.client.shiftTimes()) }
        catch let error as APIError { app.handle(error); times = .failed(error, previous: times.value) }
        catch is CancellationError { times = .cancelled(previous: times.value) }
        catch { times = .failed(.unavailable, previous: times.value) }
    }

    /// Sends one draft, then reloads, so the list and every location's version are the server's. The draft carries its
    /// operation ID and the version it was made from: a resend after a lost reply lands once, and a save made from an
    /// older list comes back `changed`.
    public func save(_ draft: ShiftTimeDraft) async -> Result<CommandOutcome, APIError> {
        guard saving == nil, draft.problem == nil else { return .failure(.invalid) }
        saving = draft.locationId
        defer { saving = nil }
        let result = await app.sendRetrying { _ in try await self.app.client.saveShiftTime(draft) }
        await load()
        return result
    }
}
