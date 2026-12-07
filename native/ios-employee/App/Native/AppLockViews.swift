import LocalAuthentication
import SwiftUI
import NevoraEmployeeKit

/// iOS's biometrics. Biometrics only, not the device passcode: the fallback is the NEVORA password, as the plan says.
struct LocalBiometricGate: BiometricGate {
    func kind() -> BiometricKind? {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return nil }
        switch context.biometryType {
        case .faceID: return .faceID
        case .touchID: return .touchID
        case .opticID: return .opticID
        default: return nil
        }
    }

    func enrolledState() -> Data? {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return nil }
        return context.evaluatedPolicyDomainState
    }

    func authenticate(reason: String) async -> BiometricResult {
        let context = LAContext()
        context.localizedFallbackTitle = "" // No "Enter Passcode": the password button is on the cover.
        do {
            return try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) ? .success : .failed
        } catch let error as LAError {
            switch error.code {
            case .userCancel, .appCancel, .systemCancel, .userFallback: return .cancelled
            case .biometryNotAvailable, .biometryNotEnrolled: return .unavailable
            default: return .failed
            }
        } catch {
            return .failed
        }
    }
}

extension BiometricKind {
    var name: Text {
        switch self {
        case .faceID: Text(verbatim: "Face ID")
        case .touchID: Text(verbatim: "Touch ID")
        case .opticID: Text(verbatim: "Optic ID")
        }
    }

    var openTitle: LocalizedStringKey {
        switch self {
        case .faceID: "Open with Face ID"
        case .touchID: "Open with Touch ID"
        case .opticID: "Open with Optic ID"
        }
    }
}

/// The cover over NEVORA while Face ID is on and the app has been away. Canvas, the wordmark, one button for Face ID and
/// one for the password. Face ID asks on its own when the cover appears.
struct LockCover: View {
    @Environment(AppLock.self) private var lock
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var scenePhase
    @State private var problem: Text?
    @State private var signingOut = false
    @State private var asked = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            Wordmark(color: NV.Color.teal, width: 148)
                .accessibilityHidden(true)
            Spacer()
            VStack(spacing: 12) {
                if let problem {
                    HStack(alignment: .top, spacing: 8) {
                        Icon("warning", size: 18).foregroundStyle(NV.Color.amber)
                        problem.font(NV.Font.body).foregroundStyle(NV.Color.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14)
                    .background(RoundedRectangle(cornerRadius: 14).fill(NV.Color.amber50))
                    .accessibilityElement(children: .combine)
                    .transition(.opacity)
                }
                if !lock.enrollmentChanged, let kind = lock.kind {
                    Button { Task { await open() } } label: {
                        HStack(spacing: 8) {
                            if lock.working { ProgressView().tint(.white) } else { Icon("lock", size: 18) }
                            Text(kind.openTitle)
                        }
                    }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(lock.working || signingOut)
                    .accessibilityIdentifier("lock.open")
                }
                Button { Task { await usePassword() } } label: {
                    HStack(spacing: 8) {
                        if signingOut { ProgressView().tint(NV.Color.teal) }
                        Text("Use password instead")
                    }
                }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(signingOut)
                .accessibilityIdentifier("lock.password")
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NV.Color.canvas.ignoresSafeArea())
        .accessibilityAddTraits(.isModal)
        .onAppear {
            if lock.enrollmentChanged { problem = Text("Face ID changed on this iPhone. Sign in with your password to open NEVORA.") }
        }
        // Face ID asks once when the cover is up and the app is in front; a cancel leaves the button.
        .task(id: scenePhase) {
            guard scenePhase == .active, !asked, !lock.enrollmentChanged else { return }
            asked = true
            await open()
        }
    }

    private func open() async {
        let result = await lock.unlock(reason: String(localized: "Open NEVORA on this iPhone."))
        switch result {
        case .success, .cancelled: problem = nil
        case .failed: problem = Text("NEVORA didn’t open. Try again, or use your password.")
        case .unavailable:
            problem = lock.enrollmentChanged ? Text("Face ID changed on this iPhone. Sign in with your password to open NEVORA.")
                                             : Text("Face ID isn’t available. Use your password to open NEVORA.")
        }
    }

    /// Ends this iPhone's session; sign-in opens next, with the ID filled when Remember me kept it.
    private func usePassword() async {
        signingOut = true
        await app.signOut()
        signingOut = false
    }
}

/// More › "Open with Face ID". Offered only when the iPhone has Face ID or Touch ID set up.
struct FaceIDRow: View {
    @Environment(AppLock.self) private var lock
    @State private var problem: Text?

    var body: some View {
        if let kind = lock.kind {
            VStack(alignment: .leading, spacing: 10) {
                Toggle(isOn: Binding(get: { lock.enabled }, set: { on in Task { await set(on) } })) {
                    HStack(spacing: 12) {
                        RowGlyph(name: "lock")
                        VStack(alignment: .leading, spacing: 2) {
                            Text(kind.openTitle).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                            Text("After 2 minutes away. Your password still works.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                        }
                    }
                }
                .tint(NV.Color.teal)
                .disabled(lock.working)
                .accessibilityIdentifier("more.faceID")
                if let problem {
                    problem.font(NV.Font.meta).foregroundStyle(NV.Color.amber).fixedSize(horizontal: false, vertical: true)
                }
                if lock.enrollmentChanged {
                    Text("Face ID changed on this iPhone, so this turned off.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(16)
            .frame(minHeight: NV.target)
            .card(padding: 0)
        }
    }

    private func set(_ on: Bool) async {
        problem = nil
        switch await lock.setEnabled(on, reason: String(localized: "Turn on Face ID for NEVORA on this iPhone.")) {
        case .success, .cancelled: break
        case .failed: problem = Text("Face ID didn’t match, so it’s still off.")
        case .unavailable: problem = Text("Set up Face ID in iPhone Settings first.")
        }
    }
}

/// More › "Show my shift on the Lock Screen" (Employee).
struct LockScreenShiftRow: View {
    @Environment(LiveActivityCenter.self) private var shifts
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Toggle(isOn: Binding(get: { shifts.enabled }, set: { on in Task { await shifts.setEnabled(on) } })) {
                HStack(spacing: 12) {
                    RowGlyph(name: "timer")
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Show my shift on the Lock Screen").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                        Text("A timer from clock-in to clock-out.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    }
                }
            }
            .tint(NV.Color.teal)
            .accessibilityIdentifier("more.liveActivity")
            if shifts.enabled, !shifts.allowedByiOS {
                Button {
                    if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                } label: {
                    Text("Live Activities are off for NEVORA in iPhone Settings.").font(NV.Font.meta).foregroundStyle(NV.Color.amber)
                        .underline().multilineTextAlignment(.leading)
                }
                .accessibilityHint(Text("Opens Settings"))
            }
        }
        .padding(16)
        .frame(minHeight: NV.target)
        .card(padding: 0)
        .onAppear { shifts.refreshAuthorization() }
    }
}
