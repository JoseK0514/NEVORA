import Foundation
import Observation

/// Open shifts for the Owner (post, withdraw, see who took each) or an Employee (claim). One ID per posting or claim, made
/// before the first send, so a retry after a lost answer is the same request. The server keeps every rule.
@MainActor @Observable
public final class OpenShiftsStore {
    public private(set) var board: Loadable<OpenShiftBoard> = .idle
    /// Open shifts are turned off for this workspace (the server answers 403 to the list).
    public private(set) var off = false
    /// The posting a withdraw or claim is being sent for, or "new" while a post is.
    public private(set) var writing: String?
    public let owner: Bool
    let app: AppModel

    public init(app: AppModel, owner: Bool) { self.app = app; self.owner = owner }

    public func load() async {
        board = .loading(previous: board.value)
        do {
            let value = try await owner ? app.client.ownerOpenShifts() : app.client.employeeOpenShifts()
            off = false
            board = .loaded(value)
        } catch APIError.denied {
            off = true
            board = .loaded(OpenShiftBoard(shifts: []))
        } catch APIError.notFound {
            // A server without open shifts yet has nothing to show.
            off = false
            board = .loaded(OpenShiftBoard(shifts: []))
        } catch let error as APIError {
            app.handle(error)
            board = .failed(error, previous: board.value)
        } catch is CancellationError { board = .cancelled(previous: board.value) }
        catch { board = .failed(.unavailable, previous: board.value) }
    }

    public func post(_ draft: OpenShiftDraft) async -> Result<OpenShiftOutcome, APIError> {
        await write("new") { try await self.app.client.postOpenShift(draft) }
    }

    public func withdraw(_ shift: OpenShift) async -> Result<OpenShiftOutcome, APIError> {
        await write(shift.id) { try await self.app.client.withdrawOpenShift(id: shift.id) }
    }

    public func claim(_ shift: OpenShift) async -> Result<OpenShiftOutcome, APIError> {
        await write(shift.id) { try await self.app.client.claimOpenShift(id: shift.id) }
    }

    /// Sends once, then again (same body, same ID) while the answer is unknown or the connection dropped, up to three
    /// times. The list reloads after any answer, so the screen shows what the server now holds.
    private func write(_ key: String, _ send: @escaping () async throws -> OpenShiftOutcome) async -> Result<OpenShiftOutcome, APIError> {
        guard writing == nil else { return .failure(.invalid) }
        writing = key
        defer { writing = nil }
        var result: Result<OpenShiftOutcome, APIError> = .failure(.unavailable)
        for attempt in 0..<3 {
            do {
                let outcome = try await send()
                result = .success(outcome)
                if outcome != .unknown { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
            if attempt < 2 { try? await Task.sleep(for: .milliseconds(400 * (attempt + 1))) }
        }
        if case .failure(.offline) = result { return result }
        await load()
        return result
    }
}
