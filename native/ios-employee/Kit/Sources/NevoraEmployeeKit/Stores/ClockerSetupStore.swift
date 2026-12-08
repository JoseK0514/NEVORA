import Foundation
import Observation

/// Adding a Clocker tablet from the Owner's phone. The operation ID stays while the name and location stay the same,
/// so a second tap after a lost answer gets the same tablet and code back instead of registering another tablet.
/// The code itself is returned to the sheet and never kept here.
@MainActor @Observable
public final class ClockerSetupStore {
    public private(set) var adding = false
    public private(set) var tablets: Loadable<[ClockerTablet]> = .idle
    private enum SetupRequest: Equatable {
        case create(name: String, locationId: String)
        case replace(deviceId: String, version: Int)
    }
    private var operation: (request: SetupRequest, id: UUID)?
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

    public func loadTablets() async {
        guard !tablets.isLoading else { return }
        let previous = tablets.value
        tablets = .loading(previous: previous)
        do { tablets = .loaded(try await app.client.clockerTablets()) }
        catch let error as APIError {
            app.handle(error)
            tablets = .failed(error, previous: nil)
        } catch { tablets = .failed(.unavailable, previous: nil) }
    }

    public func register(name: String, locationId: String) async -> Result<ClockerSetupOutcome, APIError> {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard Self.validName(name), !locationId.isEmpty else { return .failure(.invalid) }
        return await issue(.create(name: name, locationId: locationId)) { id in
            try await app.client.registerClockerTablet(operationId: id, name: name, locationId: locationId)
        }
    }

    public func replaceCode(for tablet: ClockerTablet) async -> Result<ClockerSetupOutcome, APIError> {
        await issue(.replace(deviceId: tablet.id, version: tablet.version)) { id in
            try await app.client.replaceClockerCode(operationId: id, tablet: tablet)
        }
    }

    private func issue(_ request: SetupRequest, submit: (UUID) async throws -> ClockerSetupOutcome) async -> Result<ClockerSetupOutcome, APIError> {
        guard !adding else { return .failure(.invalid) }
        adding = true
        defer { adding = false }
        let id = operation?.request == request ? operation?.id ?? UUID() : UUID()
        operation = (request, id)
        var result: Result<ClockerSetupOutcome, APIError> = .failure(.unavailable)
        // An unknown answer or a dropped connection is sent again with the same ID: the server replays it.
        for retry in 0..<3 {
            if retry > 0 { await pause(.milliseconds(400 * retry)) }
            if Task.isCancelled { break }
            do {
                let value = try await submit(id)
                result = .success(value)
                if value != .unknown { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
        }
        // A stale operation cannot produce a code. A later reviewed request needs a new ID.
        if case .success(.changed) = result { operation = nil }
        return result
    }
}
