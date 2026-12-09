import Foundation
import Observation

@MainActor @Observable
public final class ShiftChangeStore {
    public private(set) var list: Loadable<ShiftChanges> = .idle
    public private(set) var working: Set<String> = []
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        list = .loading(previous: list.value)
        do { list = .loaded(try await app.client.shiftChanges()) }
        catch let error as APIError { app.handle(error); list = .failed(error, previous: list.value) }
        catch is CancellationError { list = .cancelled(previous: list.value) }
        catch { list = .failed(.unavailable, previous: list.value) }
    }

    public func start(shiftId: String, mode: String) async -> Result<ShiftChangeStart, APIError> {
        do { return .success(try await app.client.startShiftChange(shiftId: shiftId, mode: mode)) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    public func detail(_ id: String) async -> Result<ShiftChangeDetail, APIError> {
        do { return .success(try await app.client.shiftChange(id)) }
        catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// One tap is one command; its operation ID covers every retry. The list reloads afterwards from the server.
    /// `waitsFor`: a can't-work for this shift waits on the phone when there's no signal and goes out on its own later.
    public func send(_ command: ShiftChangeCommand, key: String, waitsFor shift: ReviewedShift? = nil) async -> Result<CommandOutcome, APIError> {
        guard !working.contains(key) else { return .failure(.invalid) }
        working.insert(key)
        defer { working.remove(key) }
        let result = await Retry.command(app: app) { try await self.app.client.sendShiftChange(command) }
        if case .failure(.offline) = result, let shift { app.keepPending { try .callout(command, shift: shift, at: .now) } }
        await load()
        return result
    }

    /// True when this command is waiting on the phone to go out.
    public func isWaiting(_ command: ShiftChangeCommand) -> Bool { app.isPending(command.operationId) }
}
