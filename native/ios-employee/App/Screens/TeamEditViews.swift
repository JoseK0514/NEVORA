import SwiftUI
import NevoraEmployeeKit

// MARK: - Shared choices

/// One location from the company's active ones: plain text when there's only one, a menu otherwise.
struct LocationChoice: View {
    let locations: [NamedItem]
    @Binding var selection: String
    var error: LocalizedStringKey?
    let identifier: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Location").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            if locations.count == 1 && selection == locations[0].id {
                Text(verbatim: locations[0].name).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                    .frame(minHeight: NV.target, alignment: .leading)
            } else {
                Menu {
                    Picker(selection: $selection) {
                        ForEach(locations) { Text(verbatim: $0.name).tag($0.id) }
                    } label: { Text("Location") }
                } label: {
                    HStack {
                        Text(verbatim: locations.first { $0.id == selection }?.name ?? String(localized: "Choose a location"))
                            .foregroundStyle(selection.isEmpty ? NV.Color.grey : NV.Color.ink)
                            .multilineTextAlignment(.leading)
                        Spacer()
                        Icon("caretDown", size: 14).foregroundStyle(NV.Color.grey)
                    }
                    .font(NV.Font.body)
                    .padding(.horizontal, 14).padding(.vertical, 10)
                    .frame(minHeight: NV.touch)
                    .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                        .strokeBorder(error != nil ? NV.Color.red : NV.Color.fieldEdge, lineWidth: error != nil ? 2 : 1))
                }
                .accessibilityLabel(Text("Location"))
                .accessibilityValue(Text(verbatim: locations.first { $0.id == selection }?.name ?? String(localized: "Choose a location")))
                .accessibilityIdentifier(identifier)
                if let error { Text(error).font(NV.Font.meta).foregroundStyle(NV.Color.red) }
            }
        }
    }
}

/// The company's active positions as checkboxes.
struct PositionChoice: View {
    let positions: [NamedItem]
    let isOn: (String) -> Bool
    let toggle: (String) -> Void
    let identifier: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Positions (optional)").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
            ForEach(positions) { position in
                let on = isOn(position.id)
                Button { toggle(position.id) } label: {
                    HStack(spacing: 10) {
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .fill(on ? NV.Color.tealFill : NV.Color.card)
                            .strokeBorder(on ? NV.Color.tealFill : NV.Color.fieldEdge, lineWidth: 1.5)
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
                .accessibilityIdentifier("\(identifier).\(position.id)")
            }
        }
    }
}

// MARK: - Edit

/// Editing someone's details and positions. Role and status stay as they are; the server checks the edit against the
/// version this sheet opened with, so it never overwrites a newer change.
struct EditPersonSheet: View {
    let store: TeamStore
    let person: PersonDetail
    let team: Team
    var focusEmail = false
    let saved: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft: PersonEdit
    @State private var opened: PersonEdit
    @State private var discarding = false
    @State private var fieldProblems: Set<PersonEdit.Field> = []
    @State private var problem: (tone: Tone, text: LocalizedStringKey)?
    @State private var refusals = 0
    @FocusState private var focus: PersonEdit.Field?

    init(store: TeamStore, person: PersonDetail, team: Team, focusEmail: Bool = false, saved: @escaping () -> Void) {
        self.store = store; self.person = person; self.team = team; self.focusEmail = focusEmail; self.saved = saved
        let edit = PersonEdit(person)
        _draft = State(initialValue: edit)
        _opened = State(initialValue: edit)
    }

    var body: some View {
        SheetScaffold(title: Text("Edit details"), close: { if draft != opened && !store.saving { discarding = true } else { store.discardDraft(); dismiss() } }) {
            VStack(alignment: .leading, spacing: 16) {
                field(.firstName, "First name", text: $draft.firstName, content: .givenName, caps: .words)
                field(.lastName, "Last name", text: $draft.lastName, content: .familyName, caps: .words)
                field(.phone, "Mobile phone", text: $draft.phone, content: .telephoneNumber, keyboard: .phonePad)
                if person.isSelf {
                    // Your own sign-in email changes on Profile, where NEVORA asks for your password first; this sheet
                    // sends it back unchanged.
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Email").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                        (draft.email.isEmpty ? Text("No email yet") : Text(verbatim: draft.email)).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        Text("Change your sign-in email on Profile.").font(NV.Font.meta).foregroundStyle(NV.Color.ink2)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("editPerson.emailFixed")
                } else {
                    VStack(alignment: .leading, spacing: 6) {
                        field(.email, "Email (optional)", text: $draft.email, content: .emailAddress, keyboard: .emailAddress, caps: .never)
                        Text("We send their sign-in invitation here.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    }
                }
                LocationChoice(locations: team.locations, selection: $draft.locationId,
                               error: fieldProblems.contains(.location) ? "Choose a location" : nil, identifier: "editPerson.location")
                if person.locationId == nil {
                    Text("Their location was closed. Choose an active one.").font(NV.Font.meta).foregroundStyle(NV.Color.amber)
                }
                if !team.positions.isEmpty {
                    PositionChoice(positions: team.positions, isOn: { draft.positionIds.contains($0) }, toggle: { id in
                        if draft.positionIds.contains(id) { draft.positionIds.remove(id) } else { draft.positionIds.insert(id) }
                    }, identifier: "editPerson.position")
                }
            }
            .card(padding: 18)
            if let problem { StatePanel(tone: problem.tone, title: Text(problem.text)).dropIn() }
            Button { Task { await save() } } label: {
                CommandLabel(phase: store.saving ? .busy : .idle) { Text("Save changes") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.saving))
            .disabled(store.saving || draft == opened)
            .accessibilityIdentifier("editPerson.submit")
            StillWorking(busy: store.saving)
        }
        .motion(Motion.arrive, value: problem.map { "\($0.text)" })
        .feedback(.refused, trigger: refusals)
        .discardGuard(dirty: draft != opened, busy: store.saving, asking: $discarding) { store.discardDraft(); dismiss() }
        .onAppear { focus = focusEmail && !person.isSelf ? .email : nil }
        .onChange(of: draft) { old, new in
            if old.firstName != new.firstName { fieldProblems.remove(.firstName) }
            if old.lastName != new.lastName { fieldProblems.remove(.lastName) }
            if old.phone != new.phone { fieldProblems.remove(.phone) }
            if old.email != new.email { fieldProblems.remove(.email) }
            if old.locationId != new.locationId { fieldProblems.remove(.location) }
        }
    }

    private func field(_ f: PersonEdit.Field, _ label: LocalizedStringKey, text: Binding<String>, content: UITextContentType? = nil,
                       keyboard: UIKeyboardType = .default, caps: TextInputAutocapitalization = .sentences) -> some View {
        FieldBox(label: label, error: fieldProblems.contains(f) ? Self.message(f) : nil) {
            TextField("", text: text)
                .textContentType(content)
                .keyboardType(keyboard)
                .textInputAutocapitalization(caps)
                .autocorrectionDisabled()
                .focused($focus, equals: f)
                // Your own record has no email field here, so the phone is its last field.
                .submitLabel(f == .email || (f == .phone && person.isSelf) ? .done : .next)
                .onSubmit { focus = f == .firstName ? .lastName : f == .lastName ? .phone : f == .phone && !person.isSelf ? .email : nil }
                .accessibilityLabel(Text(label))
                .accessibilityIdentifier("editPerson.\(f.rawValue)")
        }
    }

    static func message(_ f: PersonEdit.Field) -> LocalizedStringKey {
        switch f {
        case .firstName: "Enter their first name"
        case .lastName: "Enter their last name"
        case .phone: "Enter a 10-digit phone number"
        case .email: "Enter a valid email, or leave it empty"
        case .location: "Choose a location"
        }
    }

    private static func resource(_ f: PersonEdit.Field) -> String.LocalizationValue {
        switch f {
        case .firstName: "Enter their first name"
        case .lastName: "Enter their last name"
        case .phone: "Enter a 10-digit phone number"
        case .email: "Enter a valid email, or leave it empty"
        case .location: "Choose a location"
        }
    }

    private func save() async {
        focus = nil
        fieldProblems = draft.problems()
        if let first = PersonEdit.Field.allCases.first(where: fieldProblems.contains) {
            refuse(nil)
            focus = first == .location ? nil : first
            UIAccessibility.post(notification: .announcement, argument: String(localized: Self.resource(first)))
            return
        }
        problem = nil
        switch await store.edit(person.id, draft) {
        case .success(.saved):
            saved()
            dismiss()
        case .success(.changed):
            if let latest = store.person(person.id).value?.person { draft = PersonEdit(latest); opened = draft }
            refuse("These details changed while you were editing. The latest are shown; make your changes again.", tone: .info)
        case .success(.inUse):
            fieldProblems = [.email]
            refuse("That email already belongs to someone at your company.")
        case .success(.optionsChanged):
            await store.load()
            if store.team.value?.locations.contains(where: { $0.id == draft.locationId }) != true { draft.locationId = "" }
            refuse("A location or position changed. Check your choices and try again.")
        case .success(.invalid):
            refuse("NEVORA couldn’t accept these details. Check each one and try again.")
        case .success(.positionsNotSaved):
            refuse("Their details were saved, but the positions weren’t. Tap Save changes again.")
        case .success(.unknown):
            refuse("We couldn’t confirm the changes were saved. Tap Save changes again; nothing is saved twice.")
        case .failure(.offline):
            refuse("You’re offline. Nothing was saved.", tone: .info)
        case .failure(.denied), .failure(.roleUnsupported):
            refuse("Only the Owner can change these details.")
        case .failure:
            refuse("The changes weren’t saved. Try again in a moment.")
        }
    }

    private func refuse(_ message: LocalizedStringKey?, tone: Tone = .warning) {
        refusals += 1
        withMotion(Motion.arrive) { problem = message.map { (tone, $0) } }
        message?.announce()
    }
}

// MARK: - Status

/// Deactivating or reactivating someone, and what a deactivated person still has on the books. Deactivating signs
/// them out at once and keeps their history; it's the web's own command, asked once before it goes.
struct PersonStatusCard: View {
    let store: TeamStore
    let person: PersonDetail
    let team: Team?
    @State private var confirm = false
    @State private var locationId = ""
    @State private var result: (tone: Tone, text: LocalizedStringKey)?
    @State private var changed = 0

    var body: some View {
        let busy = store.changingStatus == person.id
        VStack(alignment: .leading, spacing: 0) {
            if !person.active {
                CardHeader(title: Text("Still to review")).transition(.inPlace)
                if person.followUp.isEmpty {
                    InsetNote(icon: "check", tone: .success, title: Text("Nothing left on the schedule"),
                              detail: Text("No future shifts, open time or corrections."))
                } else {
                    ForEach(Array(person.followUp.enumerated()), id: \.offset) { index, item in
                        if index > 0 { RowDivider() }
                        followUpRow(item).transition(.inPlace)
                    }
                }
                RowDivider()
            }
            CardHeader(title: Text("Account"))
            VStack(alignment: .leading, spacing: 12) {
                if let result { Notice(tone: result.tone, text: Text(result.text)).dropIn() }
                if person.active {
                    Text("Deactivating signs \(person.firstName) out right away and keeps their history. Their future shifts, open time and final pay still need a look.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                        .transition(.inPlace)
                    Button { confirm = true } label: {
                        CommandLabel(phase: busy ? .busy : .idle, tint: NV.Color.red) { Text("Deactivate \(person.firstName)") }
                    }
                    .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.45)))
                    .disabled(busy)
                    .accessibilityIdentifier("person.deactivate")
                    .confirmation(Text("Deactivate \(person.firstName)?"), isPresented: $confirm) {
                        Button("Deactivate", role: .destructive) { Task { await change(false) } }
                        Button("Keep active", role: .cancel) {}
                    } message: {
                        Text("They’re signed out right away. Their history stays. You still need to review future shifts, open time and final pay.")
                    }
                    .transition(.inPlace)
                } else if person.canChangeStatus {
                    if person.locationId == nil, let team {
                        LocationChoice(locations: team.locations, selection: $locationId, identifier: "person.reactivateLocation")
                            .transition(.inPlace)
                        Text(team.locations.isEmpty ? "An active location is needed before you can reactivate them." : "Their location was closed. Choose an active one first.")
                            .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                            .transition(.inPlace)
                    }
                    Text("They sign in again after this. Their history is kept.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                        .transition(.inPlace)
                    Button { Task { await change(true) } } label: {
                        CommandLabel(phase: busy ? .busy : .idle, tint: NV.Color.ink) { Text("Reactivate \(person.firstName)") }
                    }
                    .buttonStyle(SecondaryButtonStyle())
                    .disabled(busy || (person.locationId == nil && locationId.isEmpty))
                    .accessibilityIdentifier("person.reactivate")
                    .transition(.inPlace)
                } else {
                    Text("Reactivating a Manager isn’t available in the app yet.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                        .transition(.inPlace)
                }
            }
            .padding(.horizontal, NV.Space.inset).padding(.bottom, 16)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("person.status")
        .feedback(.done, trigger: changed)
        .motion(Motion.arrive, value: person.active)
    }

    private func followUpRow(_ item: FollowUpItem) -> some View {
        let day = Self.day(item.date)
        let title: Text = switch item.kind {
        case .shift: Text("Shift on \(day)")
        case .entry: Text("Open time from \(day)")
        case .correction: Text("Time correction for \(day)")
        }
        return HStack(alignment: .firstTextBaseline, spacing: 12) {
            Icon(item.kind == .shift ? "calendar" : item.kind == .entry ? "clock" : "fixTime", size: 18).foregroundStyle(NV.Color.amber)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }
            VStack(alignment: .leading, spacing: 2) {
                title.font(NV.Font.body).foregroundStyle(NV.Color.ink)
                if let location = item.location { Text(verbatim: location).font(NV.Font.meta).foregroundStyle(NV.Color.grey) }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }

    /// `YYYY-MM-DD` as the business day it names, never shifted by the phone's time zone.
    static func day(_ iso: String) -> String {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        guard parts.count == 3, let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) else { return iso }
        var style = Date.FormatStyle.dateTime.weekday(.abbreviated).month(.abbreviated).day()
        style.timeZone = calendar.timeZone
        return date.formatted(style)
    }

    private func change(_ active: Bool) async {
        result = nil
        switch await store.setActive(person.id, active, locationId: person.locationId == nil && active ? locationId : nil) {
        case .success(.done):
            changed += 1
            show(.success, active ? "\(person.firstName) is active again. They sign in again to start." : "\(person.firstName) is deactivated and signed out. Their history is kept.")
        case .success(.changed):
            show(.info, "Their details changed. Check them, then try again.")
        case .success(.needsLocation):
            show(.warning, "Choose an active location first.")
        case .success(.managerAccess):
            show(.warning, "Reactivating a Manager isn’t available in the app yet.")
        case .success(.invalid):
            show(.warning, active ? "They weren’t reactivated. Check their details and try again." : "They weren’t deactivated. Your company needs at least one active Owner.")
        case .success(.unknown):
            show(.warning, "We couldn’t confirm the change. Pull down to check before trying again.")
        case .failure(.offline):
            show(.info, "You’re offline. Nothing changed.")
        case .failure:
            show(.warning, "Nothing changed. Try again in a moment.")
        }
    }

    private func show(_ tone: Tone, _ text: LocalizedStringKey) {
        withMotion(Motion.arrive) { result = (tone, text) }
        text.announce()
    }
}
