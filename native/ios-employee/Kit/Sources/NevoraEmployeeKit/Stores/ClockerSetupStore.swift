import Foundation
import Observation

/// Adding a Clocker tablet from the Owner's phone. The operation ID stays while the name and location stay the same,
/// so a second tap after a lost answer gets the same tablet and code back instead of registering another tablet.
/// The code itself is returned to the sheet and never kept here.
@MainActor @Observable
public final class ClockerSetupStore {
    public private(set) var adding = false
    private var operation: (name: String, locationId: String, id: UUID)?
    let app: AppModel
    let pause: @Sendable (Duration) async -> Void

    public init(app: AppModel, pause: @escaping @Sendable (Duration) async -> Void = { try? await Task.sleep(for: $0) }) {
        self.app = app
        self.pause = pause
    }

    /// The server's own rule, checked first so a typing slip never leaves the phone: 1 to 80 characters once trimmed.
    public static func validName(_ name: String) -> Bool {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        return !trimmed.isEmpty && trimmed.count <= 80
    }

    public func register(name: String, locationId: String) async -> Result<ClockerSetupOutcome, APIError> {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !adding, Self.validName(name), !locationId.isEmpty else { return .failure(.invalid) }
        adding = true
        defer { adding = false }
        if operation?.name != name || operation?.locationId != locationId { operation = (name, locationId, UUID()) }
        let id = operation!.id
        var result: Result<ClockerSetupOutcome, APIError> = .failure(.unavailable)
        // An unknown answer or a dropped connection is sent again with the same ID: the server replays it.
        for retry in 0..<3 {
            if retry > 0 { await pause(.milliseconds(400 * retry)) }
            do {
                let value = try await app.client.registerClockerTablet(operationId: id, name: name, locationId: locationId)
                result = .success(value)
                if value != .unknown { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
        }
        // A used or expired code can't be repeated: the next tap registers a new tablet.
        if case .success(.changed) = result { operation = nil }
        return result
    }
}
