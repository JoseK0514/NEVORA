import Foundation
import Observation

/// The Owner's Timecards: one week at a time, approve one person or all the clean ones, "Fix time", and Clocker
/// recovery checks. The server keeps every rule; this store reads, sends one operation ID per tap, and reloads.
@MainActor @Observable
public final class TimecardsStore {
    public private(set) var week: Loadable<OwnerTimecardWeek> = .idle
    /// The Monday shown; nil until the first load, which reads this week.
    public private(set) var weekStart: String?
    /// People whose approval is on its way.
    public private(set) var approving: Set<String> = []
    public private(set) var fixing = false
    /// The last fix that went through was saved approved (the Owner's own time) rather than sent for review.
    public private(set) var lastFixApplied = false
    /// A clock-out on its way.
    public private(set) var closing = false
    public private(set) var recovery: Loadable<ClockerRecoveryPage> = .idle
    public private(set) var offline: Loadable<OfflinePunchReview> = .idle
    let app: AppModel
    private var loadedAt: Date?

    public init(app: AppModel) { self.app = app }

    /// Reads the week shown (this week the first time).
    public func load() async {
        week = .loading(previous: week.value)
        do {
            let read = try await app.client.ownerTimecards(week: weekStart)
            weekStart = read.week.startDate
            loadedAt = Date()
            week = .loaded(read)
        } catch let error as APIError { app.handle(error); week = .failed(error, previous: week.value) }
        catch is CancellationError { week = .cancelled(previous: week.value) }
        catch { week = .failed(.unavailable, previous: week.value) }
    }

    /// Moves to another week (a Monday) and reads it.
    public func show(week monday: String) async {
        guard monday != weekStart else { return await load() }
        weekStart = monday
        week = .idle
        await load()
    }

    /// The web lets a view decide for `validForMs`; after that the screen reloads before an approval.
    public func isStale(now: Date = Date()) -> Bool {
        guard let loadedAt, let read = week.value else { return true }
        return now.timeIntervalSince(loadedAt) * 1000 >= Double(read.validForMs)
    }

    /// Approves one person's week. One operation ID for the tap, resent on an unknown outcome or a dropped connection.
    public func approve(_ person: OwnerTimecardWeek.Person) async -> Result<CommandOutcome, APIError> {
        guard let start = week.value?.week.startDate, person.canApprove, !approving.contains(person.employeeId) else { return .failure(.invalid) }
        approving.insert(person.employeeId)
        defer { approving.remove(person.employeeId) }
        let result = await send { try await self.app.client.approveTimecard(person, weekStart: start, operationId: $0) }
        await load()
        return result
    }

    /// What "Approve all clean" did: who was approved, where it stopped and why, and who wasn't sent.
    public struct BatchResult: Equatable, Sendable {
        public var approved: [String] = []
        public var stoppedAt: (employeeId: String, outcome: Result<CommandOutcome, APIError>)?
        public var notSent: [String] = []
        public static func == (a: Self, b: Self) -> Bool {
            a.approved == b.approved && a.notSent == b.notSent && a.stoppedAt?.employeeId == b.stoppedAt?.employeeId && a.stoppedAt?.outcome == b.stoppedAt?.outcome
        }
    }

    /// Approves the clean cards the Owner confirmed, as they saw them, in turn, each with its own operation ID, and stops
    /// at the first one that doesn't go through, as the web's batch does. When the view is stale it reloads first; a
    /// confirmed card that changed since (revision, source or state) stops the batch as changed, and a card that became
    /// clean after the confirmation is never sent. Then the week reloads.
    public func approveAll(_ confirmed: [OwnerTimecardWeek.Person], now: Date = Date()) async -> BatchResult {
        var batch = BatchResult()
        guard approving.isEmpty, !confirmed.isEmpty else { return batch }
        approving = Set(confirmed.map(\.employeeId))
        defer { approving = [] }
        if isStale(now: now) { await load() }
        guard let read = week.value else {
            batch.stoppedAt = (confirmed[0].employeeId, .failure(week.error ?? .unavailable))
            batch.notSent = confirmed.dropFirst().map(\.employeeId)
            return batch
        }
        for (index, seen) in confirmed.enumerated() {
            let outcome: Result<CommandOutcome, APIError>
            if let fresh = read.people.first(where: { $0.employeeId == seen.employeeId }),
               fresh.revision == seen.revision, fresh.sourceHash == seen.sourceHash, fresh.canApprove {
                outcome = await send { try await self.app.client.approveTimecard(fresh, weekStart: read.week.startDate, operationId: $0) }
            } else {
                outcome = .success(.changed(reason: "seen"))
            }
            approving.remove(seen.employeeId)
            if case .success(.done) = outcome { batch.approved.append(seen.employeeId); continue }
            batch.stoppedAt = (seen.employeeId, outcome)
            batch.notSent = confirmed.dropFirst(index + 1).map(\.employeeId)
            break
        }
        await load()
        return batch
    }

    /// Files "Fix time". The draft carries its operation ID, so a resend files it once. `lastFixApplied` says whether
    /// the server saved it approved or sent it for review.
    public func fix(_ fix: OwnerTimeFixDraft) async -> Result<CommandOutcome, APIError> {
        guard !fixing, fix.draft.problem == nil else { return .failure(.invalid) }
        fixing = true
        defer { fixing = false }
        var waits = true
        let result = await send { _ in
            let reply = try await self.app.client.fixTime(fix)
            waits = reply.waitsForReview
            return reply.outcome
        }
        if case .success(.done) = result { lastFixApplied = !waits } else { lastFixApplied = false }
        await load()
        return result
    }

    /// Reads an open punch to close, with the authority the close needs.
    public func closeContext(entryId: String) async -> Result<PunchCloseContext, APIError> {
        do { return .success(try await app.client.punchCloseContext(entryId: entryId)) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// Adds the clock-out. The draft keeps its operation ID across retries; `authority` comes from the latest read.
    public func close(_ draft: PunchCloseDraft, authority: String) async -> Result<CommandOutcome, APIError> {
        guard !closing else { return .failure(.invalid) }
        closing = true
        defer { closing = false }
        let result = await send { _ in try await self.app.client.closePunch(draft, authority: authority) }
        await load()
        return result
    }

    /// Clocker check requests, newest first.
    public func loadRecovery() async {
        recovery = .loading(previous: recovery.value)
        do { recovery = .loaded(try await app.client.clockerRecovery()) }
        catch let error as APIError { app.handle(error); recovery = .failed(error, previous: recovery.value) }
        catch is CancellationError { recovery = .cancelled(previous: recovery.value) }
        catch { recovery = .failed(.unavailable, previous: recovery.value) }
    }

    /// Offline punches held for checking. A server without the list (not found) reads as none to check.
    public func loadOffline() async {
        offline = .loading(previous: offline.value)
        do { offline = .loaded(try await app.client.offlinePunchReview()) }
        catch APIError.notFound { offline = .loaded(.empty) }
        catch let error as APIError { app.handle(error); offline = .failed(error, previous: offline.value) }
        catch is CancellationError { offline = .cancelled(previous: offline.value) }
        catch { offline = .failed(.unavailable, previous: offline.value) }
    }

    /// Adds the next page of older requests.
    public func loadOlderRecovery() async {
        guard let page = recovery.value, let cursor = page.nextCursor else { return }
        do {
            let older = try await app.client.clockerRecovery(after: cursor)
            recovery = .loaded(ClockerRecoveryPage(requests: page.requests + older.requests, nextCursor: older.nextCursor))
        } catch let error as APIError { app.handle(error); recovery = .failed(error, previous: page) }
        catch is CancellationError { recovery = .cancelled(previous: page) }
        catch { recovery = .failed(.unavailable, previous: page) }
    }

    /// What the Clocker recorded for one request's command.
    public func review(commandId: String) async -> Result<ClockerRecoveryReview, APIError> {
        do { return .success(try await app.client.clockerRecoveryReview(commandId: commandId)) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// Up to three tries with one operation ID: again on an unknown outcome or a dropped connection, never on an answer.
    private func send(_ attempt: (UUID) async throws -> CommandOutcome) async -> Result<CommandOutcome, APIError> {
        let operationId = UUID()
        var result: Result<CommandOutcome, APIError> = .failure(.unavailable)
        for tries in 0..<3 {
            do {
                let outcome = try await attempt(operationId)
                result = .success(outcome)
                if outcome != .unknown { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
            if tries < 2 { try? await Task.sleep(for: .milliseconds(400 * (tries + 1))) }
        }
        return result
    }
}
