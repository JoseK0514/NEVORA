import Foundation
import Observation

/// One week's open places. Filling one goes through the schedule's own store (the same new-shift route, operation IDs
/// and rule checks as adding a shift), then both reload.
@MainActor @Observable
public final class CoverageStore {
    public let week: String
    public private(set) var coverage: Loadable<OwnerCoverage> = .idle
    /// The place being filled.
    public private(set) var filling: String?
    let app: AppModel

    public init(app: AppModel, week: String) { self.app = app; self.week = week }

    public func load() async {
        coverage = .loading(previous: coverage.value)
        do { coverage = .loaded(try await app.client.coverage(week: week)) }
        catch let error as APIError { app.handle(error); coverage = .failed(error, previous: coverage.value) }
        catch is CancellationError { coverage = .cancelled(previous: coverage.value) }
        catch { coverage = .failed(.unavailable, previous: coverage.value) }
    }

    /// Adds one shift for this person on this place, then reloads coverage so the place shrinks or goes away.
    public func fill(_ gap: OwnerCoverage.Gap, at location: OwnerCoverage.Location, with person: OwnerCoverage.Candidate,
                     schedule: OwnerScheduleStore) async -> Result<ShiftWriteOutcome, APIError> {
        guard filling == nil else { return .failure(.invalid) }
        filling = gap.id
        defer { filling = nil }
        let result = await schedule.save(gap.shift(for: person.employeeId, at: location.id), week: week, editing: nil)
        await load()
        return result
    }
}
