import Foundation
import Observation

/// Edit contact details: the details as the server has them, and the save, resend and cancel commands. Session-level
/// failures go to the app; everything else comes back to the sheet to say in place. For an Owner (`owner`), the email
/// is the sign-in email: a new one needs the current password and a link (Jose, Dec 6, 2026, option A).
@MainActor @Observable
public final class ContactStore {
    public private(set) var state: Loadable<ContactRead> = .idle
    let app: AppModel
    public let owner: Bool

    public init(app: AppModel, owner: Bool = false) { self.app = app; self.owner = owner }

    public var contact: ContactDetails? { state.value?.contact }

    public func load() async {
        state = .loading(previous: state.value)
        do { state = .loaded(owner ? try await app.client.ownerAccount() : try await app.client.contact()) }
        catch let error as APIError { app.handle(error); state = .failed(error, previous: state.value) }
        catch is CancellationError { state = .cancelled(previous: state.value) }
        catch { state = .failed(.unavailable, previous: state.value) }
    }

    /// Saves what was typed against the version loaded. Offline is its own answer: nothing left the phone.
    public func save(phone: String, email: String) async -> Result<ContactSaveOutcome, APIError> {
        guard let current = contact else { return .failure(.unavailable) }
        do {
            let outcome = try await app.client.saveContact(phone: phone, email: email, version: current.version)
            switch outcome {
            case .saved(let details, _), .conflict(let details?), .field(_, let details?): replace(details)
            default: break
            }
            return .success(outcome)
        } catch let error as APIError {
            app.handle(error)
            return .failure(error)
        } catch {
            return .failure(.unavailable)
        }
    }

    /// The Owner's save: the phone at once, then, when the email changed, the sign-in email request with the current
    /// password. A phone that saved stays saved whatever the email answer is; the outcome carries the latest details.
    public func saveOwner(phone: String, email: String, password: String) async -> Result<ContactSaveOutcome, APIError> {
        guard let current = contact else { return .failure(.unavailable) }
        return await run {
            var phoneSaved = false
            if PhoneEntry.digits(phone) != PhoneEntry.digits(current.phone) {
                let outcome = try await self.app.client.saveOwnerPhone(phone: phone, version: current.version)
                guard case .saved(let details, _) = outcome else { return outcome }
                self.replace(details)
                phoneSaved = true
            }
            guard email.lowercased() != current.email.lowercased() else {
                return phoneSaved ? .saved(self.contact ?? current, sentTo: nil) : .saved(current, sentTo: nil)
            }
            let outcome = try await self.app.client.requestSignInEmail(currentPassword: password, email: email)
            // A phone that saved first comes back with any email problem, so the sheet can say it saved.
            if phoneSaved, case .field(let problem, nil) = outcome { return .field(problem, self.contact) }
            return outcome
        }
    }

    /// Sends a new link to the pending address. The old one stops working.
    public func resend() async -> Result<ContactSaveOutcome, APIError> {
        guard let current = contact, let pending = current.pending else { return .failure(.invalid) }
        if owner { return await run { try await self.app.client.resendSignInEmail() } }
        return await save(phone: current.phone, email: pending.email)
    }

    private func run(_ command: @escaping @MainActor () async throws -> ContactSaveOutcome) async -> Result<ContactSaveOutcome, APIError> {
        do {
            let outcome = try await command()
            switch outcome {
            case .saved(let details, _), .conflict(let details?), .field(_, let details?): replace(details)
            default: break
            }
            return .success(outcome)
        } catch let error as APIError {
            app.handle(error)
            return .failure(error)
        } catch {
            return .failure(.unavailable)
        }
    }

    public func cancelEmailChange() async -> APIError? {
        do { replace(owner ? try await app.client.cancelSignInEmail() : try await app.client.cancelContactEmail()); return nil }
        catch let error as APIError { app.handle(error); return error }
        catch { return .unavailable }
    }

    private func replace(_ details: ContactDetails) {
        guard let read = state.value else { return }
        state = .loaded(ContactRead(contact: details, timeZone: read.timeZone))
    }
}
