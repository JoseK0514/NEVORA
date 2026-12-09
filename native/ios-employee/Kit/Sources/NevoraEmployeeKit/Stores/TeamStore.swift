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
    private var editOperation: (id: String, edit: PersonEdit, version: String, operation: UUID)?
    /// An edit is on its way.
    public private(set) var saving = false
    /// The person being deactivated or reactivated.
    public private(set) var changingStatus: String?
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
        catch is CancellationError { team = .cancelled(previous: team.value) }
        catch { team = .failed(.unavailable, previous: team.value) }
    }

    public func person(_ id: String) -> Loadable<TeamPerson> { people[id] ?? .idle }

    public func loadPerson(_ id: String) async {
        let previous = people[id]?.value
        people[id] = .loading(previous: previous)
        do { people[id] = .loaded(try await app.client.teamPerson(id)) }
        catch let error as APIError { app.handle(error); people[id] = .failed(error, previous: previous) }
        catch is CancellationError { people[id] = .cancelled(previous: previous) }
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
    public func discardDraft() { addOperation = nil; editOperation = nil }

    /// Saves an edit. The operation stays the same while the edit does, so a second tap after a lost reply (or after
    /// only the positions failed) finishes the first request instead of making a new one.
    public func edit(_ id: String, _ edit: PersonEdit) async -> Result<EditPersonOutcome, APIError> {
        guard !saving, let version = people[id]?.value?.person.version else { return .failure(.invalid) }
        saving = true
        defer { saving = false }
        if editOperation?.id != id || editOperation?.edit != edit || editOperation?.version != version { editOperation = (id, edit, version, UUID()) }
        let operationId = editOperation!.operation
        let result = await retrying(until: { $0 != .unknown && $0 != .positionsNotSaved }) { [client = app.client] in
            try await client.editPerson(id, edit, expectedVersion: version, operationId: operationId)
        }
        if case .success(.saved) = result { editOperation = nil }
        if case .success(let outcome) = result, outcome == .saved || outcome == .changed { await loadPerson(id); await load() }
        return result
    }

    /// Deactivates or reactivates someone, checked against the version the screen showed.
    public func setActive(_ id: String, _ active: Bool, locationId: String? = nil) async -> Result<StatusOutcome, APIError> {
        guard changingStatus == nil, let version = people[id]?.value?.person.version else { return .failure(.invalid) }
        changingStatus = id
        defer { changingStatus = nil }
        let operationId = UUID()
        let result = await retrying(until: { $0 != .unknown }) { [client = app.client] in
            try await client.setActive(id, active, expectedVersion: version, locationId: locationId, operationId: operationId)
        }
        await loadPerson(id)
        if case .success(.done) = result { await load() }
        return result
    }

    public func sendInvitation(to id: String) async -> Result<InvitationOutcome, APIError> {
        await invitationWrite(id) { client, status, operationId in try await client.sendInvitation(to: id, status: status, operationId: operationId) }
    }

    public func cancelInvitation(of id: String) async -> Result<InvitationOutcome, APIError> {
        await invitationWrite(id) { client, status, operationId in try await client.cancelInvitation(of: id, status: status, operationId: operationId) }
    }

    /// A new invitation whose link comes back to show as a QR code (docs/native/phase-4-plan.md, decision 11). The
    /// link is returned to the caller only; the store keeps nothing of it. A lost reply is sent again with the same
    /// operation, and the server's replay has no link, so the screen offers a new code instead.
    public func makeInvitationCode(for id: String) async -> Result<InvitationCodeOutcome, APIError> {
        guard inviting == nil, let status = people[id]?.value?.invitation else { return .failure(.invalid) }
        inviting = id
        defer { inviting = nil }
        let operationId = UUID()
        let result = await retrying(until: { $0 != .unknown }) { [client = app.client] in
            try await client.invitationCode(for: id, status: status, operationId: operationId)
        }
        await loadPerson(id)
        return result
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
