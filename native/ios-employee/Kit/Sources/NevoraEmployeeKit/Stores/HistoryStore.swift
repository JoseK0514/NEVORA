import Foundation
import Observation

/// The Owner's decided history, searched by person and type on the phone. Read only.
@MainActor @Observable
public final class HistoryStore {
    public private(set) var history: Loadable<OwnerHistory> = .idle
    /// Search text: a person's name, either side of a swap or cover.
    public var query = ""
    /// The type shown; nil is All.
    public var kind: OwnerHistory.Kind?
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        history = .loading(previous: history.value)
        do { history = .loaded(try await app.client.ownerHistory()) }
        catch let error as APIError { app.handle(error); history = .failed(error, previous: history.value) }
        catch is CancellationError { history = .cancelled(previous: history.value) }
        catch { history = .failed(.unavailable, previous: history.value) }
    }

    /// What the list shows for the current search and type.
    public var results: [OwnerHistory.Item] { history.value?.search(query, kind: kind) ?? [] }
}
