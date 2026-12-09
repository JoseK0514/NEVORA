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
/// The Face ID cover in its own window above NEVORA, so it also covers an open sheet or alert, takes every touch, and
/// keeps VoiceOver inside it. RootView shows it while the lock is on and hides it when it's off.
@MainActor
final class LockWindow {
    static let shared = LockWindow()
    private var window: UIWindow?

    func show(lock: AppLock, app: AppModel) {
        guard window == nil else { return }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        guard let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first else { return }
        let host = UIHostingController(rootView: LockCover().environment(lock).environment(app).tint(NV.Color.teal))
        host.view.accessibilityViewIsModal = true
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert + 1
        window.rootViewController = host
        window.makeKeyAndVisible()
        self.window = window
    }

    func hide() {
        guard let window else { return }
        self.window = nil
        UIView.animate(withDuration: UIAccessibility.isReduceMotionEnabled ? 0 : 0.2, animations: { window.alpha = 0 }) { _ in
            window.isHidden = true
            window.windowScene?.windows.first { $0 !== window && !$0.isHidden && $0.windowLevel == .normal }?.makeKey()
        }
    }
}

struct LockCover: View {
    @Environment(AppLock.self) private var lock
    @Environment(AppModel.self) private var app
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
                    .transition(.inPlace)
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
        // Face ID asks once when the cover is up and the app is in front; a cancel leaves the button. The cover lives in its
        // own window, so it follows the app's state rather than a scene phase.
        .task { if UIApplication.shared.applicationState == .active { await askOnce() } }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in Task { await askOnce() } }
    }

    private func askOnce() async {
        guard !asked, !lock.enrollmentChanged else { return }
        asked = true
        await open()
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
                    SwitchRowLabel(glyph: "lock", title: Text(kind.openTitle), detail: Text("After 2 minutes away. Your password still works."))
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
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
            .frame(minHeight: 64)
            .rowCard()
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

/// A switch row's label: the glyph beside the words, or above them at accessibility sizes so the words keep the width
/// (as Change password's row does).
struct SwitchRowLabel: View {
    let glyph: String
    let title: Text
    let detail: Text
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            RowGlyph(name: glyph)
            VStack(alignment: .leading, spacing: 2) {
                title.font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                detail.font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
            }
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
                SwitchRowLabel(glyph: "timer", title: Text("Show my shift on the Lock Screen"), detail: Text("A timer from clock-in to clock-out."))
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
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .frame(minHeight: 64)
        .rowCard()
        .onAppear { shifts.refreshAuthorization() }
    }
}

#if DEBUG
/// UI tests (`-nevora-test-faceid match|nomatch|none`, and `-nevora-test-faceid-state N` for a changed enrollment):
/// a stand-in for Face ID. The real prompt is checked by hand on the Simulator and on Jose's iPhone.
struct TestBiometricGate: BiometricGate {
    static func value(_ flag: String) -> String? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: flag), arguments.indices.contains(index + 1) else { return nil }
        return arguments[index + 1]
    }
    static var enabled: Bool { value("-nevora-test-faceid") != nil }
    private var mode: String { Self.value("-nevora-test-faceid") ?? "none" }

    func kind() -> BiometricKind? { mode == "none" ? nil : .faceID }
    func enrolledState() -> Data? { mode == "none" ? nil : Data((Self.value("-nevora-test-faceid-state") ?? "1").utf8) }
    func authenticate(reason: String) async -> BiometricResult {
        try? await Task.sleep(for: .milliseconds(400))
        return mode == "match" ? .success : .failed
    }
}
#endif
