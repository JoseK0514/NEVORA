import Foundation
import Observation

/// One person's no-show history: the latest page, then older pages added under it on request.
@MainActor @Observable
public final class NoShowStore {
    public let employeeId: String
    public private(set) var history: Loadable<NoShowHistory> = .idle
    public private(set) var loadingOlder = false
    /// What went wrong loading older records; the list already shown stays.
    public private(set) var olderError: APIError?
    let app: AppModel

    public init(app: AppModel, employeeId: String) { self.app = app; self.employeeId = employeeId }

    public func load() async {
        history = .loading(previous: history.value)
        do { history = .loaded(try await app.client.noShows(employeeId: employeeId)); olderError = nil }
        catch let error as APIError { app.handle(error); history = .failed(error, previous: history.value) }
        catch is CancellationError { history = .cancelled(previous: history.value) }
        catch { history = .failed(.unavailable, previous: history.value) }
    }

    /// Adds the next twenty older records under the ones shown.
    public func loadOlder() async {
        guard let shown = history.value, let cursor = shown.next, !loadingOlder else { return }
        loadingOlder = true
        defer { loadingOlder = false }
        do {
            let page = try await app.client.noShows(employeeId: employeeId, before: cursor)
            let known = Set(shown.records.map(\.id))
            history = .loaded(NoShowHistory(name: shown.name, records: shown.records + page.records.filter { !known.contains($0.id) }, next: page.next))
            olderError = nil
        } catch let error as APIError { app.handle(error); olderError = error }
        catch is CancellationError {}
        catch { olderError = .unavailable }
    }
}
