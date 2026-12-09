import Foundation
import Observation

@MainActor @Observable
public final class TimeOffStore {
    public private(set) var list: Loadable<TimeOffList> = .idle
    /// Time from asking to having the list, for the Waiting/Decided performance finding.
    public private(set) var lastLoadDuration: Duration?
    public private(set) var working: Set<String> = []
    let app: AppModel
    /// The Owner's own time off: saved approved, never withdrawn here.
    public let own: Bool

    public init(app: AppModel, own: Bool = false) { self.app = app; self.own = own }

    /// Only the newest read writes the list: a send reloads it while the screen may be reloading too, and the read that
    /// started before the send landed can answer last.
    private var reads = 0

    public func load() async {
        reads += 1
        let read = reads
        list = .loading(previous: list.value)
        let clock = ContinuousClock(), started = clock.now
        let next: Loadable<TimeOffList>
        do {
            next = .loaded(try await own ? app.client.ownTimeOff() : app.client.timeOff())
            lastLoadDuration = clock.now - started
        } catch let error as APIError {
            app.handle(error)
            next = .failed(error, previous: list.value)
        } catch is CancellationError {
            next = .cancelled(previous: list.value)
        } catch {
            next = .failed(.unavailable, previous: list.value)
        }
        if read == reads { list = next }
    }

    /// Sends the draft, retrying an unknown outcome with the same request ID, then reloads so the list shows the
    /// server's record rather than an assumed one.
    /// With no signal, an Employee's request waits on the phone (see `isWaiting`) and goes out on its own later.
    public func submit(_ draft: TimeOffDraft) async -> Result<CommandOutcome, APIError> {
        let result = await run(key: draft.requestId) { [own] in own ? try await self.app.client.requestOwnTimeOff(draft) : try await self.app.client.requestTimeOff(draft) }
        if case .failure(.offline) = result, !own { app.keepPending { try .timeOff(draft, at: .now) } }
        return result
    }

    /// True when this request is waiting on the phone to go out.
    public func isWaiting(_ requestId: String) -> Bool { app.isPending(requestId) }

    public func withdraw(_ request: TimeOffRequest) async -> Result<CommandOutcome, APIError> {
        await run(key: request.id) { try await self.app.client.withdrawTimeOff(request.id) }
    }

    func run(key: String, _ send: @escaping () async throws -> CommandOutcome) async -> Result<CommandOutcome, APIError> {
        guard !working.contains(key) else { return .failure(.invalid) }
        working.insert(key)
        defer { working.remove(key) }
        let result = await Retry.command(app: app, send)
        await load()
        return result
    }
}

/// One tap, up to three sends of the identical command: an unknown outcome or a dropped connection is retried, and the
/// server's operation ledger guarantees the command runs once.
enum Retry {
    @MainActor static func command(app: AppModel, _ send: () async throws -> CommandOutcome) async -> Result<CommandOutcome, APIError> {
        var result: Result<CommandOutcome, APIError> = .failure(.unavailable)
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
        return result
    }
}
