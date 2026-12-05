import SwiftUI
import NevoraEmployeeKit

/// Where the Owner goes inside Team.
enum TeamRoute: Hashable {
    /// The roster; `adding` opens the add form as the screen appears (the first-step card).
    case roster(adding: Bool)
    case person(String)
}

/// The Owner's Team: everyone at the company, then the people no longer active, and Add person. Each person opens to
/// their details and sign-in invitation.
struct TeamView: View {
    let store: TeamStore
    var startAdding = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var adding = false
    @State private var opened = false
    @State private var newPerson: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let team = store.team.value {
                    if let error = store.team.error {
                        StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                                   title: Text(error == .offline ? "You’re offline." : "Team didn’t refresh."),
                                   message: Text("You’re seeing what loaded earlier."), actionTitle: "Try again") { await store.load() }
                    }
                    addButton(team).arrive(0)
                    roster(team)
                } else if let error = store.team.error {
                    StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                               title: Text(error == .offline ? "You’re offline." : "Team didn’t load."),
                               message: Text(error == .offline ? "Connect to see your team." : "Try again in a moment."),
                               actionTitle: "Try again") { await store.load() }
                } else {
                    RowsSkeleton(rows: 4)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Team"))
        .navigationBarTitleDisplayMode(typeSize.isAccessibilitySize ? .inline : .large)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await store.load() }
        .task {
            if store.team.value == nil { await store.load() }
            if startAdding && !opened, store.team.value?.locations.isEmpty == false { opened = true; adding = true }
        }
        .sheet(isPresented: $adding, onDismiss: { store.discardDraft() }) {
            if let team = store.team.value { AddPersonSheet(store: store, team: team) { newPerson = $0 } }
        }
        .navigationDestination(item: $newPerson) { PersonView(store: store, id: $0) }
    }

    @ViewBuilder private func addButton(_ team: Team) -> some View {
        if team.locations.isEmpty {
            Notice(tone: .warning, text: Text("Your company has no active location, so no one can be added yet."))
        } else {
            Button { adding = true } label: {
                HStack(spacing: 8) { Icon("plus", size: 18); Text("Add person") }
            }
            .buttonStyle(PrimaryButtonStyle())
            .accessibilityIdentifier("team.add")
        }
    }

    @ViewBuilder private func roster(_ team: Team) -> some View {
        let active = team.people.filter(\.active), former = team.people.filter { !$0.active }
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("People")) { CountPill(count: active.count) }
            if active.count <= 1 {
                Text("No one else yet. Add the people who work for you, and they sign in here with their own Employee ID.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, active.isEmpty ? 16 : 6)
                    .accessibilityIdentifier("team.empty")
            }
            rows(active)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("team.people")
        .arrive(1)
        if !former.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("No longer active")) { CountPill(count: former.count) }
                rows(former)
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("team.former")
            .arrive(2)
        }
    }

    private func rows(_ people: [TeamMember]) -> some View {
        ForEach(Array(people.enumerated()), id: \.element.id) { index, member in
            if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
            NavigationLink(value: TeamRoute.person(member.id)) {
                CardRow(leading: { Initials(first: member.firstName, last: member.lastName, muted: !member.active) },
                        title: Text(verbatim: member.fullName),
                        detail: Text(verbatim: Dotted.join([TeamText.role(member.role), String(localized: "ID \(member.id)"), member.locationName])),
                        trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("team.person.\(member.id)")
        }
    }
}

/// A person's initials in a quiet circle, the size of a row glyph.
struct Initials: View {
    let first: String
    let last: String
    var muted = false
    var body: some View {
        Text(verbatim: "\(first.prefix(1))\(last.prefix(1))".uppercased())
            .font(NV.Font.inter(14, .semibold, relativeTo: .subheadline))
            .foregroundStyle(muted ? NV.Color.grey : NV.Color.teal)
            .frame(width: 36, height: 36)
            .background(Circle().fill(muted ? NV.Color.quiet : NV.Color.teal.opacity(0.1)))
            .accessibilityHidden(true)
    }
}

enum TeamText {
    static func role(_ role: EmployeeRole) -> String {
        switch role {
        case .owner: String(localized: "Owner")
        case .manager: String(localized: "Manager")
        case .lead: String(localized: "Lead")
        case .employee: String(localized: "Employee")
        }
    }
}

// MARK: - Add person

/// Adding a person from the phone. They join as an Employee at one location; the server checks every value again and
/// keeps Employee IDs and emails unique. Sending the same details twice replays the first request.
struct AddPersonSheet: View {
    let store: TeamStore
    let team: Team
    let added: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft = NewPerson()
    @State private var fieldProblems: Set<NewPerson.Field> = []
    @State private var problem: LocalizedStringKey?
    @State private var refusals = 0
    @FocusState private var focus: NewPerson.Field?

    var body: some View {
        SheetScaffold(title: Text("Add a person"), close: { dismiss() }) {
            VStack(alignment: .leading, spacing: 16) {
                field(.firstName, "First name", text: $draft.firstName, content: .givenName, caps: .words)
                field(.lastName, "Last name", text: $draft.lastName, content: .familyName, caps: .words)
                field(.phone, "Mobile phone", text: $draft.phone, content: .telephoneNumber, keyboard: .phonePad)
                VStack(alignment: .leading, spacing: 6) {
                    field(.email, "Email (optional)", text: $draft.email, content: .emailAddress, keyboard: .emailAddress, caps: .never)
                    Text("We send their sign-in invitation here.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
                VStack(alignment: .leading, spacing: 6) {
                    field(.id, "Employee ID", text: $draft.id, caps: .characters)
                    Text("They sign in with this. Letters and numbers, no spaces.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
                location
                if !team.positions.isEmpty { positions }
            }
            .card(padding: 18)
            Notice(tone: .info, icon: "profile", text: Text("They join as an Employee and use this app with their own Employee ID."))
            if let problem { StatePanel(tone: .warning, title: Text(problem)).dropIn() }
            Button { Task { await add() } } label: {
                CommandLabel(phase: store.adding ? .busy : .idle) { Text("Add person") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.adding))
            .disabled(store.adding)
            .accessibilityIdentifier("addPerson.submit")
        }
        .animation(Motion.arrive, value: problem.map { "\($0)" })
        .sensoryFeedback(.warning, trigger: refusals)
        .interactiveDismissDisabled(store.adding)
        .onAppear {
            if draft.id.isEmpty { draft.id = team.suggestedId ?? "" }
            if draft.locationId.isEmpty, team.locations.count == 1 { draft.locationId = team.locations[0].id }
            focus = .firstName
        }
        .onChange(of: draft) { old, new in
            for f in NewPerson.Field.allCases where changed(f, old, new) { fieldProblems.remove(f) }
        }
    }

    private func changed(_ field: NewPerson.Field, _ a: NewPerson, _ b: NewPerson) -> Bool {
        switch field {
        case .id: a.id != b.id
        case .firstName: a.firstName != b.firstName
        case .lastName: a.lastName != b.lastName
        case .phone: a.phone != b.phone
        case .email: a.email != b.email
        case .location: a.locationId != b.locationId
        }
    }

    private func field(_ f: NewPerson.Field, _ label: LocalizedStringKey, text: Binding<String>, content: UITextContentType? = nil,
                       keyboard: UIKeyboardType = .default, caps: TextInputAutocapitalization = .sentences) -> some View {
        FieldBox(label: label, error: fieldProblems.contains(f) ? Self.message(f) : nil) {
            TextField("", text: text)
                .textContentType(content)
                .keyboardType(keyboard)
                .textInputAutocapitalization(caps)
                .autocorrectionDisabled()
                .focused($focus, equals: f)
                .submitLabel(.next)
                .onSubmit { focus = next(after: f) }
                .accessibilityLabel(Text(label))
                .accessibilityIdentifier("addPerson.\(f.rawValue)")
        }
    }

    private func next(after f: NewPerson.Field) -> NewPerson.Field? {
        switch f { case .firstName: .lastName; case .lastName: .phone; case .phone: .email; case .email: .id; default: nil }
    }

    static func message(_ f: NewPerson.Field) -> LocalizedStringKey {
        switch f {
        case .firstName: "Enter their first name"
        case .lastName: "Enter their last name"
        case .phone: "Enter a 10-digit phone number"
        case .email: "Enter a valid email, or leave it empty"
        case .id: "Enter an Employee ID without spaces"
        case .location: "Choose a location"
        }
    }

    @ViewBuilder private var location: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Location").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            if team.locations.count == 1 {
                Text(verbatim: team.locations[0].name).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                    .frame(minHeight: NV.target, alignment: .leading)
            } else {
                Menu {
                    Picker(selection: $draft.locationId) {
                        ForEach(team.locations) { Text(verbatim: $0.name).tag($0.id) }
                    } label: { Text("Location") }
                } label: {
                    HStack {
                        Text(verbatim: team.locations.first { $0.id == draft.locationId }?.name ?? String(localized: "Choose a location"))
                            .foregroundStyle(draft.locationId.isEmpty ? NV.Color.grey : NV.Color.ink)
                        Spacer()
                        Icon("caretDown", size: 14).foregroundStyle(NV.Color.grey)
                    }
                    .font(NV.Font.body)
                    .padding(.horizontal, 14)
                    .frame(minHeight: NV.touch)
                    .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                        .strokeBorder(fieldProblems.contains(.location) ? NV.Color.red : NV.Color.fieldEdge, lineWidth: fieldProblems.contains(.location) ? 2 : 1))
                }
                .accessibilityLabel(Text("Location"))
                .accessibilityIdentifier("addPerson.location")
                if fieldProblems.contains(.location) { Text(Self.message(.location)).font(NV.Font.meta).foregroundStyle(NV.Color.red) }
            }
        }
    }

    private var positions: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Positions (optional)").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            ForEach(team.positions) { position in
                let on = draft.positionIds.contains(position.id)
                Button {
                    if on { draft.positionIds.removeAll { $0 == position.id } } else { draft.positionIds.append(position.id) }
                } label: {
                    HStack(spacing: 10) {
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .fill(on ? NV.Color.teal : NV.Color.card)
                            .strokeBorder(on ? NV.Color.teal : NV.Color.fieldEdge, lineWidth: 1.5)
                            .overlay { if on { Icon("check", size: 12).foregroundStyle(.white) } }
                            .frame(width: 22, height: 22)
                            .accessibilityHidden(true)
                        Text(verbatim: position.name).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        Spacer()
                    }
                    .frame(minHeight: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier("addPerson.position.\(position.id)")
            }
        }
    }

    private func add() async {
        focus = nil
        fieldProblems = draft.problems()
        if let first = NewPerson.Field.allCases.first(where: fieldProblems.contains) {
            refuse(nil)
            focus = first == .location ? nil : first
            UIAccessibility.post(notification: .announcement, argument: String(localized: Self.resource(first)))
            return
        }
        problem = nil
        switch await store.add(draft) {
        case .success(.added(let id)):
            dismiss()
            added(id)
        case .success(.inUse):
            fieldProblems = [.id]
            if !draft.email.trimmingCharacters(in: .whitespaces).isEmpty { fieldProblems.insert(.email) }
            refuse("That Employee ID or email already belongs to someone at your company.")
        case .success(.optionsChanged):
            await store.load()
            draft.locationId = store.team.value?.locations.contains { $0.id == draft.locationId } == true ? draft.locationId : ""
            refuse("A location or position changed. Check your choices and try again.")
        case .success(.invalid):
            refuse("NEVORA couldn’t accept these details. Check each one and try again.")
        case .success(.unknown):
            refuse("We couldn’t confirm they were added. Tap Add person again; they won’t be added twice.")
        case .failure(.offline):
            refuse("You’re offline. They weren’t added.")
        case .failure(.denied), .failure(.roleUnsupported):
            refuse("Only the Owner can add people.")
        case .failure:
            refuse("They weren’t added. Try again in a moment.")
        }
    }

    private static func resource(_ f: NewPerson.Field) -> String.LocalizationValue {
        switch f {
        case .firstName: "Enter their first name"
        case .lastName: "Enter their last name"
        case .phone: "Enter a 10-digit phone number"
        case .email: "Enter a valid email, or leave it empty"
        case .id: "Enter an Employee ID without spaces"
        case .location: "Choose a location"
        }
    }

    private func refuse(_ message: LocalizedStringKey?) {
        refusals += 1
        withAnimation(Motion.arrive) { problem = message }
        if message != nil { UIAccessibility.post(notification: .announcement, argument: nil) }
    }
}

// MARK: - Person

/// One person: their details, then their sign-in invitation. The Owner sends it from here; the person opens the email
/// on their phone and finishes in this app with Set up your account.
struct PersonView: View {
    let store: TeamStore
    let id: String
    @State private var result: (tone: Tone, text: LocalizedStringKey)?
    @State private var confirmCancel = false
    @State private var sent = 0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                let read = store.person(id)
                if let detail = read.value {
                    header(detail.person).arrive(0)
                    if let error = read.error {
                        StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                                   title: Text(error == .offline ? "You’re offline." : "This didn’t refresh."),
                                   message: Text("You’re seeing what loaded earlier."), actionTitle: "Try again") { await store.loadPerson(id) }
                    }
                    invitation(detail).arrive(1)
                    details(detail.person).arrive(2)
                } else if let error = read.error {
                    StatePanel(tone: error == .offline ? .info : .warning, icon: error == .offline ? "offline" : nil,
                               title: Text(error == .notFound ? "This person isn’t at your company." : error == .offline ? "You’re offline." : "This didn’t load."),
                               message: error == .notFound ? nil : Text("Try again in a moment."),
                               actionTitle: error == .notFound ? nil : "Try again") { await store.loadPerson(id) }
                } else {
                    RowsSkeleton(rows: 4)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text(verbatim: store.person(id).value?.person.fullName ?? ""))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await store.loadPerson(id) }
        .sensoryFeedback(.success, trigger: sent)
        .task { await store.loadPerson(id) }
    }

    private func header(_ person: PersonDetail) -> some View {
        HStack(spacing: 14) {
            Initials(first: person.firstName, last: person.lastName, muted: !person.active).scaleEffect(1.3).frame(width: 48, height: 48)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: person.fullName).font(NV.Font.title).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                Text(verbatim: Dotted.join([TeamText.role(person.role), person.active ? nil : String(localized: "Not active")]))
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
            }
        }
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
    }

    private func details(_ person: PersonDetail) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Details"))
            line("Employee ID", Text(verbatim: person.id))
            if let location = person.locationName { RowDivider(); line("Location", Text(verbatim: location)) }
            if !person.positions.isEmpty { RowDivider(); line("Positions", Text(verbatim: ListFormatter.localizedString(byJoining: person.positions))) }
            if let phone = person.phone, !phone.isEmpty { RowDivider(); line("Phone", Text(verbatim: MoreView.phone(phone))) }
            if let email = person.email { RowDivider(); line("Email", Text(verbatim: email)) }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityIdentifier("person.details")
    }

    private func line(_ label: LocalizedStringKey, _ value: Text) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            value.font(NV.Font.body).foregroundStyle(NV.Color.ink).textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private func invitation(_ detail: TeamPerson) -> some View {
        let status = detail.invitation
        let busy = store.inviting == id
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Sign-in invitation"))
            Group {
                if !status.ready {
                    InsetNote(icon: "warning", tone: .warning, title: Text("We couldn’t read the invitation."), detail: Text("Pull down to try again."))
                } else {
                    switch status.eligibility {
                    case .alreadyActivated?:
                        InsetNote(icon: "check", tone: .success, title: Text("Account set up"),
                                  detail: Text("They sign in with Employee ID \(detail.person.id)."))
                    case .noEmail?:
                        InsetNote(icon: "mail", title: Text("No email on file"), detail: Text("An invitation goes to their email, so they need one first."))
                    case .inactive?:
                        InsetNote(icon: "prohibit", title: Text("Not active"), detail: Text("People who aren’t active can’t get an invitation."))
                    case .selfIssueDenied?:
                        InsetNote(icon: "profile", title: Text("This is your account"), detail: Text("You’re already signed in."))
                    case .invitable?, nil:
                        invitable(status, person: detail.person)
                    }
                }
            }
            if let result { Notice(tone: result.tone, text: Text(result.text)).padding(.horizontal, NV.Space.inset).dropIn() }
            if status.ready && status.eligibility == .invitable {
                VStack(spacing: 4) {
                    if status.canSend && status.deliveryAvailable {
                        // Once an invitation is out, sending again is the quiet way on; it leads when the email failed.
                        let resend = status.current?.isOpen == true
                        Button { Task { await send() } } label: {
                            CommandLabel(phase: busy ? .busy : .idle, tint: resend && !status.deliveryFailed ? NV.Color.ink : .white) {
                                Text(resend ? "Send again" : "Send invitation")
                            }
                        }
                        .inviteStyle(primary: !resend || status.deliveryFailed, busy: busy)
                        .disabled(busy)
                        .accessibilityIdentifier("person.invite")
                    }
                    if status.canCancel {
                        Button("Cancel invitation", role: .destructive) { confirmCancel = true }
                            .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.red)
                            .frame(maxWidth: .infinity, minHeight: NV.target)
                            .disabled(busy)
                            .accessibilityIdentifier("person.cancelInvite")
                            .confirmationDialog("Cancel the invitation?", isPresented: $confirmCancel, titleVisibility: .visible) {
                                Button("Cancel invitation", role: .destructive) { Task { await cancel() } }
                                Button("Keep it", role: .cancel) {}
                            } message: { Text("The link in the email stops working. You can send a new one later.") }
                    }
                }
                .padding(.horizontal, NV.Space.inset).padding(.top, 4)
            }
            Spacer().frame(height: 14)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("person.invitation")
        .animation(Motion.arrive, value: status)
    }

    @ViewBuilder private func invitable(_ status: InvitationStatus, person: PersonDetail) -> some View {
        let email = status.emailMasked ?? person.email ?? ""
        if let current = status.current, current.isOpen {
            if status.deliveryFailed {
                InsetNote(icon: "warning", tone: .warning, title: Text("The email didn’t go out"),
                          detail: Text("Send it again. If it keeps failing, check the address \(email)."))
            } else {
                InsetNote(icon: "mail", tone: .success, title: Text("Invitation sent to \(email)"),
                          detail: Text("The link works until \(current.expiresAt.formatted(.dateTime.month(.abbreviated).day().hour().minute())). They open it on their phone and choose Set up your account in NEVORA."))
            }
        } else if let current = status.current, current.state == "REVOKED" || current.state == "EXPIRED" || current.state == "INVALIDATED" {
            InsetNote(icon: "mail", title: current.state == "EXPIRED" ? Text("The invitation expired") : Text("The invitation was canceled"),
                      detail: status.deliveryAvailable ? Text("Its link no longer works. Send a new one to \(email).") : Text("Its link no longer works."))
        } else if !status.deliveryAvailable {
            InsetNote(icon: "mail", tone: .warning, title: Text("Email isn’t ready yet"),
                      detail: Text("NEVORA can’t send invitations for your company right now. Try again later."))
        } else {
            InsetNote(icon: "mail", title: Text("Not invited yet"),
                      detail: Text("We email a link to \(email). They choose a password in this app and see their Employee ID."))
        }
    }

    private func send() async {
        result = nil
        switch await store.sendInvitation(to: id) {
        case .success(.sent(_, true)):
            sent += 1
            show(.success, "Invitation sent.")
        case .success(.sent(_, false)):
            show(.warning, "The invitation is ready, but we couldn’t confirm the email went out. Send it again in a moment.")
        case .success(.canceled):
            show(.info, "Invitation canceled.")
        case .success(.limited(let seconds)):
            show(.warning, seconds >= 120 ? "Too many invitations for now. Try again in \(seconds / 60) minutes." : "Too many invitations for now. Try again in a minute.")
        case .success(.changed):
            show(.info, "Their details changed. Check them, then send again.")
        case .success(.emailUnavailable):
            show(.warning, "NEVORA can’t send invitations for your company right now. Try again later.")
        case .success(.unknown):
            show(.warning, "We couldn’t confirm it was sent. Pull down to check before sending again.")
        case .failure(.offline):
            show(.info, "You’re offline. Nothing was sent.")
        case .failure:
            show(.warning, "The invitation didn’t go out. Try again in a moment.")
        }
    }

    private func cancel() async {
        result = nil
        switch await store.cancelInvitation(of: id) {
        case .success(.canceled), .success(.sent):
            show(.info, "Invitation canceled. The link no longer works.")
        case .success(.changed):
            show(.info, "The invitation changed. Check it, then try again.")
        case .success(.limited):
            show(.warning, "Too many changes for now. Try again in a minute.")
        case .success(.unknown):
            show(.warning, "We couldn’t confirm it was canceled. Pull down to check.")
        case .success(.emailUnavailable), .failure:
            show(.warning, "The invitation wasn’t canceled. Try again in a moment.")
        }
    }

    private func show(_ tone: Tone, _ text: LocalizedStringKey) {
        withAnimation(Motion.arrive) { result = (tone, text) }
        UIAccessibility.post(notification: .announcement, argument: nil)
    }
}

extension View {
    /// Send invitation leads; Send again follows an invitation already out, on the white surface.
    @ViewBuilder func inviteStyle(primary: Bool, busy: Bool) -> some View {
        if primary { buttonStyle(PrimaryButtonStyle(busy: busy)) } else { buttonStyle(SecondaryButtonStyle()) }
    }
}
