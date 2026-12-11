import Foundation
import Observation

public enum SignedOutReason: Equatable, Sendable {
    /// The person signed out on this phone.
    case signedOut
    /// The server ended the session: signed out elsewhere, access removed, password changed, or expired.
    case sessionEnded
    /// The person changed their password in the app; every session ended, so they sign in with the new one.
    case passwordChanged
    /// The person asked to delete their account; the reference is what support asks for.
    case accountDeletion(DeletionRequest)
    /// The Owner closed the company; every session ended. Both references are what support asks for.
    case companyClosed(reference: String, deletion: String?)
}

public enum AppPhase: Equatable, Sendable {
    case launching
    case signedOut(SignedOutReason?)
    case signedIn(Me)
    /// An Owner: their own home and account screens. Owner tools come from the server like everything else.
    case signedInOwner(OwnerMe)
    /// A saved session exists but the server could not be reached to confirm it.
    case unreachable
}

/// App-wide session state. The server is the only authority: the app re-confirms the session at launch and on every
/// return to the foreground, and any 401 from any screen signs the person out locally.
@MainActor @Observable
public final class AppModel {
    public private(set) var phase: AppPhase = .launching {
        didSet {
            // Every way out (signed out here or elsewhere, password changed, account or company closed) deletes the
            // saved schedule, so the next person on this phone never sees it.
            if case .signedOut(let reason) = phase {
                offlineSchedule.clear(); savedSchedule = nil; pending = []
                // Requests still waiting stay only when the server ended the session or the person changed their
                // password: they go out when the same person signs in again. Any other way out deletes them.
                if reason != .sessionEnded && reason != .passwordChanged { pendingStore.clear(); availabilityDrafts.clear() }
            }
            if phase != .unreachable { savedSchedule = nil }
            // Requests left waiting on this phone come back for the same person only.
            if case .signedIn(let me) = phase {
                if case .signedIn(let before) = oldValue, before.employee.id == me.employee.id {} else { readPending() }
            }
            if case .signedInOwner = phase { pending = [] }
        }
    }
    public let client: APIClient
    private var lastConfirmed: Date?
    /// The company's access, from the me endpoint or a paused reply from any screen. The root shows the paused screen.
    public private(set) var access: WorkspaceAccess?
    /// The last request couldn't confirm the company's billing; screens keep what they have and say so.
    public private(set) var billingUnavailable = false

    /// Remember me on sign-in: the ID this device keeps, if the person lets it.
    public let signInMemory: SignInMemory

    /// The Employee's own schedule kept on this phone, and what the can't-reach screen shows from it.
    public let offlineSchedule: OfflineScheduleStore
    public private(set) var savedSchedule: OfflineSchedule?

    /// Requests made with no signal, waiting to go out (time off, can't work, time fixes), oldest first.
    public internal(set) var pending: [PendingRequest] = []
    /// Counts requests that went out from the phone, so the lists they belong to reload.
    public internal(set) var pendingDelivered = 0
    let pendingStore: PendingRequestStore
    var sendingPending = false
    /// Unsaved Availability edits, kept across a restart for the same person at the same workplace.
    public let availabilityDrafts: AvailabilityDraftStore

    public init(client: APIClient, signInMemory: SignInMemory = MemorySignInMemory(),
                offlineSchedule: OfflineScheduleStore = MemoryOfflineScheduleStore(),
                pendingRequests: PendingRequestStore = MemoryPendingRequestStore(),
                availabilityDrafts: AvailabilityDraftStore = MemoryAvailabilityDraftStore()) {
        self.client = client
        self.signInMemory = signInMemory
        self.offlineSchedule = offlineSchedule
        self.pendingStore = pendingRequests
        self.availabilityDrafts = availabilityDrafts
    }

    /// The workplace key the saved schedule is filed under: the company address when NEVORA hosts several, else nil.
    public var offlineWorkplace: String? { client.workplace?.url.absoluteString }

    /// Keeps a week the Employee just read, for the can't-reach screen.
    public func keepOffline(_ week: ScheduleWeek) {
        guard let person = me?.employee.id else { return }
        offlineSchedule.keep(week, employeeId: person, workplace: offlineWorkplace)
    }

    public var me: Me? { if case .signedIn(let me) = phase { return me } else { return nil } }
    public var owner: OwnerMe? { if case .signedInOwner(let owner) = phase { return owner } else { return nil } }
    /// The signed-in person's ID, whichever role.
    public var signedInId: String? { me?.employee.id ?? owner?.employee.id }
    /// Whose things are on screen: the signed-in person, or the Employee whose saved schedule shows while NEVORA can't
    /// be reached. The Face ID cover and the app-switcher cover follow it.
    public var shownId: String? { signedInId ?? savedSchedule?.employeeId }

    public func launch() async {
        // No session saved. Requests waiting on this phone mean the last one ended (signing out deletes them), so the
        // app opens as it would have when it ended: sign-in says they're waiting and keeps them for the same person.
        guard await client.hasSession else { phase = .signedOut(unsentOnPhone > 0 ? .sessionEnded : nil); return }
        await confirm()
    }

    /// Foreground return. Skips a re-check within a few seconds of the last one so quick app-switches stay instant.
    public func resume(now: Date = .now) async {
        // Still at the logo counts too: a launch that failed without an answer must try again (Codex inspection, Dec 10).
        guard signedInId != nil || phase == .unreachable || phase == .launching else { return }
        if let lastConfirmed, now.timeIntervalSince(lastConfirmed) < 5, phase != .unreachable { return }
        await confirm()
    }

    /// Asks the "me" endpoint for the saved role first. A 403 denied there means the role is the other one (a session
    /// saved before Owners were admitted, or a role changed on the web), so the other endpoint is asked once.
    public func confirm() async {
        let ownerFirst = await client.savedRole == .owner
        do {
            try await load(owner: ownerFirst)
        } catch APIError.denied {
            do { try await load(owner: !ownerFirst) } catch let error as APIError { handle(error) } catch { phase = .unreachable }
        } catch let error as APIError {
            handle(error)
        } catch {
            phase = .unreachable
        }
        // Any other failure at launch (a 503, a reply the app can't read) would leave the logo up for good: the
        // unreachable screen says so, offers Try again, and is re-checked on every return to the app.
        if phase == .launching { phase = .unreachable }
        if phase == .unreachable { await readSavedSchedule() }
        // NEVORA answered: anything left waiting on the phone goes out now.
        if me != nil, pending.contains(where: \.isWaiting) { Task { await sendPending() } }
    }

    /// NEVORA can't be reached with an Employee's session saved: their kept schedule, if it is theirs and still current.
    private func readSavedSchedule() async {
        guard await client.savedRole != .owner, let person = await client.savedEmployeeId,
              let saved = offlineSchedule.read(for: person, workplace: offlineWorkplace) else { savedSchedule = nil; return }
        savedSchedule = saved
    }

    private func load(owner: Bool) async throws {
        if owner {
            let me = try await client.ownerMe()
            lastConfirmed = .now
            access = me.access
            billingUnavailable = me.access?.state == .unknown
            phase = .signedInOwner(me)
        } else {
            let me = try await client.me()
            lastConfirmed = .now
            access = me.access
            billingUnavailable = me.access?.state == .unknown
            phase = .signedIn(me)
        }
    }

    public func signIn(employeeId: String, password: String) async -> SignInOutcome? {
        do {
            let outcome = try await client.signIn(employeeId: employeeId, password: password)
            if case .signedIn = outcome {
                rememberSignIn(employeeId)
                await confirm()
            }
            return outcome
        } catch {
            return nil
        }
    }

    public func signOut() async {
        await client.signOut()
        forgetSignInUnlessRemembered()
        lastConfirmed = nil; access = nil; billingUnavailable = false
        phase = .signedOut(.signedOut)
    }

    // MARK: Remember me

    /// Whether this device keeps the ID. On unless the person turned it off here.
    public var remembersSignIn: Bool { signInMemory.read().remembers }

    /// The kept ID for the company sign-in is about to use, if it is the one the ID was kept for.
    public func rememberedId(for workplace: BackendOrigin?) -> String? {
        let kept = signInMemory.read()
        guard kept.remembers, let id = kept.employeeId, !id.isEmpty, kept.origin == workplace?.url else { return nil }
        return id
    }

    /// The Remember me switch. Turning it off drops a kept ID at once, so a shared device keeps nothing.
    public func setRemembersSignIn(_ on: Bool) {
        signInMemory.save(on ? RememberedSignIn(remembers: true, employeeId: signInMemory.read().employeeId, origin: signInMemory.read().origin)
                             : RememberedSignIn(remembers: false))
    }

    private func rememberSignIn(_ employeeId: String) {
        let id = employeeId.trimmingCharacters(in: .whitespaces)
        if remembersSignIn, !id.isEmpty {
            signInMemory.save(RememberedSignIn(remembers: true, employeeId: id, origin: client.workplace?.url))
        } else {
            signInMemory.save(RememberedSignIn(remembers: false))
        }
    }

    /// With Remember me off nothing is kept past the session.
    private func forgetSignInUnlessRemembered() {
        if !remembersSignIn { signInMemory.save(RememberedSignIn(remembers: false)) }
    }

    /// Delete my account. A request the server accepted has already ended every session, so a lost reply can't be
    /// retried with the same token: the password then proves the person and returns their open request instead.
    public func deleteAccount(password: String) async -> DeletionOutcome {
        guard let id = signedInId else { return .unknown }
        for attempt in 0..<3 {
            if attempt > 0 { try? await Task.sleep(for: .milliseconds(400 * attempt)) }
            do {
                let outcome = try await client.requestDeletion(password: password)
                if case .unknown = outcome { continue }
                if case .received(let request) = outcome { await finishDeletion(request) }
                return outcome
            } catch APIError.sessionEnded {
                let checked: DeletionOutcome?
                do { checked = try await client.checkDeletion(employeeId: id, password: password) } catch { continue }
                switch checked {
                case .received(let request)?: await finishDeletion(request); return .received(request)
                case let other?: return other
                case nil: handle(.sessionEnded); return .unknown // The session ended for another reason.
                }
            } catch APIError.offline, APIError.unavailable, APIError.unreadable {
                continue
            } catch {
                return .unknown
            }
        }
        return .unknown
    }

    /// Close the company (docs/native/company-closure-contract.md). The same operation is retried after a lost reply,
    /// so it never closes twice. Closing now ends every session, so the app goes to sign-in with both references.
    public func closeCompany(_ mode: ClosureMode, password: String, operationId: UUID = UUID()) async -> ClosureOutcome {
        for attempt in 0..<3 {
            if attempt > 0 { try? await Task.sleep(for: .milliseconds(400 * attempt)) }
            do {
                let outcome = try await client.closeWorkspace(mode, password: password, operationId: operationId)
                if case .unknown = outcome { continue }
                if case .closed(let reference, let deletion) = outcome {
                    // The company is gone, and with it the account the ID signed in to.
                    signInMemory.clear()
                    lastConfirmed = nil; access = nil; billingUnavailable = false
                    phase = .signedOut(.companyClosed(reference: reference, deletion: deletion))
                }
                return outcome
            } catch APIError.sessionEnded {
                // The close may have committed and ended this session before the reply arrived. Sign-in tells them.
                handle(.sessionEnded); return .unknown
            } catch APIError.offline, APIError.unavailable, APIError.unreadable {
                continue
            } catch {
                return .unknown
            }
        }
        return .unknown
    }

    /// Change my password (Phase 1). A change ends every session, this phone's included, so the app goes to sign-in and
    /// says why. Refusals keep the person signed in. A lost reply is not retried: the next try either changes it or finds
    /// the session already ended, and sign-in then asks for the new password.
    public func changePassword(current: String, new: String, confirmation: String) async -> Result<PasswordChangeOutcome, APIError> {
        do {
            let outcome = try await client.changePassword(current: current, new: new, confirmation: confirmation)
            if outcome == .changed {
                forgetSignInUnlessRemembered()
                lastConfirmed = nil; access = nil; billingUnavailable = false
                phase = .signedOut(.passwordChanged)
            }
            return .success(outcome)
        } catch let error as APIError {
            handle(error)
            return .failure(error)
        } catch {
            return .failure(.unavailable)
        }
    }

    private func finishDeletion(_ request: DeletionRequest) async {
        await client.forgetSession()
        signInMemory.clear()
        lastConfirmed = nil; access = nil; billingUnavailable = false
        phase = .signedOut(.accountDeletion(request))
    }

    /// Screens report their API errors here; only session-level failures change the app phase.
    public func handle(_ error: APIError) {
        switch error {
        case .sessionEnded:
            forgetSignInUnlessRemembered()
            lastConfirmed = nil; access = nil; billingUnavailable = false
            phase = .signedOut(.sessionEnded)
        case .roleUnsupported:
            Task { await client.signOut() }
            phase = .signedOut(nil)
        case .offline where signedInId == nil:
            phase = .unreachable
        case .workspacePaused(let paused):
            access = paused
        case .billingUnavailable:
            billingUnavailable = true
        default:
            break
        }
    }
}
