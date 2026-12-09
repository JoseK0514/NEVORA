import Foundation
import Observation

/// The notifications inbox for the signed-in Owner or Employee. The unread count drives the bell on Home.
@MainActor @Observable
public final class InboxStore {
    public private(set) var inbox: Loadable<Inbox> = .idle
    /// The item being opened, so its row shows it is working and a second tap does nothing.
    public private(set) var opening: String?
    let app: AppModel
    let owner: Bool

    public init(app: AppModel, owner: Bool) { self.app = app; self.owner = owner }

    public var unread: Int { inbox.value?.unread ?? 0 }

    public func load() async {
        inbox = .loading(previous: inbox.value)
        do { inbox = .loaded(try await app.client.inbox(owner: owner)) }
        catch let error as APIError { app.handle(error); inbox = .failed(error, previous: inbox.value) }
        catch is CancellationError { inbox = .cancelled(previous: inbox.value) }
        catch { inbox = .failed(.unavailable, previous: inbox.value) }
    }

    /// Opens one item. A gone item leaves the list; an Owner's opened item reads as read at once, then the list reloads
    /// so the screen shows the server's record.
    public func open(_ item: InboxItem) async -> Result<InboxOpenOutcome, APIError> {
        guard opening == nil else { return .failure(.invalid) }
        opening = item.id
        defer { opening = nil }
        do {
            let outcome = try await app.client.openNotification(item.id, owner: owner)
            if let current = inbox.value {
                switch outcome {
                case .gone: inbox = .loaded(current.removing(item.id))
                case .opened where owner: inbox = .loaded(current.markingRead(item.id))
                case .opened: break
                }
            }
            Task { await load() }
            return .success(outcome)
        } catch let error as APIError {
            app.handle(error)
            return .failure(error)
        } catch {
            return .failure(.unavailable)
        }
    }
}
