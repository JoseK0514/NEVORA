import SwiftUI
import UIKit
import UniformTypeIdentifiers
import CoreImage.CIFilterBuiltins
import NevoraEmployeeKit

/// "Help them sign in" for one person: a one-time reset code to hand over in person, and their Clocker PIN. Nothing is
/// emailed or texted. The code and a new PIN live only on this screen: they're dropped when the screen closes or the
/// app leaves the foreground, never logged and never put in a URL. A copied link stays on this phone and expires with
/// the code.
struct SignInHelpView: View {
    let employeeId: String
    let name: String
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var scenePhase
    @State private var store: SignInHelpStore?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store {
                    ResetCodeCard(store: store, name: name).arrive(0)
                    ClockerPinCard(store: store, name: name).arrive(1)
                } else {
                    RowsSkeleton(rows: 3)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        // Pulling down reads their PIN status again (the status line says to when it didn't load).
        .refreshable { await Task { await store?.loadPin() }.value } // Not cancelled by a redraw (see HeroScreen).
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Help them sign in"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .task {
            if store == nil { store = SignInHelpStore(app: app, employeeId: employeeId) }
            if store?.pin.value == nil { await store?.loadPin() }
        }
        // Leaving the foreground drops the code before the app switcher takes its picture.
        .onChange(of: scenePhase) { _, phase in if phase != .active { store?.forget(); QRImage.forget() } }
        .onDisappear { store?.forget(); QRImage.forget() }
        .accessibilityIdentifier("owner.signInHelp")
    }
}

/// A one-time reset code: the Owner says how they confirmed it's the person, then hands the code over in person.
struct ResetCodeCard: View {
    let store: SignInHelpStore
    let name: String
    @State private var attestation = ""
    @State private var problem: Problem?
    @State private var copied = false
    /// The code as text, for someone who can't scan the QR code or open the link (the web's Show code). Closed again
    /// with each new code and whenever the code is dropped.
    @State private var showCode = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HelpHeader {
                Text("Reset code").font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink)
                Text("For when \(name) can’t sign in. They choose a new password with it.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
            }
            // The clock ticks only while a code exists, to expire it; the form doesn't redraw every second.
            if store.resetCode != nil {
                TimelineView(.periodic(from: .now, by: 1)) { context in
                    if let code = store.currentResetCode(now: context.date) {
                        issued(code, now: context.date).transition(.inPlace)
                    } else {
                        request.transition(.inPlace)
                    }
                }
                .transition(.inPlace)
            } else {
                request.transition(.inPlace)
            }
            if let problem { ProblemNote(problem: problem).dropIn() }
        }
        .card(padding: 18)
        .motion(Motion.arrive, value: store.resetCode)
        .onChange(of: store.resetCode == nil) { _, gone in if gone { showCode = false } }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("signInHelp.reset")
    }

    @ViewBuilder private var request: some View {
        let text = attestation.trimmingCharacters(in: .whitespacesAndNewlines)
        VStack(alignment: .leading, spacing: 6) {
            FieldHeader(title: Text("How did you confirm it’s them?"), count: attestation.count, limit: 500)
            TextField(text: $attestation, axis: .vertical) { Text("For example, in person, with their ID") }
                .lineLimit(2...4).focused($focused)
                .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .padding(14)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(focused ? NV.Color.teal : NV.Color.fieldEdge))
                .accessibilityIdentifier("signInHelp.attestation")
            if !text.isEmpty && text.count < 10 {
                Text("Say a little more: at least 10 characters.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
        }
        Button { Task { await issue() } } label: {
            CommandLabel(phase: store.working ? .busy : .idle) { Text("Create reset code") }
        }
        .buttonStyle(PrimaryButtonStyle(busy: store.working))
        .disabled(store.working || !(10...500).contains(text.count))
        .accessibilityIdentifier("signInHelp.issue")
        // Clear of the enabled button's glow (radius 10, 6 pt down), which otherwise tints the line's background.
        Text("Nothing is emailed or texted. A new code stops the last one working.").font(NV.Font.meta).foregroundStyle(NV.Color.greyOnFill)
            .padding(.top, 6)
    }

    @ViewBuilder private func issued(_ code: ResetCode, now: Date) -> some View {
        let left = Int(code.expiresAt.timeIntervalSince(now))
        VStack(alignment: .leading, spacing: 14) {
            Text("Give them this code in person. It works until \(Format.sentenceEnd(code.expiresAt.formatted(.dateTime.hour().minute()))).")
                .font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            if let link = code.link, let qr = QRImage.make(link.absoluteString) {
                VStack(spacing: 8) {
                    Image(uiImage: qr).interpolation(.none).resizable().scaledToFit()
                        .frame(maxWidth: 220).padding(12)
                        .background(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(.white))
                        .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.line))
                        .accessibilityLabel(Text("Code to scan with their phone’s camera"))
                    Text("They scan it with their phone’s camera.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
                .frame(maxWidth: .infinity)
                .privacySensitive()
                .accessibilityIdentifier("signInHelp.qr")
            }
            Text(verbatim: Format.duration(seconds: max(0, left)))
                .font(NV.Font.metaStrong).foregroundStyle(left < 120 ? NV.Color.amber : NV.Color.grey).monospacedDigit()
                .accessibilityLabel(Text("Time left: \(Format.duration(seconds: max(0, left)))"))
            if let link = code.link {
                Button { copy(link, until: code.expiresAt) } label: {
                    CommandLabel(phase: copied ? .done : .idle, tint: NV.Color.ink) { Text(copied ? "Link copied" : "Copy link") }
                }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityIdentifier("signInHelp.copy")
            }
            Button { withMotion(Motion.arrive) { showCode.toggle() } } label: {
                Text(showCode ? "Hide code" : "Show code")
            }
            .buttonStyle(QuietButtonStyle())
            .accessibilityIdentifier("signInHelp.showCode")
            if showCode {
                VStack(alignment: .leading, spacing: 8) {
                    Text(verbatim: code.code)
                        .font(NV.Font.inter(17, .semibold, relativeTo: .body)).foregroundStyle(NV.Color.ink)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.disabled)
                        .speechSpellsOutCharacters()
                        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                        .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(NV.Color.line))
                        .privacySensitive()
                        .accessibilityIdentifier("signInHelp.code")
                    Text("If they can’t scan or open the link: on the sign-in page they choose Forgot password?, then I have a reset code, and type this code.")
                        .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                }
                .stepIn()
            }
            Button("Done") { store.forget(); QRImage.forget(); copied = false; showCode = false; attestation = "" }
                .buttonStyle(QuietButtonStyle())
                .accessibilityIdentifier("signInHelp.done")
        }
    }

    /// The link stays on this phone (no Handoff to other devices) and leaves the pasteboard when the code expires.
    private func copy(_ link: URL, until: Date) {
        UIPasteboard.general.setItems([[UTType.url.identifier: link]], options: [.localOnly: true, .expirationDate: until])
        withMotion(Motion.arrive) { copied = true }
        UIAccessibility.post(notification: .announcement, argument: String(localized: "Link copied"))
    }

    private func issue() async {
        problem = nil
        copied = false
        showCode = false
        focused = false
        switch await store.issueResetCode(attestation: attestation) {
        case .success(.issued):
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Reset code ready"))
        case .success(.dropped):
            // The app left the foreground while the code was on its way; it was let go, as one on screen would be.
            break
        case .success(.refused(let reason)):
            problem = .refused(reason == "self" ? String(localized: "For your own account, use Forgot password on the sign-in screen.")
                                                : String(localized: "A code can’t be made for them right now."))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. No code was made."))
        case .failure(.invalid):
            problem = .refused(String(localized: "Say how you confirmed it’s them, in 10 to 500 characters."))
        case .failure:
            problem = .unconfirmed(String(localized: "We couldn’t make a code. Try again: a new code replaces any earlier one."))
        }
    }
}

/// Their Clocker PIN: whether they have one, and a new one. A new PIN is shown once, here, then hidden.
struct ClockerPinCard: View {
    let store: SignInHelpStore
    let name: String
    @Environment(\.scenePhase) private var scenePhase
    @State private var editing = false
    @State private var pin = ""
    @State private var shown: String?
    @State private var confirming = false
    @State private var problem: Problem?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HelpHeader {
                Text("Clocker PIN").font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink)
                status
            }
            if let shown {
                saved(shown).stepIn()
            } else if editing {
                editor.stepIn()
            } else if store.pin.value != nil {
                Button { start() } label: { Text(store.pin.value?.configured == true ? "Set a new PIN" : "Set a PIN") }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("signInHelp.pin.start")
                    .transition(.inPlace)
            }
            if let problem { ProblemNote(problem: problem).dropIn() }
            StillWorking(busy: store.working && editing)
        }
        .card(padding: 18)
        .motion(Motion.arrive, value: editing)
        .motion(Motion.arrive, value: shown)
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .onChange(of: scenePhase) { _, phase in if phase != .active { pin = ""; shown = nil; editing = false } }
        .onDisappear { pin = ""; shown = nil }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("signInHelp.pin")
    }

    @ViewBuilder private var status: some View {
        switch store.pin {
        case .loaded(let s), .loading(let s?), .failed(_, let s?):
            Text(s.configured ? "\(name) has a PIN." : "\(name) doesn’t have a PIN yet.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
        case .failed(let error, nil):
            Text(error == .offline ? "You’re offline." : "Their PIN status didn’t load. Pull down to try again.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.amber)
        default:
            Text("Checking…").font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
        }
    }

    @ViewBuilder private var editor: some View {
        let valid = ClockerPinRule.isValid(pin)
        VStack(alignment: .leading, spacing: 6) {
            Text("New PIN").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            TextField(text: Binding(get: { pin }, set: { pin = String($0.filter(\.isNumber).prefix(4)) })) { Text(verbatim: "0000") }
                .keyboardType(.numberPad).focused($focused)
                .font(NV.Font.inter(28, .bold, relativeTo: .title)).monospacedDigit().kerning(6)
                .foregroundStyle(NV.Color.ink)
                .padding(.horizontal, 14).frame(minHeight: 56)
                .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).strokeBorder(focused ? NV.Color.teal : NV.Color.fieldEdge))
                .privacySensitive()
                .accessibilityIdentifier("signInHelp.pin.field")
            if pin.count == 4 && ClockerPinRule.isGuessable(pin) {
                Text("Anyone could guess that PIN. Choose another.").font(NV.Font.meta).foregroundStyle(NV.Color.amber)
            } else {
                Text("Four digits. We suggested one; you can change it.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
        }
        Button { focused = false; confirming = true } label: {
            CommandLabel(phase: store.working ? .busy : .idle) { Text("Save PIN") }
        }
        .buttonStyle(PrimaryButtonStyle(busy: store.working))
        .disabled(!valid || store.working)
        .accessibilityIdentifier("signInHelp.pin.save")
        .confirmation(Text("Save this PIN?"), isPresented: $confirming) {
            Button("Save PIN") { Task { await save() } }
            Button("Not now", role: .cancel) {}
        } message: {
            Text("\(name) is signed out of the Clocker and uses the new PIN from now on.")
        }
        Button("Cancel") { editing = false; pin = ""; problem = nil }
            .buttonStyle(QuietButtonStyle()).disabled(store.working)
    }

    private func saved(_ value: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Saved. Give \(name) this PIN in person.").font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
            Text(verbatim: value.map(String.init).joined(separator: " "))
                .font(NV.Font.inter(34, .bold, relativeTo: .largeTitle)).monospacedDigit().foregroundStyle(NV.Color.ink)
                .privacySensitive()
                .accessibilityLabel(Text(verbatim: value.map(String.init).joined(separator: ", ")))
                .accessibilityIdentifier("signInHelp.pin.shown")
            Text("This PIN is shown once.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            Button("Done") { shown = nil }
                .buttonStyle(QuietButtonStyle())
                .accessibilityIdentifier("signInHelp.pin.done")
        }
    }

    private func start() {
        problem = nil
        pin = ClockerPinRule.suggestion()
        editing = true
    }

    private func save() async {
        problem = nil
        let value = pin
        switch await store.setPin(value) {
        case .success(.done):
            editing = false; pin = ""
            // Shown only if the app is still in front: a reply that lands after it left isn't put back on screen.
            guard scenePhase == .active else { return }
            shown = value
            UIAccessibility.post(notification: .announcement, argument: String(localized: "PIN saved"))
        case .success(.changed):
            problem = .refused(String(localized: "Their PIN changed while you were here. Check it and try again."))
        case .success(.refused(let reason)):
            problem = .refused(reason == "pin_taken" ? String(localized: "Someone else already uses that PIN.")
                               : reason == "too_easy" ? String(localized: "Anyone could guess that PIN. Choose another.")
                               : String(localized: "That PIN can’t be used. Choose another."))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. The PIN wasn’t saved."))
        default:
            problem = .unconfirmed(String(localized: "We couldn’t confirm it was saved. Try again: it won’t be saved twice."))
        }
    }
}

/// A QR code for a link, drawn on the phone; nothing is sent anywhere to make it.
@MainActor enum QRImage {
    /// The screen redraws every second for the countdown; the code only changes with a new reset code.
    private static var last: (text: String, image: UIImage)?

    static func make(_ text: String) -> UIImage? {
        if let last, last.text == text { return last.image }
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)),
              let cg = CIContext().createCGImage(output, from: output.extent) else { return nil }
        let image = UIImage(cgImage: cg)
        last = (text, image)
        return image
    }

    /// Drops the drawn code with the reset code itself.
    static func forget() { last = nil }
}

/// A help card's lock mark, title and line. At accessibility sizes the mark sits above the text, as in CardRow, so the
/// text keeps the card's whole width.
private struct HelpHeader<Content: View>: View {
    @ViewBuilder var content: Content
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))) {
            NoteMark(tone: .info, glyph: "lock.duo")
            VStack(alignment: .leading, spacing: 2) { content }
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
