import Foundation
import Observation

/// Time: the shift running now, one Monday-to-Sunday timecard per page, and own time fixes. Neighbouring weeks are loaded
/// ahead, so turning a page shows hours at once.
@MainActor @Observable
public final class HoursStore {
    public private(set) var now: Loadable<HoursNow> = .idle
    public private(set) var weeks: [String: Loadable<HoursWeek>] = [:]
    public private(set) var corrections: Loadable<Corrections> = .idle
    public private(set) var sending = false
    public var selectedWeek: String?
    let app: AppModel

    /// How far back the pager goes: this week and the eight before it, like the web's Past timecards.
    public static let weeksBack = 8

    public init(app: AppModel) { self.app = app }

    public var currentWeekStart: String? { now.value.flatMap { CalendarMath.weekStart(of: $0.date) } }

    /// Oldest first, this week last.
    public var pages: [String] {
        guard let current = currentWeekStart else { return [] }
        return (-Self.weeksBack...0).compactMap { CalendarMath.addWeeks($0, to: current) }
    }

    public func week(_ start: String) -> Loadable<HoursWeek> { weeks[start] ?? .idle }

    /// The app starts Time ahead of its first visit; a visit that comes while that's still running waits for it.
    private var starting: Task<Void, Never>?

    public func start() async {
        if let starting { return await starting.value }
        let task = Task {
            async let a: Void = loadNow()
            async let b: Void = loadCorrections()
            _ = await (a, b)
            if selectedWeek == nil { selectedWeek = currentWeekStart }
            if let selectedWeek { await show(selectedWeek) }
        }
        starting = task
        await task.value
        starting = nil
    }

    public func refresh() async {
        async let a: Void = loadNow()
        async let b: Void = loadCorrections()
        _ = await (a, b)
        if let selectedWeek { await load(selectedWeek) }
    }

    /// Loads a week a page needs without selecting it. The pager lays out neighbouring pages before they are on screen,
    /// so a page that selected itself here would turn the pager to it, and its neighbour would do the same.
    public func ensure(_ start: String) async {
        guard weeks[start] == nil else { return }
        await load(start)
    }

    public func show(_ start: String) async {
        selectedWeek = start
        await load(start)
        for offset in [-1, 1] {
            guard let n = CalendarMath.addWeeks(offset, to: start), pages.contains(n), weeks[n]?.value == nil, weeks[n]?.isLoading != true else { continue }
            Task { await load(n) }
        }
    }

    /// Sends the fix, retrying an unknown outcome with the same operation ID, then reloads what it touches.
    public func send(_ draft: CorrectionDraft) async -> Result<CommandOutcome, APIError> {
        guard let basis = corrections.value?.basis, !sending else { return .success(.changed(reason: "stale")) }
        sending = true
        defer { sending = false }
        let result = await Retry.command(app: app) { try await self.app.client.requestCorrection(draft, basis: basis) }
        if case .failure(.offline) = result {
            let zone = now.value?.timeZone ?? TimeZone.current.identifier
            app.keepPending { try .timeFix(draft, basis: basis, timeZone: zone, at: .now) }
        }
        await refresh()
        return result
    }

    /// True when this fix is waiting on the phone to go out.
    public func isWaiting(_ draft: CorrectionDraft) -> Bool { app.isPending(draft.operationId) }

    func loadNow() async {
        now = .loading(previous: now.value)
        do { now = .loaded(try await app.client.hoursNow()) }
        catch is CancellationError { now = .cancelled(previous: now.value) }
        catch { now = .failed(fail(error), previous: now.value) }
    }

    func loadCorrections() async {
        corrections = .loading(previous: corrections.value)
        do { corrections = .loaded(try await app.client.corrections()) }
        catch is CancellationError { corrections = .cancelled(previous: corrections.value) }
        catch { corrections = .failed(fail(error), previous: corrections.value) }
    }

    func load(_ start: String) async {
        weeks[start] = .loading(previous: weeks[start]?.value)
        do { weeks[start] = .loaded(try await app.client.hoursWeek(start)) }
        catch is CancellationError { weeks[start] = .cancelled(previous: weeks[start]?.value) }
        catch { weeks[start] = .failed(fail(error), previous: weeks[start]?.value) }
    }

    private func fail(_ error: Error) -> APIError {
        guard let error = error as? APIError else { return .unavailable }
        app.handle(error)
        return error
    }
}

/// Availability for the usual week or one specific week. The server keeps the deadline, the lock and the basis check.
@MainActor @Observable
public final class AvailabilityStore {
    public private(set) var reads: [String: Loadable<Availability>] = [:]
    public private(set) var saving = false
    /// The week a notice asked to open (an availability reminder names it). Availability takes it once, on opening.
    public var requestedWeek: String?
    /// Unsaved edits per selection ("normal" or a week), kept while the person switches weeks or leaves the screen, so
    /// Back never throws them away (Codex RC audit, Dec 10, 2026), and on this phone across a restart for the same person
    /// at the same workplace (Codex review, Dec 11, 2026). Each names the read it was made on.
    public var drafts: [String: AvailabilityDraft] = [:] { didSet { keep() } }
    /// Usual week was showing when the person left, so Availability reopens there.
    public var showingUsual = false { didSet { keep() } }
    let app: AppModel
    private var restoring = false

    public init(app: AppModel, now: Date = .now) {
        self.app = app
        restore(now: now)
    }

    /// Brings back what this person left unsaved here. Anyone else's edits on this phone are deleted, never shown.
    private func restore(now: Date) {
        guard let person = app.me?.employee.id else { return }
        restoring = true
        defer { restoring = false }
        if let saved = app.availabilityDrafts.read(for: person, workplace: app.offlineWorkplace, now: now) {
            drafts = saved.drafts
            showingUsual = saved.showingUsual
        } else if app.availabilityDrafts.read() != nil {
            app.availabilityDrafts.clear()
        }
    }

    private func keep() {
        guard !restoring, let person = app.me?.employee.id else { return }
        try? app.availabilityDrafts.save(SavedAvailabilityDrafts(employeeId: person, workplace: app.offlineWorkplace, savedAt: .now,
                                                                  drafts: drafts, showingUsual: showingUsual))
    }

    public func read(_ selection: String) -> Loadable<Availability> { reads[selection] ?? .idle }

    public func load(_ selection: String) async {
        reads[selection] = .loading(previous: reads[selection]?.value)
        do { reads[selection] = .loaded(try await app.client.availability(selection)) }
        catch is CancellationError { reads[selection] = .cancelled(previous: reads[selection]?.value) }
        catch {
            let e = (error as? APIError) ?? .unavailable
            app.handle(e)
            reads[selection] = .failed(e, previous: reads[selection]?.value)
        }
    }

    public func save(_ selection: String, windows: [AvailabilityWindow], confirmEmpty: Bool) async -> Result<CommandOutcome, APIError> {
        guard let basis = read(selection).value?.basis, !saving else { return .success(.changed(reason: "stale")) }
        saving = true
        defer { saving = false }
        let result = await Retry.command(app: app) {
            try await self.app.client.saveAvailability(selection, basis: basis, windows: windows, confirmEmpty: confirmEmpty)
        }
        await load(selection)
        return result
    }
}

/// Availability edits not saved yet, and the read (basis) they were made on.
public struct AvailabilityDraft: Codable, Equatable, Sendable {
    public let windows: [AvailabilityWindow]
    public let basis: String?
    public init(windows: [AvailabilityWindow], basis: String?) { self.windows = windows; self.basis = basis }
}
