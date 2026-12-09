import CoreImage.CIFilterBuiltins
import NevoraEmployeeKit
import SwiftUI
import UIKit

/// Invite by QR code (docs/native/phase-4-plan.md, decision 11): for setting someone up in person. The Owner shows
/// the code; the person scans it with their phone's camera and chooses a password in NEVORA. Jose's limits (Dec 7,
/// 2026, "A, 15-minute QR"): it works once, for 15 minutes, and replaces any earlier link. The link is a secret, so it
/// lives only in this sheet's state and on this screen: there's no Share or Copy, it's never stored, logged or read
/// aloud, it hides while the screen is shared or NEVORA isn't in front, and leaving NEVORA, closing the sheet or its
/// expiry drops it. When the person finishes, NEVORA emails them a notice.
struct InviteCodeSheet: View {
    let personId: String
    let firstName: String
    /// An emailed invitation is open now; a code replaces it.
    let replacesEmail: Bool
    let store: TeamStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @State private var code: InvitationCode?
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?
    @State private var shared = InviteCodeSheet.screenShared

    var body: some View {
        SheetScaffold(title: Text("Invite with a QR code"), close: { dismiss() }) {
            if let code {
                codeCard(code).dropIn()
                Button { dismiss() } label: { Text("Done") }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("invite.code.done")
                    .transition(.inPlace)
            } else {
                intro.transition(.inPlace)
            }
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .interactiveDismissDisabled(phase == .busy)
        .onReceive(NotificationCenter.default.publisher(for: UIScreen.capturedDidChangeNotification)) { _ in shared = Self.screenShared }
        // Leaving NEVORA drops the code, as Sign-in help drops a reset code: a new one replaces it when the Owner is back.
        .onChange(of: scenePhase) { _, now in if now == .background { code = nil } }
        .onDisappear { code = nil }
        .task(id: code?.expiresAt) { await expire() }
    }

    // MARK: Before the code

    private var intro: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("\(firstName) scans the code with their phone’s camera, then chooses a password in NEVORA.")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 10) {
                Notice(tone: .warning, icon: "lock", text: Text("Show it only to \(firstName). Anyone who scans it can set up this account."))
                Notice(tone: .info, icon: "timer", text: Text("It works once, for 15 minutes. NEVORA emails \(firstName) when the account is set up."))
                if replacesEmail {
                    Notice(tone: .info, icon: "mail", text: Text("The link in the invitation email stops working."))
                }
            }
            .card(padding: 16)
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("invite.code.problem") }
            VStack(spacing: 10) {
                Button { Task { await make() } } label: {
                    CommandLabel(phase: phase) { HStack(spacing: 8) { Icon("qrCode", size: 18); Text("Show the code") } }
                }
                .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                .disabled(phase != .idle)
                .accessibilityIdentifier("invite.code.show")
                StillWorking(busy: phase == .busy)
            }
            .padding(.top, 4)
        }
    }

    // MARK: The code

    private func codeCard(_ code: InvitationCode) -> some View {
        let hidden = shared || scenePhase != .active
        return VStack(spacing: 16) {
            ZStack {
                if hidden {
                    VStack(spacing: 8) {
                        Icon("eyeSlash", size: 28).foregroundStyle(NV.Color.grey)
                        Text("Hidden while your screen is shared or NEVORA isn’t in front.")
                            .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(20)
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("invite.code.hidden")
                } else if let image = Self.image(code.url) {
                    Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
                        .padding(12)
                        .privacySensitive()
                        .accessibilityLabel(Text("QR code to set up \(firstName)’s account"))
                        .accessibilityAddTraits(.isImage)
                        .accessibilityIdentifier("invite.code.image")
                }
            }
            .frame(width: 248).frame(minHeight: 248) // The hidden note grows at large text sizes instead of spilling out.
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(hidden ? NV.Color.card : Color.white))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(NV.Color.shadow.opacity(0.14), lineWidth: 1))
            VStack(spacing: 4) {
                Text("For \(firstName)").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink)
                Text("Works once, until \(code.expiresAt.formatted(date: .omitted, time: .shortened)).")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("invite.code.expiry")
            }
            .frame(maxWidth: .infinity)
        }
        .frame(maxWidth: .infinity)
        .card(padding: 18)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("invite.code")
    }

    // MARK: Making it

    private func make() async {
        problem = nil
        phase = .busy
        let result = await store.makeInvitationCode(for: personId)
        switch result {
        case .success(.ready(let made)):
            phase = .done
            try? await Task.sleep(for: .milliseconds(500))
            phase = .idle
            withMotion { code = made }
            UIAccessibility.post(notification: .announcement, argument: String(localized: "The code is ready for \(firstName)."))
            return
        case .success(.notShown):
            problem = .unconfirmed(String(localized: "The code was made, but it didn’t reach this phone. Show a new one: it replaces that one."))
        case .success(.limited(let seconds)):
            problem = .refused(seconds >= 120 ? String(localized: "Too many invitations for now. Try again in \(seconds / 60) minutes.")
                                              : String(localized: "Too many invitations for now. Try again in a minute."))
        case .success(.changed):
            problem = .refused(String(localized: "Their details changed. Close this, check them, then try again."))
        case .success(.off):
            problem = .refused(String(localized: "Invite by QR code isn’t available right now. Send the invitation by email."))
        case .success(.unknown):
            problem = .unconfirmed(String(localized: "We couldn’t confirm the code was made. Close this and check their invitation before trying again."))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. No code was made. Connect, then try again."))
        case .failure:
            problem = .unavailable(String(localized: "NEVORA couldn’t make the code right now. Try again in a moment."))
        }
        phase = .idle
    }

    /// After 15 minutes the code no longer works, so it leaves the screen.
    private func expire() async {
        guard let expiresAt = code?.expiresAt else { return }
        let wait = expiresAt.timeIntervalSinceNow
        if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
        guard !Task.isCancelled, code?.expiresAt == expiresAt else { return }
        withMotion {
            code = nil
            problem = .refused(String(localized: "The code expired. Show a new one if \(firstName) still needs it."))
        }
    }

    // MARK: Drawing

    /// The link as a QR code, black on white with medium error correction, so any phone camera reads it.
    static func image(_ url: URL) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(url.absoluteString.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 12, y: 12)),
              let image = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return UIImage(cgImage: image)
    }

    @MainActor private static var screenShared: Bool {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.screen.isCaptured }.contains(true)
    }
}
