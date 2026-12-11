import SwiftUI
import StoreKit
import NevoraEmployeeKit

/// The only Owner's way out (Phase 0B, Jose Dec 5, 2026; docs/native/company-closure-contract.md): make someone else
/// Owner and then delete the account, or close the company now or at the end of the paid period. Apple 5.1.1(v)
/// requires the whole path in the app, with a "now" option. The server decides every rule; this view only asks.
struct SoleOwnerExit: View {
    let status: WorkspaceClosureStatus
    let timeZone: String
    let reload: () async -> Void
    let transferred: (String) -> Void
    @State private var choice: Choice?
    enum Choice { case transfer, close }

    var body: some View {
        switch choice {
        case nil: chooser.transition(.inPlace)
        case .transfer?: OwnerTransferForm(status: status, back: back, transferred: transferred, reload: reload).transition(.inPlace)
        case .close?: CloseCompanyForm(status: status, timeZone: timeZone, back: back, reload: reload).transition(.inPlace)
        }
    }

    private func back() { withMotion(Motion.arrive) { choice = nil } }

    private var chooser: some View {
        VStack(alignment: .leading, spacing: 14) {
            InsetNote(icon: "info", title: Text("You’re the only Owner of \(status.company)"),
                      detail: Text("Before you delete your account, choose what happens to \(status.company).")).card(padding: 0)
            VStack(spacing: 0) {
                option(icon: "profile", title: Text("Make someone else Owner"),
                       detail: Text("\(status.company) keeps running. Then you delete your account."), id: "exit.transfer") { choice = .transfer }
                RowDivider(inset: NV.Space.inset + 48)
                option(icon: "prohibit", title: Text("Close \(status.company)"),
                       detail: Text("Everyone loses access, and your account is deleted too."), id: "exit.close") { choice = .close }
            }
            .card(padding: 0)
        }
    }

    private func option(icon: String, title: Text, detail: Text, id: String, action: @escaping () -> Void) -> some View {
        Button { withMotion(Motion.arrive) { action() } } label: {
            CardRow(leading: { RowGlyph(name: icon) }, title: title, detail: detail) {
                Icon("caretRight", size: 16).foregroundStyle(NV.Color.grey)
            }
        }
        .buttonStyle(BareButtonStyle())
        .accessibilityIdentifier(id)
    }
}

/// "Other choices": back to the two ways out, 44 pt tall.
private struct BackRow: View {
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) { Icon("caretLeft", size: 16); Text("Other choices") }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal).frame(minHeight: NV.target)
        }
        .accessibilityIdentifier("exit.back")
    }
}

/// The password again, with a show toggle, counted like sign-in by the server.
private struct PasswordAgain: View {
    @Binding var password: String
    let id: String
    @State private var visible = false
    var body: some View {
        FieldBox(label: "Enter your password to confirm") {
            HStack(spacing: 8) {
                Group { if visible { TextField("", text: $password) } else { SecureField("", text: $password) } }
                    .textContentType(.password).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done)
                    // The field itself is a 44 pt target, not just its 20 pt line of text (Codex Build 9 verification).
                    .frame(minHeight: NV.target).contentShape(Rectangle())
                    .accessibilityLabel(Text("Password")).accessibilityIdentifier(id)
                Button { visible.toggle() } label: {
                    Icon(visible ? "eyeSlash" : "eye", size: 20).foregroundStyle(NV.Color.grey).frame(width: NV.target, height: NV.target)
                }
                .accessibilityLabel(Text("Show password")).accessibilityValue(Text(visible ? "Shown" : "Hidden"))
            }
        }
    }
}

/// A row that picks one of several, with the selection drawn and read out.
private struct PickRow: View {
    let title: Text
    var detail: Text? = nil
    let selected: Bool
    let id: String
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            CardRow(leading: {
                ZStack {
                    Circle().strokeBorder(selected ? NV.Color.teal : NV.Color.line, lineWidth: 2).frame(width: 22, height: 22)
                    if selected { Circle().fill(NV.Color.teal).frame(width: 12, height: 12) }
                }
                .frame(width: 36, height: 36)
            }, title: title, detail: detail) { EmptyView() }
        }
        .buttonStyle(BareButtonStyle())
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier(id)
        .feedback(.selection, trigger: selected) { _, now in now }
    }
}

struct OwnerTransferForm: View {
    let status: WorkspaceClosureStatus
    let back: () -> Void
    let transferred: (String) -> Void
    let reload: () async -> Void
    @Environment(AppModel.self) private var app
    @State private var picked: OwnerCandidate?
    @State private var password = ""
    @State private var confirming = false
    @State private var working = false
    @State private var problem: String?
    @State private var operation = UUID()

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            BackRow(action: back)
            if status.candidates.isEmpty {
                StatePanel(tone: .info, title: Text("Nobody can take over yet"),
                           message: Text("A person needs an active account with their own password before they can become Owner. Add someone in Team, or close \(status.company)."))
            } else {
                VStack(spacing: 0) {
                    CardHeader(title: Text("Who becomes Owner"))
                    ForEach(Array(status.candidates.enumerated()), id: \.element.id) { index, person in
                        if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                        PickRow(title: Text(verbatim: person.name), detail: Text(role(person.role)), selected: picked == person,
                                id: "transfer.person.\(person.id)") { picked = person; operation = UUID() }
                    }
                    Spacer().frame(height: 6)
                }
                .card(padding: 0)
                VStack(alignment: .leading, spacing: 16) {
                    Notice(icon: "info", text: Text("They get full access to \(status.company), including the team and billing. You stay an Owner until you delete your account."))
                    PasswordAgain(password: $password, id: "transfer.password")
                    Button { problem = nil; confirming = true } label: {
                        CommandLabel(phase: working ? .busy : .idle) {
                            if let picked { Text("Make \(picked.firstName) Owner") } else { Text("Choose a person") }
                        }
                    }
                    .buttonStyle(PrimaryButtonStyle(busy: working))
                    .disabled(working || picked == nil || password.isEmpty)
                    .accessibilityIdentifier("transfer.submit")
                    StillWorking(busy: working)
                }
                .card(padding: 18)
            }
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        }
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .confirmation(Text("Make \(picked?.name ?? "") an Owner?"), isPresented: $confirming) {
            Button("Make Owner") { Task { await submit() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("They’ll have full access to \(status.company).")
        }
    }

    private func role(_ role: String) -> LocalizedStringKey {
        switch role { case "MANAGER": "Manager"; case "LEAD": "Lead"; default: "Employee" }
    }

    private func submit() async {
        guard let picked else { return }
        working = true
        defer { working = false }
        do {
            switch try await app.client.makeOwner(picked, password: password, operationId: operation) {
            case .done:
                password = ""
                transferred(picked.name)
                await reload()
            case .wrongPassword: show(String(localized: "That password isn’t right."))
            case .busy: show(String(localized: "Too many attempts. Try again in 15 minutes."))
            case .changed:
                show(String(localized: "Their details changed. Choose them again."))
                self.picked = nil; operation = UUID()
                await reload()
            case .notEligible:
                show(String(localized: "\(picked.name) can’t become Owner right now."))
                self.picked = nil; operation = UUID()
                await reload()
            case .unknown: show(String(localized: "We couldn’t confirm the change. Try again: it won’t happen twice."))
            }
        } catch let error as APIError {
            app.handle(error)
            show(error == .offline ? String(localized: "You’re offline. Nothing changed.") : String(localized: "We couldn’t confirm the change. Try again: it won’t happen twice."))
        } catch {
            show(String(localized: "We couldn’t confirm the change. Try again: it won’t happen twice."))
        }
    }

    private func show(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

struct CloseCompanyForm: View {
    let status: WorkspaceClosureStatus
    let timeZone: String
    let back: () -> Void
    let reload: () async -> Void
    @Environment(AppModel.self) private var app
    @State private var mode: ClosureMode = .now
    @State private var managing = false
    @State private var password = ""
    @State private var confirming = false
    @State private var working = false
    @State private var problem: String?
    @State private var operation = UUID()

    private var company: String { status.company }
    private var periodEnd: Date? { status.billing?.periodEnd }
    private var day: String { periodEnd.map { Format.instantFullDay($0, timeZone: timeZone) } ?? "" }
    private var later: Bool { mode == .periodEnd && periodEnd != nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            BackRow(action: back)
            if let billing = status.billing {
                VStack(spacing: 0) {
                    CardHeader(title: Text("When"))
                    PickRow(title: Text("Now"), detail: nowDetail(billing.source), selected: mode == .now, id: "close.now") { pick(.now) }
                    if periodEnd != nil {
                        RowDivider(inset: NV.Space.inset + 48)
                        PickRow(title: Text("On \(day)"), detail: laterDetail(billing.source), selected: mode == .periodEnd, id: "close.later") { pick(.periodEnd) }
                    }
                    Spacer().frame(height: 6)
                }
                .card(padding: 0)
                if billing.source == .apple { appStore }
                happens
                VStack(alignment: .leading, spacing: 16) {
                    PasswordAgain(password: $password, id: "close.password")
                    Button { problem = nil; confirming = true } label: {
                        CommandLabel(phase: working ? .busy : .idle, tint: .white) {
                            if later { Text("Close \(company) on \(day)") } else { Text("Close \(company) now") }
                        }
                    }
                    .buttonStyle(DangerButtonStyle(busy: working))
                    .disabled(working || password.isEmpty)
                    .accessibilityIdentifier("close.submit")
                    StillWorking(busy: working)
                }
                .card(padding: 18)
            } else {
                StatePanel(tone: .warning, title: Text("We couldn’t check your billing"),
                           message: Text("Closing needs it, so nothing can change yet."), actionTitle: "Try again") { await reload() }
            }
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        }
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
        .feedback(.weighty, trigger: confirming) { _, now in now }
        .confirmation(Text("Close \(company)?"), isPresented: $confirming) {
            Button(role: .destructive) { Task { await submit() } } label: { later ? Text("Close on \(day)") : Text("Close now") }
            Button("Keep \(company) open", role: .cancel) {}
        } message: {
            if later { Text("On \(day), everyone is signed out and can’t sign in again. You can keep \(company) open until then.") }
            else { Text("Everyone is signed out right away and can’t sign in again. This can’t be undone.") }
        }
    }

    /// NEVORA can't cancel an App Store subscription, so the Owner does it here before or after closing.
    private var appStore: some View {
        VStack(alignment: .leading, spacing: 12) {
            Note(tone: .warning, title: Text("Cancel your App Store subscription"),
                 detail: Text("Apple bills it, so closing \(company) doesn’t stop it. Cancel it here or in iPhone Settings, under your name, then Subscriptions."))
            Button { managing = true } label: { Text("Manage subscription") }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityIdentifier("close.manageSubscription")
        }
        .card(padding: 18)
        .manageSubscriptionsSheet(isPresented: $managing)
    }

    private func pick(_ new: ClosureMode) { if mode != new { mode = new; operation = UUID() } }

    private func nowDetail(_ source: ClosureBilling.Source) -> Text {
        switch source {
        case .stripe: Text("Your subscription ends today. Unused days aren’t refunded.")
        case .apple: Text("NEVORA closes today. Cancel your App Store subscription too, or it keeps renewing.")
        case .trial: Text("Your free trial ends today. Nothing is charged.")
        case .none: Text("There’s no subscription to cancel.")
        }
    }

    private func laterDetail(_ source: ClosureBilling.Source) -> Text {
        switch source {
        case .trial: Text("When your free trial ends. Nothing is charged.")
        case .apple: Text("When your paid period ends. Cancel your App Store subscription so it doesn’t renew.")
        default: Text("When your paid period ends. It won’t renew.")
        }
    }

    private var happens: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("What happens"))
            if later {
                point("calendar", Text("Until \(day), everything works as usual. You can keep \(company) open until then."))
                RowDivider(inset: NV.Space.inset + 48)
            }
            point("signOut", Text("Everyone at \(company) is signed out and can’t sign in again."))
            RowDivider(inset: NV.Space.inset + 48)
            point("mail", Text("Each person with an email on file gets a notice from NEVORA."))
            RowDivider(inset: NV.Space.inset + 48)
            point("lock", Text("Attendance and pay records are kept for the periods the law requires, then deleted."))
            RowDivider(inset: NV.Space.inset + 48)
            point("trash", Text("Your own account is deleted too."))
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
    }

    private func point(_ icon: String, _ text: Text) -> some View {
        HStack(alignment: .top, spacing: 14) {
            RowGlyph(name: icon)
            text.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true).padding(.top, 6)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
        .accessibilityElement(children: .combine)
    }

    private func submit() async {
        working = true
        defer { working = false }
        switch await app.closeCompany(later ? .periodEnd : .now, password: password, operationId: operation) {
        case .closed: password = "" // The app is now on sign-in with both references.
        case .scheduled:
            password = ""
            await reload()
        case .wrongPassword: show(String(localized: "That password isn’t right."))
        case .busy: show(String(localized: "Too many attempts. Try again in 15 minutes."))
        case .refused(let reason):
            operation = UUID()
            switch reason {
            case "other_owners": show(String(localized: "\(company) has another Owner now, so you can delete your own account."))
            case "no_period": show(String(localized: "There’s no paid period to wait for. Close now instead."))
            default: show(String(localized: "\(company) already has a closing date."))
            }
            await reload()
        case .billingUnavailable: show(String(localized: "We couldn’t reach billing, so nothing changed. Try again in a moment."))
        case .unknown: show(String(localized: "We couldn’t confirm it. Try again: it won’t happen twice."))
        }
    }

    private func show(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}

/// A closure waiting for its date: when, the reference, and the undo.
struct ScheduledClosureCard: View {
    let company: String
    let closure: WorkspaceClosure
    let timeZone: String
    let reload: () async -> Void
    let kept: () -> Void
    @Environment(AppModel.self) private var app
    @State private var working = false
    @State private var problem: String?
    @State private var operation = UUID()

    var body: some View {
        let day = Format.instantFullDay(closure.closesAt, timeZone: timeZone)
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 12) {
                Note(tone: .warning, glyph: "calendar", title: Text("\(company) closes on \(day)"),
                     detail: Text("Everything works until then. After that, everyone is signed out and your account is deleted. Reference \(closure.reference)"))
                Button { Task { await keep() } } label: {
                    CommandLabel(phase: working ? .busy : .idle) { Text("Keep \(company) open") }
                }
                .buttonStyle(SecondaryButtonStyle())
                .disabled(working)
                .accessibilityIdentifier("closure.keep")
            }
            .card(padding: 18)
            if let problem { StatePanel(tone: .warning, title: Text(verbatim: problem)).dropIn() }
        }
        .motion(Motion.arrive, value: problem)
        .feedback(.refused, trigger: problem) { _, now in now != nil }
    }

    private func keep() async {
        working = true
        defer { working = false }
        do {
            switch try await app.client.keepWorkspaceOpen(operationId: operation) {
            case .kept: kept(); await reload()
            case .refused(let reason) where reason == "too_late": show(String(localized: "The closing date has passed, so \(company) can’t stay open."))
            case .refused: await reload()
            case .billingUnavailable: show(String(localized: "We couldn’t reach billing, so nothing changed. Try again in a moment."))
            case .unknown: show(String(localized: "We couldn’t confirm it. Try again: it won’t happen twice."))
            }
        } catch let error as APIError {
            app.handle(error)
            show(error == .offline ? String(localized: "You’re offline. Nothing changed.") : String(localized: "We couldn’t confirm it. Try again: it won’t happen twice."))
        } catch {
            show(String(localized: "We couldn’t confirm it. Try again: it won’t happen twice."))
        }
    }

    private func show(_ message: String) {
        withMotion(Motion.arrive) { problem = message }
        UIAccessibility.post(notification: .announcement, argument: message)
    }
}
