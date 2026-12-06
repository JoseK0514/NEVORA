import Foundation
import Observation

/// The Owner's Schedule: weeks, the shift editor's checks and writes, Copy last week and Publish. The server keeps
/// every rule; each write is checked against the version the screen showed, and after each write the store reloads the
/// week so the screen shows the server's record, not an assumed one.
@MainActor @Observable
public final class OwnerScheduleStore {
    /// Weeks by Monday. What's on screen stays while a refresh runs.
    public private(set) var weeks: [String: Loadable<OwnerWeek>] = [:]
    /// The Monday of this week at the company, once the server has said.
    public private(set) var currentWeek: String?
    /// The write on its way, if any. One at a time.
    public private(set) var writing: Write?

    public enum Write: Equatable, Sendable { case saving, deleting(String), copying, publishing }

    /// Kept while the request stays the same, so a second tap after a lost reply replays the first request.
    private var createOperation: (week: String, draft: ShiftDraft, id: UUID)?
    private var copyOperation: (week: String, id: UUID)?
    private var publishOperation: (week: String, version: String, id: UUID)?

    let app: AppModel
    let pause: @Sendable (Duration) async -> Void

    public init(app: AppModel, pause: @escaping @Sendable (Duration) async -> Void = { try? await Task.sleep(for: $0) }) {
        self.app = app
        self.pause = pause
    }

    public func week(_ monday: String) -> Loadable<OwnerWeek> { weeks[monday] ?? .idle }

    /// The failure that stopped the first load (before the server said which week is this week), so the screen can say why.
    public private(set) var firstLoadError: APIError?

    /// Loads this week first (the server knows the company's today). Returns its Monday.
    @discardableResult
    public func loadCurrent() async -> String? {
        if let currentWeek { await load(currentWeek); return currentWeek }
        firstLoadError = nil
        do {
            let week = try await app.client.ownerWeek("current")
            currentWeek = week.currentWeekStart
            weeks[week.weekStart] = .loaded(week)
            return week.weekStart
        } catch let error as APIError {
            app.handle(error); firstLoadError = error
        } catch { firstLoadError = .unavailable }
        return nil
    }

    public func load(_ monday: String) async {
        let previous = weeks[monday]?.value
        weeks[monday] = .loading(previous: previous)
        do { weeks[monday] = .loaded(try await app.client.ownerWeek(monday)) }
        catch let error as APIError { app.handle(error); weeks[monday] = .failed(error, previous: previous) }
        catch { weeks[monday] = .failed(.unavailable, previous: previous) }
    }

    // MARK: Shift editor

    /// The web's conflicts for this shift, before saving. Nothing is written.
    public func check(_ draft: ShiftDraft, week: String, editing shiftId: String?) async -> Result<[ShiftIssue], APIError> {
        do { return .success(try await app.client.checkShift(week: week, draft, editing: shiftId)) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// Adds a shift, or saves an edit against the version the editor opened with.
    public func save(_ draft: ShiftDraft, week: String, editing shift: OwnerShift?) async -> Result<ShiftWriteOutcome, APIError> {
        guard writing == nil else { return .failure(.invalid) }
        writing = .saving
        defer { writing = nil }
        let result: Result<ShiftWriteOutcome, APIError>
        if let shift {
            result = await retryingWrite { [client = app.client] in try await client.editShift(shift.id, draft, expectedVersion: shift.version) }
        } else {
            if createOperation?.week != week || createOperation?.draft != draft { createOperation = (week, draft, UUID()) }
            let operationId = createOperation!.id
            result = await retryingWrite { [client = app.client] in try await client.createShift(week: week, draft, operationId: operationId) }
            if case .success(.saved) = result { createOperation = nil }
        }
        if case .success(let outcome) = result, outcome != .unknown {
            await load(week)
            // A shift moved to another week shows up there too.
            if let moved = Self.monday(of: draft.date), moved != week, weeks[moved] != nil { await load(moved) }
        }
        return result
    }

    /// The editor closed without saving; the next one starts a new operation.
    public func discardDraft() { createOperation = nil }

    public func delete(_ shift: OwnerShift, week: String) async -> Result<ShiftWriteOutcome, APIError> {
        guard writing == nil else { return .failure(.invalid) }
        writing = .deleting(shift.id)
        defer { writing = nil }
        let result = await retryingWrite { [client = app.client] in try await client.deleteShift(shift.id, expectedVersion: shift.version) }
        if case .success(let outcome) = result, outcome != .unknown { await load(week) }
        return result
    }

    // MARK: Copy last week

    public func copyPreview(_ week: String) async -> Result<CopySummary, APIError> {
        do { return .success(try await app.client.copyPreview(week: week)) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    public func copyLastWeek(into week: String) async -> Result<CopyOutcome, APIError> {
        guard writing == nil else { return .failure(.invalid) }
        writing = .copying
        defer { writing = nil }
        if copyOperation?.week != week { copyOperation = (week, UUID()) }
        let operationId = copyOperation!.id
        let result = await retrying(until: { $0 != .unknown }) { [client = app.client] in try await client.copyLastWeek(into: week, operationId: operationId) }
        if case .success(.copied) = result { copyOperation = nil; await load(week) }
        return result
    }

    // MARK: Publish

    public func publishReview(_ week: String) async -> Result<PublishReview, APIError> {
        do { return .success(try await app.client.publishReview(week: week)) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// Publishes the week as the review showed it. If anything changed since, the server says so and nothing is published.
    public func publish(_ week: String, review: PublishReview) async -> Result<PublishOutcome, APIError> {
        guard writing == nil else { return .failure(.invalid) }
        writing = .publishing
        defer { writing = nil }
        if publishOperation?.week != week || publishOperation?.version != review.version { publishOperation = (week, review.version, UUID()) }
        let operationId = publishOperation!.id
        let result = await retrying(until: { $0 != .unknown }) { [client = app.client] in
            try await client.publish(week: week, expectedVersion: review.version, operationId: operationId)
        }
        if case .success(.published) = result { publishOperation = nil }
        if case .success(let outcome) = result, outcome != .unknown { await load(week) }
        return result
    }

    // MARK: Plumbing

    /// The Monday of a YYYY-MM-DD date.
    public static func monday(of date: String) -> String? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let parser = DateFormatter()
        parser.calendar = calendar; parser.timeZone = calendar.timeZone; parser.locale = Locale(identifier: "en_US_POSIX"); parser.dateFormat = "yyyy-MM-dd"
        guard let day = parser.date(from: date) else { return nil }
        let weekday = calendar.component(.weekday, from: day) // 1 = Sunday
        guard let monday = calendar.date(byAdding: .day, value: weekday == 1 ? -6 : 2 - weekday, to: day) else { return nil }
        return parser.string(from: monday)
    }

    /// One tap: an unknown outcome or a dropped connection is sent again (with the same operation ID where there is
    /// one, so the server replays it); anything else is returned as it came.
    private func retrying<T: Sendable & Equatable>(until settled: (T) -> Bool, _ attempt: @escaping @Sendable () async throws -> T) async -> Result<T, APIError> {
        var result: Result<T, APIError> = .failure(.unavailable)
        for retry in 0..<3 {
            if retry > 0 { await pause(.milliseconds(400 * retry)) }
            do {
                let value = try await attempt()
                result = .success(value)
                if settled(value) { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
        }
        return result
    }

    private func retryingWrite(_ attempt: @escaping @Sendable () async throws -> ShiftWriteOutcome) async -> Result<ShiftWriteOutcome, APIError> {
        await retrying(until: { $0 != .unknown }, attempt)
    }
}
