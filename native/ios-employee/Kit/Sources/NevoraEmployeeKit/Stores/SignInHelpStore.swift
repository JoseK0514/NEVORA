import Foundation
import Observation

/// "Help someone sign in" for one person: a one-time reset code, and their Clocker PIN. The reset code stays in memory
/// only while it works; `forget()` drops it (the screen calls it on leaving or going to the background). A new PIN is
/// shown once by the screen and never kept here.
@MainActor @Observable
public final class SignInHelpStore {
    public let employeeId: String
    public private(set) var pin: Loadable<ClockerPinStatus> = .idle
    public private(set) var resetCode: ResetCode?
    public private(set) var working = false
    let app: AppModel
    /// Bumped by `forget()`: a reply that comes back after the code was dropped (the app left the foreground while the
    /// request was in flight) is dropped too.
    private var generation = 0

    public init(app: AppModel, employeeId: String) { self.app = app; self.employeeId = employeeId }

    public func loadPin() async {
        pin = .loading(previous: pin.value)
        do { pin = .loaded(try await app.client.clockerPin(employeeId: employeeId)) }
        catch let error as APIError { app.handle(error); pin = .failed(error, previous: pin.value) }
        catch is CancellationError { pin = .cancelled(previous: pin.value) }
        catch { pin = .failed(.unavailable, previous: pin.value) }
    }

    /// Sets the PIN against the version on screen. One operation ID for the tap, resent on an unknown outcome or a
    /// dropped connection; then the status reloads.
    public func setPin(_ newPin: String) async -> Result<CommandOutcome, APIError> {
        guard !working, ClockerPinRule.isValid(newPin), let version = pin.value?.version else { return .failure(.invalid) }
        working = true
        defer { working = false }
        let operationId = UUID()
        var result: Result<CommandOutcome, APIError> = .failure(.unavailable)
        for attempt in 0..<3 {
            do {
                let outcome = try await app.client.setClockerPin(employeeId: employeeId, pin: newPin, expectedVersion: version, operationId: operationId)
                result = .success(outcome)
                if outcome != .unknown { break }
            } catch let error as APIError {
                app.handle(error)
                result = .failure(error)
                if error != .offline && error != .unavailable { break }
            } catch { result = .failure(.unavailable) }
            if attempt < 2 { try? await Task.sleep(for: .milliseconds(400 * (attempt + 1))) }
        }
        await loadPin()
        return result
    }

    /// Issues a reset code. Not retried on its own: each try retires the last code, so the Owner taps again if it fails.
    public func issueResetCode(attestation: String) async -> Result<ResetCodeOutcome, APIError> {
        let text = attestation.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !working, (10...500).contains(text.count) else { return .failure(.invalid) }
        working = true
        defer { working = false }
        resetCode = nil
        let mine = generation
        do {
            let outcome = try await app.client.issueResetCode(employeeId: employeeId, attestation: text)
            if case .issued(let code) = outcome {
                guard mine == generation else { return .success(.dropped) }
                resetCode = code
            }
            return .success(outcome)
        } catch let error as APIError { app.handle(error); return .failure(error) }
        catch { return .failure(.unavailable) }
    }

    /// The code, while it still works; nil after it expires.
    public func currentResetCode(now: Date = Date()) -> ResetCode? {
        guard let resetCode, !resetCode.isExpired(now: now) else { return nil }
        return resetCode
    }

    /// Drops the code from memory.
    public func forget() { resetCode = nil; generation += 1 }
}
