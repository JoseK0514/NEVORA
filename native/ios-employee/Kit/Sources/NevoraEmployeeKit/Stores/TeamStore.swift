import Foundation
import Observation

/// The Owner's Team: the roster, adding a person and their invitation. The server keeps every rule (who may add,
/// unique IDs and emails, versions, email delivery); after each write the store reloads, so the screen shows the
/// server's record rather than an assumed one.
@MainActor @Observable
public final class TeamStore {
    public private(set) var team: Loadable<Team> = .idle
    public private(set) var people: [String: Loadable<TeamPerson>] = [:]
    public private(set) var adding = false
    /// The person whose invitation is being sent or canceled.
    public private(set) var inviting: String?
    /// The add form's operation: kept while the details stay the same, so a second tap after a lost reply replays
    /// the first request instead of adding the person twice.
    private var addOperation: (person: NewPerson, id: UUID)?
    let app: AppModel
    let pause: @Sendable (Duration) async -> Void

    public init(app: AppModel, pause: @escaping @Sendable (Duration) async -> Void = { try? await Task.sleep(for: $0) }) {
        self.app = app
        self.pause = pause
    }

    public func load() async {
        team = .loading(previous: team.value)
        do { team = .loaded(try await app.client.team()) }
        catch let error as APIError { app.handle(error); team = .failed(error, previous: team.value) }
        catch { team = .failed(.unavailable, previous: team.value) }
    }

    public func person(_ id: String) -> Loadable<TeamPerson> { people[id] ?? .idle }

    public func loadPerson(_ id: String) async {
        let previous = people[id]?.value
        people[id] = .loading(previous: previous)
        do { people[id] = .loaded(try await app.client.teamPerson(id)) }
        catch let error as APIError { app.handle(error); people[id] = .failed(error, previous: previous) }
        catch { people[id] = .failed(.unavailable, previous: previous) }
    }

    /// Adds the person. Returns the server's answer, or the error that stopped it.
    public func add(_ person: NewPerson) async -> Result<AddPersonOutcome, APIError> {
        guard !adding else { return .failure(.invalid) }
        adding = true
        defer { adding = false }
        if addOperation?.person != person { addOperation = (person, UUID()) }
        let operationId = addOperation!.id
        let result = await retrying(until: { $0 != .unknown }) { [client = app.client] in try await client.addPerson(person, operationId: operationId) }
        if case .success(.added) = result {
            addOperation = nil
            await load()
        }
        return result
    }

    /// The Owner closed the form; the next one starts a new operation.
    public func discardDraft() { addOperation = nil }

    public func sendInvitation(to id: String) async -> Result<InvitationOutcome, APIError> {
        await invitationWrite(id) { client, status, operationId in try await client.sendInvitation(to: id, status: status, operationId: operationId) }
    }

    public func cancelInvitation(of id: String) async -> Result<InvitationOutcome, APIError> {
        await invitationWrite(id) { client, status, operationId in try await client.cancelInvitation(of: id, status: status, operationId: operationId) }
    }

    private func invitationWrite(_ id: String, _ send: @escaping @Sendable (APIClient, InvitationStatus, UUID) async throws -> InvitationOutcome) async -> Result<InvitationOutcome, APIError> {
        guard inviting == nil, let status = people[id]?.value?.invitation else { return .failure(.invalid) }
        inviting = id
        defer { inviting = nil }
        let operationId = UUID()
        let result = await retrying(until: { $0 != .unknown }) { [client = app.client] in try await send(client, status, operationId) }
        await loadPerson(id)
        return result
    }

    /// One tap: an unknown outcome or a dropped connection is sent again with the same operation ID (the server
    /// replays it); anything else is returned as it came.
    private func retrying<T: Sendable>(until settled: (T) -> Bool, _ attempt: @escaping @Sendable () async throws -> T) async -> Result<T, APIError> {
        var result: Result<T, APIError> = .failure(.unavailable)
        for retry in 0..<3 {
            if retry > 0 { await pause(.milliseconds(400 * retry)) }
            do {
                let value = try await attempt()
                result = .success(value)
                if settled(value) { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
        }
        return result
    }
}
