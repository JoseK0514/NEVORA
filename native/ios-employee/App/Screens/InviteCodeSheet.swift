import CoreImage.CIFilterBuiltins
import NevoraEmployeeKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Invite by QR code (docs/native/phase-4-plan.md, decision 11): for setting someone up in person. The Owner shows
/// the code; the person scans it with their phone's camera and chooses a password in NEVORA. The link is a secret,
/// so it lives only in this sheet's state: it's never stored, logged or read aloud, it hides while the screen is shared
/// or NEVORA isn't in front, and leaving NEVORA or closing the sheet drops it.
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
    @State private var copied = false
    @State private var shared = InviteCodeSheet.screenShared

    var body: some View {
        SheetScaffold(title: Text("Invite with a QR code"), close: { dismiss() }) {
            if let code {
                codeCard(code).dropIn()
                if copied {
                    Notice(tone: .success, text: Text("Link copied. It clears from this phone in 5 minutes.")).dropIn()
                        .accessibilityIdentifier("invite.code.copied")
                }
                Button { dismiss() } label: { Text("Done") }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("invite.code.done")
            } else {
                intro
            }
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: copied)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .interactiveDismissDisabled(phase == .busy)
        .onReceive(NotificationCenter.default.publisher(for: UIScreen.capturedDidChangeNotification)) { _ in shared = Self.screenShared }
        // Leaving NEVORA drops the code, as Sign-in help drops a reset code: a new one replaces it when the Owner is back.
        .onChange(of: scenePhase) { _, now in if now == .background { code = nil; copied = false } }
        .onDisappear { code = nil }
    }

    // MARK: Before the code

    private var intro: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("\(firstName) scans the code with their phone’s camera, then chooses a password in NEVORA.")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 10) {
                Notice(tone: .warning, icon: "lock", text: Text("Show it only to \(firstName). Anyone who scans it can set up this account."))
                Notice(tone: .info, icon: "timer", text: Text("It works once, for 7 days."))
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
            .frame(width: 248, height: 248)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.white))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(NV.Color.shadow.opacity(0.14), lineWidth: 1))
            VStack(spacing: 4) {
                Text("For \(firstName)").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink)
                Text("Works once, until \(code.expiresAt.formatted(.dateTime.month(.abbreviated).day().hour().minute())).")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("invite.code.expiry")
            }
            .frame(maxWidth: .infinity)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { shareButton(code); copyButton(code) }
                VStack(spacing: 10) { shareButton(code); copyButton(code) }
            }
            .disabled(hidden)
        }
        .frame(maxWidth: .infinity)
        .card(padding: 18)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("invite.code")
    }

    private func shareButton(_ code: InvitationCode) -> some View {
        ShareLink(item: code.url, subject: Text("Set up your NEVORA account"),
                  message: Text("Open this link on your phone to set up your NEVORA account. It works once.")) {
            HStack(spacing: 6) { Icon("share", size: 16); Text("Share link") }
        }
        .buttonStyle(SurfaceButtonStyle(compact: true, tint: NV.Color.teal))
        .accessibilityIdentifier("invite.code.share")
    }

    private func copyButton(_ code: InvitationCode) -> some View {
        Button {
            // This phone only (no Universal Clipboard), and gone after 5 minutes.
            UIPasteboard.general.setItems([[UTType.url.identifier: code.url]],
                                          options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(300)])
            withMotion { copied = true }
        } label: {
            HStack(spacing: 6) { Icon("copy", size: 16); Text("Copy link") }
        }
        .buttonStyle(SurfaceButtonStyle(compact: true, tint: NV.Color.teal))
        .accessibilityIdentifier("invite.code.copy")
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
            problem = .refused(String(localized: "Invite by QR code isn’t on for your company yet. Send the invitation by email."))
        case .success(.unknown):
            problem = .unconfirmed(String(localized: "We couldn’t confirm the code was made. Close this and check their invitation before trying again."))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. No code was made. Connect, then try again."))
        case .failure:
            problem = .unavailable(String(localized: "NEVORA couldn’t make the code right now. Try again in a moment."))
        }
        phase = .idle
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
