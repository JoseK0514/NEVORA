import Foundation
import Observation

/// Add shifts to your calendar: the link's status, and the one-time link while this screen is open. The link lives only
/// in memory here (never stored, logged or sent anywhere else) and is dropped when the screen closes.
@MainActor @Observable
public final class CalendarLinkStore {
    public private(set) var state: Loadable<CalendarLinkStatus> = .idle
    /// The link just created, shown once.
    public private(set) var shown: URL?
    /// A request whose outcome the server couldn't confirm: Retry sends exactly it again.
    public private(set) var unconfirmed: (command: CalendarLinkCommand, operationId: UUID, expectedGeneration: String?)?
    public private(set) var working = false
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        state = .loading(previous: state.value)
        do { state = .loaded(try await app.client.calendarLink()) }
        catch let error as APIError { app.handle(error); state = .failed(error, previous: state.value) }
        catch is CancellationError { state = .cancelled(previous: state.value) }
        catch { state = .failed(.unavailable, previous: state.value) }
    }

    /// Create, replace or turn off the link, against the generation on screen.
    public func change(_ command: CalendarLinkCommand) async -> Result<CalendarLinkOutcome, APIError> {
        await send(command, operationId: UUID(), expectedGeneration: state.value?.generation)
    }

    /// Sends the unconfirmed request again with its own operationId, so it can never make a second link.
    public func retry() async -> Result<CalendarLinkOutcome, APIError>? {
        guard let pending = unconfirmed else { return nil }
        return await send(pending.command, operationId: pending.operationId, expectedGeneration: pending.expectedGeneration)
    }

    /// Forgets the one-time link (the screen closed or the app left the foreground).
    public func hide() { shown = nil }

    private func send(_ command: CalendarLinkCommand, operationId: UUID, expectedGeneration: String?) async -> Result<CalendarLinkOutcome, APIError> {
        guard !working else { return .failure(.unavailable) }
        working = true
        defer { working = false }
        do {
            let outcome = try await app.client.changeCalendarLink(command, operationId: operationId, expectedGeneration: expectedGeneration)
            unconfirmed = outcome == .unknown ? (command, operationId, expectedGeneration) : nil
            if case .created(let feed, _) = outcome { shown = feed } else if outcome != .unknown { shown = nil }
            if outcome != .unknown { await load() }
            return .success(outcome)
        } catch let error as APIError {
            // Offline means no answer: the request may or may not have arrived, so it's kept for Retry.
            if error == .offline { unconfirmed = (command, operationId, expectedGeneration) }
            app.handle(error)
            return .failure(error)
        } catch {
            return .failure(.unavailable)
        }
    }
}
