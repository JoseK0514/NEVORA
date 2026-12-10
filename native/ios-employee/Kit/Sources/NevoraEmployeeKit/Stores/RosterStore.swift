import Foundation
import Observation

/// Adding several people at once: the list, the server's check of it, then one all-or-nothing add. Changing the list
/// drops the check, so what is added is always what was checked.
@MainActor @Observable
public final class RosterStore {
    public private(set) var entries: [RosterEntry] = []
    public var locationId: String? { didSet { if locationId != oldValue { changed() } } }
    public private(set) var preview: RosterPreview?
    public private(set) var checking = false
    public private(set) var adding = false
    /// The add's operation ID, kept while the checked list is unchanged so a retry after a lost reply lands once.
    private var operationId = UUID()
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    /// Adds people to the list, numbering their Employee IDs after `suggestedId`, up to the limit. Returns how many
    /// didn't fit.
    @discardableResult
    public func append(_ people: [RosterEntry], suggestedId: String?) -> Int {
        let room = max(0, RosterEntry.limit - entries.count)
        // Number after the highest ID already in the list, or after the Team list's suggestion.
        let width = suggestedId.map { $0.count > 1 && $0.hasPrefix("0") ? $0.count : 0 } ?? 0
        let after = entries.compactMap { Int($0.employeeId) }.max().map { RosterEntry.pad(max($0 + 1, Int(suggestedId ?? "") ?? 0), width) }
        let fresh = RosterEntry.numbered(Array(people.prefix(room)), from: after ?? suggestedId)
        entries += fresh
        changed()
        return people.count - fresh.count
    }

    public func update(_ entry: RosterEntry) {
        guard let i = entries.firstIndex(where: { $0.key == entry.key }), entries[i] != entry else { return }
        entries[i] = entry
        changed()
    }

    public func remove(_ key: UUID) {
        entries.removeAll { $0.key == key }
        changed()
    }

    private func changed() { preview = nil; operationId = UUID() }

    /// The server's check for one entry, by its place in the list.
    public func problems(for entry: RosterEntry) -> [RosterPreview.Person.Issue] {
        guard let preview, let i = entries.firstIndex(where: { $0.key == entry.key }) else { return [] }
        return preview.people.first { $0.index == i }?.problems ?? []
    }

    /// Checks the list as it stands. On success the entries take the server's values (upper-cased IDs, the phone as it
    /// will be saved), so the add sends exactly what was checked.
    public func check() async -> Result<RosterCheck, APIError> {
        guard !checking, !adding, let locationId, !entries.isEmpty else { return .failure(.invalid) }
        checking = true
        defer { checking = false }
        let sent = entries
        do {
            let result = try await app.client.checkRoster(sent, locationId: locationId)
            guard entries == sent else { return .failure(.invalid) }
            if case .checked(let read) = result {
                for person in read.people where person.index < entries.count {
                    entries[person.index].employeeId = person.id
                    entries[person.index].phone = person.phone
                    entries[person.index].email = person.email
                }
                preview = read
            }
            return .success(result)
        } catch let error as APIError {
            app.handle(error)
            return .failure(error)
        } catch { return .failure(.unavailable) }
    }

    /// Adds everyone checked, all or none, retrying a lost reply with the same operation ID.
    public func add() async -> Result<RosterAddOutcome, APIError> {
        guard !adding, !checking, let locationId, let preview, preview.ready else { return .failure(.invalid) }
        adding = true
        defer { adding = false }
        let people = entries, op = operationId
        var result: Result<RosterAddOutcome, APIError> = .failure(.unavailable)
        for tries in 0..<3 {
            do {
                let outcome = try await app.client.addRoster(people, locationId: locationId, expectedVersion: preview.expectedVersion, operationId: op)
                result = .success(outcome)
                if outcome != .unknown { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
            if tries < 2 { try? await Task.sleep(for: .milliseconds(400 * (tries + 1))) }
        }
        switch result {
        case .success(.added): entries = []; self.preview = nil; operationId = UUID()
        case .success(.changed), .success(.refused): self.preview = nil; operationId = UUID()
        default: break
        }
        return result
    }
}
