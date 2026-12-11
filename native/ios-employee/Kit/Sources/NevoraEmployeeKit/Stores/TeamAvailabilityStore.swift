import Foundation
import Observation

/// The Owner's team availability: one week at a time, who still owes it, and the week's deadline.
@MainActor @Observable
public final class TeamAvailabilityStore {
    public private(set) var week: Loadable<OwnerAvailabilityWeek> = .idle
    /// The Monday shown; nil until the first load, which reads the week the web would show.
    public private(set) var weekStart: String?
    public private(set) var savingDeadline = false
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        week = .loading(previous: week.value)
        do {
            let read = try await app.client.ownerAvailability(week: weekStart)
            weekStart = read.weekStart
            week = .loaded(read)
        } catch let error as APIError { app.handle(error); week = .failed(error, previous: week.value) }
        catch is CancellationError { week = .cancelled(previous: week.value) }
        catch { week = .failed(.unavailable, previous: week.value) }
    }

    public func show(week monday: String) async {
        guard monday != weekStart else { return await load() }
        weekStart = monday
        week = .idle
        await load()
    }

    /// Sets (or, with nil, clears) the shown week's deadline in the workplace's zone, then reloads.
    public func setDeadline(_ deadline: Date?) async -> Result<CommandOutcome, APIError> {
        guard let read = week.value, !savingDeadline else { return .failure(.invalid) }
        let draft = AvailabilityDeadlineDraft(weekStart: read.weekStart, deadline: deadline, timeZone: read.timeZone)
        guard draft.problem == nil else { return .failure(.invalid) }
        savingDeadline = true
        defer { savingDeadline = false }
        // Setting a deadline is the same whenever it lands, so a dropped reply is simply sent again.
        let result = await app.sendRetrying { _ in try await self.app.client.setAvailabilityDeadline(draft) }
        await load()
        return result
    }
}

/// One person's time-off balance for the Owner, and adjustments to it.
@MainActor @Observable
public final class TimeOffBalanceStore {
    public let employeeId: String
    public private(set) var balance: Loadable<OwnerTimeOffBalance> = .idle
    public private(set) var adjusting = false
    let app: AppModel

    public init(app: AppModel, employeeId: String) { self.app = app; self.employeeId = employeeId }

    public func load() async {
        balance = .loading(previous: balance.value)
        do { balance = .loaded(try await app.client.timeOffBalance(employeeId: employeeId)) }
        catch let error as APIError { app.handle(error); balance = .failed(error, previous: balance.value) }
        catch is CancellationError { balance = .cancelled(previous: balance.value) }
        catch { balance = .failed(.unavailable, previous: balance.value) }
    }

    /// Sends one adjustment. The draft carries its operation ID, so a resend adds it once. `changed` means the policy
    /// moved, the balance would drop below zero, or the date is ahead of the workplace's today: reload and check.
    public func adjust(_ draft: TimeOffAdjustmentDraft) async -> Result<CommandOutcome, APIError> {
        guard !adjusting, draft.employeeId == employeeId, draft.problem == nil else { return .failure(.invalid) }
        adjusting = true
        defer { adjusting = false }
        let result = await app.sendRetrying { _ in try await self.app.client.adjustTimeOff(draft) }
        await load()
        return result
    }
}

extension AppModel {
    /// Up to three tries with one operation ID: again on an unknown outcome or a dropped connection, never on an answer.
    func sendRetrying(_ attempt: (UUID) async throws -> CommandOutcome) async -> Result<CommandOutcome, APIError> {
        let operationId = UUID()
        var result: Result<CommandOutcome, APIError> = .failure(.unavailable)
        for tries in 0..<3 {
            do {
                let outcome = try await attempt(operationId)
                result = .success(outcome)
                if outcome != .unknown { break }
            } catch let error as APIError {
                handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
            if tries < 2 { try? await Task.sleep(for: .milliseconds(400 * (tries + 1))) }
        }
        return result
    }
}
