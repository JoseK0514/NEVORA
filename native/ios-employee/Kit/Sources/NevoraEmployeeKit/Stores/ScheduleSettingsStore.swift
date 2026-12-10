import Foundation
import Observation

/// The Owner's schedule settings: one read, then one staffing or request-policy save at a time, each followed by a
/// reload so every version and revision is the server's.
@MainActor @Observable
public final class ScheduleSettingsStore {
    public private(set) var settings: Loadable<OwnerScheduleSettings> = .idle
    public private(set) var saving = false
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        settings = .loading(previous: settings.value)
        do { settings = .loaded(try await app.client.scheduleSettings()) }
        catch let error as APIError { app.handle(error); settings = .failed(error, previous: settings.value) }
        catch is CancellationError { settings = .cancelled(previous: settings.value) }
        catch { settings = .failed(.unavailable, previous: settings.value) }
    }

    public func save(_ draft: StaffingDraft) async -> Result<CommandOutcome, APIError> {
        guard !saving, (1...100).contains(draft.people) else { return .failure(.invalid) }
        return await send { try await self.app.client.saveStaffing(draft) }
    }

    public func save(_ draft: RequestPolicyDraft) async -> Result<CommandOutcome, APIError> {
        guard !saving, draft.problem == nil else { return .failure(.invalid) }
        return await send { try await self.app.client.saveRequestPolicy(draft) }
    }

    private func send(_ attempt: @escaping () async throws -> CommandOutcome) async -> Result<CommandOutcome, APIError> {
        saving = true
        defer { saving = false }
        let result = await app.sendRetrying { _ in try await attempt() }
        await load()
        return result
    }
}
