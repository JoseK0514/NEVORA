import Contacts
import ContactsUI
import SwiftUI
import NevoraEmployeeKit

/// Team > Add person > Add several at once (Dec 10, 2026): up to 50 people from Contacts or a pasted list. NEVORA
/// checks the whole list first (the web's roster import), the Owner fixes what it names, then everyone is added
/// together or no one is. They join as Employees at one location, each with the next Employee ID.
struct RosterSheet: View {
    let team: Team
    /// How many were added, for the Team tab's notice.
    let added: (Int) -> Void
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var store: RosterStore?
    @State private var locationId = ""
    @State private var pasting = false
    @State private var editing: RosterEntry?
    @State private var problem: Problem?
    @State private var note: String?
    @State private var notEnabled = false
    @State private var discarding = false

    private var busy: Bool { store.map { $0.checking || $0.adding } ?? false }

    var body: some View {
        SheetScaffold(title: Text("Add several people"), close: { if store?.entries.isEmpty == false && !busy { discarding = true } else { dismiss() } }) {
            if let store {
                content(store)
            } else {
                RowsSkeleton(rows: 2)
            }
        } action: {
            if let store, !notEnabled, !store.entries.isEmpty { action(store) }
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: note)
        .motion(Motion.swap, value: store?.entries)
        .problemFeedback(problem)
        .discardGuard(dirty: store?.entries.isEmpty == false, busy: busy, asking: $discarding) { dismiss() }
        .sheet(isPresented: $pasting) {
            if let store { PasteListSheet { text in take(RosterEntry.parse(text), into: store) } }
        }
        .sheet(item: $editing) { entry in
            if let store { RosterEntrySheet(entry: entry, problems: store.problems(for: entry)) { store.update($0) } remove: { store.remove(entry.key) } }
        }
        .onAppear {
            if store == nil { store = RosterStore(app: app) }
            if locationId.isEmpty, team.locations.count == 1 { locationId = team.locations[0].id }
            store?.locationId = locationId.isEmpty ? nil : locationId
        }
        .onChange(of: locationId) { _, new in store?.locationId = new.isEmpty ? nil : new }
        .accessibilityIdentifier("roster.sheet")
    }

    @ViewBuilder private func content(_ store: RosterStore) -> some View {
        Text("Up to 50 people at once. They join as Employees at one location, each with the next Employee ID. NEVORA checks the list before anyone is added.")
            .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
        if notEnabled {
            StatePanel(tone: .info, title: Text("Add people one at a time here."),
                       message: Text("This company’s setup adds one person at a time. Close this and choose Add person."))
                .accessibilityIdentifier("roster.notEnabled")
        } else {
            if team.locations.count > 1 {
                LocationChoice(locations: team.locations, selection: $locationId, error: nil, identifier: "roster.location")
                    .card(padding: 18)
            }
            sources(store)
            if let note { Notice(tone: .info, text: Text(verbatim: note)).dropIn().accessibilityIdentifier("roster.note") }
            if !store.entries.isEmpty { list(store) }
            if let preview = store.preview { checked(preview) }
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("roster.problem") }
        }
    }

    private func sources(_ store: RosterStore) -> some View {
        let full = store.entries.count >= RosterEntry.limit
        return VStack(alignment: .leading, spacing: 0) {
            Button { ContactsImport.present { picked in take(picked, into: store) } } label: {
                CardRow(leading: { RowGlyph(name: "profile") }, title: Text("Choose from Contacts"), detail: Text("Pick everyone at once")) {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                }
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("roster.contacts")
            RowDivider(inset: NV.Space.inset + 52)
            Button { pasting = true } label: {
                CardRow(leading: { RowGlyph(name: "copy") }, title: Text("Paste a list"), detail: Text("One person per line: name, phone and email")) {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                }
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("roster.paste")
        }
        .padding(.vertical, 4)
        .card(padding: 0)
        .disabled(busy || full)
        .opacity(full ? 0.5 : 1)
    }

    private func list(_ store: RosterStore) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("To add")) { CountPill(count: store.entries.count) }
            ForEach(Array(store.entries.enumerated()), id: \.element.key) { index, entry in
                if index > 0 { RowDivider() }
                row(entry, problems: store.problems(for: entry), store: store)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("roster.list")
    }

    private func row(_ entry: RosterEntry, problems: [RosterPreview.Person.Issue], store: RosterStore) -> some View {
        let detail = RosterText.detail(entry)
        let fix = problems.first.map(RosterText.problem)
        return HStack(spacing: 0) {
            Button { editing = entry } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: entry.name.isEmpty ? String(localized: "No name") : entry.name)
                        .font(NV.Font.bodyStrong).foregroundStyle(entry.name.isEmpty ? NV.Color.grey : NV.Color.ink)
                    Text(verbatim: detail).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    if let fix {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Icon("warning", size: 13)
                            Text(verbatim: fix)
                        }
                        .font(NV.Font.metaStrong).foregroundStyle(NV.Color.red)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
                .padding(.vertical, 10).padding(.leading, NV.Space.inset)
                .contentShape(Rectangle())
            }
            .buttonStyle(RowPressStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: [entry.name, detail, fix].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")))
            .accessibilityHint(Text("Edit"))
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("roster.row.\(entry.employeeId)")
            Button { withMotion(Motion.swap) { store.remove(entry.key) } } label: {
                Icon("close", size: 16).foregroundStyle(NV.Color.grey)
                    .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(busy)
            .padding(.trailing, 6)
            .accessibilityLabel(Text("Remove \(entry.name)"))
            .accessibilityIdentifier("roster.remove.\(entry.employeeId)")
        }
    }

    @ViewBuilder private func checked(_ preview: RosterPreview) -> some View {
        let fixes = preview.people.filter { !$0.problems.isEmpty }.count
        if preview.overLimit, let remaining = preview.capacity.remaining {
            Notice(tone: .warning, text: remaining == 0
                   ? Text("Your plan has no room for more people. Remove some, or change your plan in More, under Plan.")
                   : Text("Your plan has room for \(remaining) more. Remove some, or change your plan in More, under Plan."))
                .accessibilityIdentifier("roster.limit")
        } else if fixes > 0 {
            Notice(tone: .warning, text: fixes == 1 ? Text("1 person needs a fix. Tap them to change it, or remove them.")
                   : Text("\(fixes) people need a fix. Tap each to change it, or remove them."))
                .accessibilityIdentifier("roster.fixes")
        } else if preview.ready {
            Notice(tone: .success, text: Text("Everyone checks out. Nothing is added until you choose Add."))
                .accessibilityIdentifier("roster.ready")
        }
    }

    @ViewBuilder private func action(_ store: RosterStore) -> some View {
        let count = store.entries.count
        if let preview = store.preview, preview.ready {
            Button { Task { await add(store) } } label: {
                CommandLabel(phase: store.adding ? .busy : .idle) { count == 1 ? Text("Add 1 person") : Text("Add \(count) people") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.adding))
            .disabled(busy || locationId.isEmpty)
            .accessibilityIdentifier("roster.add")
            StillWorking(busy: store.adding)
        } else {
            Button { Task { await check(store) } } label: {
                CommandLabel(phase: store.checking ? .busy : .idle) { Text("Check the list") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.checking))
            .disabled(busy || locationId.isEmpty)
            .accessibilityIdentifier("roster.check")
            if locationId.isEmpty {
                Text("Choose a location first.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
            StillWorking(busy: store.checking)
        }
    }

    private func take(_ people: [RosterEntry], into store: RosterStore) {
        problem = nil
        guard !people.isEmpty else { note = String(localized: "No one was found to add."); return }
        let left = store.append(people, suggestedId: team.suggestedId)
        note = left > 0 ? String(localized: "\(left) didn’t fit. A list holds up to 50 people.") : nil
    }

    private func check(_ store: RosterStore) async {
        problem = nil; note = nil
        switch await store.check() {
        case .success(.checked): break
        case .success(.notEnabled): withMotion(Motion.arrive) { notEnabled = true }
        case .success(.changed): problem = .refused(String(localized: "Your company changed while checking. Check the list again."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. The list wasn’t checked."))
        case .failure(.denied): problem = .refused(String(localized: "Only the Owner can add people."))
        case .failure(.invalid): problem = .refused(String(localized: "NEVORA couldn’t read this list. Check each person, then try again."))
        case .failure: problem = .unavailable(String(localized: "The list wasn’t checked. Try again in a moment."))
        }
    }

    private func add(_ store: RosterStore) async {
        problem = nil
        let count = store.entries.count
        switch await store.add() {
        case .success(.added(let ids)):
            added(ids.isEmpty ? count : ids.count)
            dismiss()
        case .success(.changed):
            problem = .refused(String(localized: "Your company changed after the check. No one was added. Check the list again."))
        case .success(.refused(let reason, let index)):
            problem = .refused(RosterText.refusal(reason, name: index.flatMap { $0 < store.entries.count ? store.entries[$0].name : nil }))
        case .success(.unknown):
            problem = .unconfirmed(String(localized: "We couldn’t confirm they were added. Check Team before trying again; no one is added twice."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. No one was added."))
        case .failure(.denied): problem = .refused(String(localized: "Only the Owner can add people."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm they were added. Check Team before trying again; no one is added twice."))
        }
    }
}

enum RosterText {
    /// "ID 0042 · 787-555-0101 · ana@example.com".
    static func detail(_ entry: RosterEntry) -> String {
        Dotted.join([entry.employeeId.isEmpty ? String(localized: "No Employee ID") : String(localized: "ID \(entry.employeeId)"),
                     entry.phone.isEmpty ? String(localized: "No phone") : entry.phone,
                     entry.email])
    }

    static func problem(_ issue: RosterPreview.Person.Issue) -> String {
        switch (issue.field, issue.problem) {
        case ("id", "missing"): String(localized: "Add an Employee ID")
        case ("firstName", "missing"): String(localized: "Add a first name")
        case ("lastName", "missing"): String(localized: "Add a last name")
        case ("phone", _): String(localized: "Enter a 10-digit phone number")
        case ("email", "email"): String(localized: "Enter a valid email, or leave it empty")
        case (_, "duplicate_id"): String(localized: "Another person in this list has this Employee ID")
        case (_, "duplicate_email"): String(localized: "Another person in this list has this email")
        case (_, "id_in_use"): String(localized: "This Employee ID already belongs to someone")
        case (_, "email_in_use"): String(localized: "This email already belongs to someone")
        case (_, "location"): String(localized: "This location can’t take people now")
        case (_, "text"): String(localized: "Check the name and ID for unusual characters")
        default: String(localized: "Check these details")
        }
    }

    static func refusal(_ reason: String, name: String?) -> String {
        switch reason {
        case "id_or_email_in_use": String(localized: "An Employee ID or email in the list already belongs to someone. No one was added. Check the list again.")
        case "employee_limit": String(localized: "Your plan doesn’t have room for everyone. No one was added.")
        case "location_changed": String(localized: "The location changed. No one was added. Check the list again.")
        case "not_enabled": String(localized: "This company’s setup adds one person at a time. No one was added.")
        default:
            if let name, !name.isEmpty { String(localized: "NEVORA couldn’t accept \(name)’s details. No one was added.") }
            else { String(localized: "NEVORA couldn’t accept these details. No one was added.") }
        }
    }
}

/// A list typed or pasted from Notes, Mail or a spreadsheet.
struct PasteListSheet: View {
    let done: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @FocusState private var focused: Bool

    var body: some View {
        SheetScaffold(title: Text("Paste a list"), close: { dismiss() }) {
            Text("One person per line: their name, mobile phone and, if you have it, email. Commas or tabs between them are fine.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            FieldBox(label: "List") {
                TextEditor(text: $text)
                    .font(NV.Font.body)
                    .frame(minHeight: 180)
                    .scrollContentBackground(.hidden)
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .focused($focused)
                    .accessibilityLabel(Text("List"))
                    .accessibilityIdentifier("roster.paste.text")
            }
            Text(verbatim: "Ana Rivera, 787-555-0101, ana@example.com").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                .accessibilityLabel(Text("For example: Ana Rivera, 787-555-0101, ana@example.com"))
        } action: {
            Button { done(text); dismiss() } label: { Text("Add to the list") }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityIdentifier("roster.paste.done")
        }
        .onAppear { focused = true }
    }
}

/// Fixing one person before the list is checked again.
struct RosterEntrySheet: View {
    let entry: RosterEntry
    let problems: [RosterPreview.Person.Issue]
    let save: (RosterEntry) -> Void
    let remove: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft: RosterEntry?

    var body: some View {
        SheetScaffold(title: Text("Edit person"), close: { dismiss() }) {
            if let binding = Binding($draft) {
                VStack(alignment: .leading, spacing: 16) {
                    field("First name", "firstName", binding.firstName, content: .givenName, caps: .words)
                    field("Last name", "lastName", binding.lastName, content: .familyName, caps: .words)
                    field("Mobile phone", "phone", binding.phone, content: .telephoneNumber, keyboard: .phonePad)
                    field("Email (optional)", "email", Binding(get: { binding.wrappedValue.email ?? "" }, set: { binding.wrappedValue.email = $0 }),
                          content: .emailAddress, keyboard: .emailAddress, caps: .never)
                    field("Employee ID", "id", binding.employeeId, caps: .characters)
                }
                .card(padding: 18)
            }
            Button(role: .destructive) { remove(); dismiss() } label: {
                HStack(spacing: 8) { Icon("trash", size: 16); Text("Remove from the list") }
                    .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.red)
                    .frame(maxWidth: .infinity, minHeight: NV.target)
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("roster.entry.remove")
        } action: {
            Button { if let draft { save(draft) }; dismiss() } label: { Text("Save") }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(draft == entry)
                .accessibilityIdentifier("roster.entry.save")
        }
        .onAppear { if draft == nil { draft = entry } }
    }

    private func field(_ label: LocalizedStringKey, _ key: String, _ text: Binding<String>, content: UITextContentType? = nil,
                       keyboard: UIKeyboardType = .default, caps: TextInputAutocapitalization = .sentences) -> some View {
        let issue = problems.first { $0.field == key }
        return FieldBox(label: label, error: nil, errorText: issue.map(RosterText.problem)) {
            TextField("", text: text)
                .textContentType(content)
                .keyboardType(keyboard)
                .textInputAutocapitalization(caps)
                .autocorrectionDisabled()
                .accessibilityLabel(Text(label))
                .accessibilityIdentifier("roster.entry.\(key)")
        }
    }
}

/// The system contact picker, shown over the sheet. It runs outside the app, so NEVORA reads only the people chosen
/// and needs no access to Contacts.
@MainActor
enum ContactsImport {
    private static var open: Picker?

    static func present(_ done: @escaping @MainActor ([RosterEntry]) -> Void) {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        guard var top = scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController else { return }
        while let next = top.presentedViewController { top = next }
        let controller = CNContactPickerViewController()
        controller.predicateForEnablingContact = NSPredicate(format: "phoneNumbers.@count > 0")
        let picker = Picker { people in open = nil; if !people.isEmpty { done(people) } }
        controller.delegate = picker
        open = picker
        top.present(controller, animated: true)
    }

    nonisolated static func entry(_ contact: CNContact) -> RosterEntry {
        let mobile = contact.phoneNumbers.first { [CNLabelPhoneNumberMobile, CNLabelPhoneNumberiPhone].contains($0.label ?? "") } ?? contact.phoneNumbers.first
        var first = contact.givenName, last = contact.familyName
        if first.isEmpty && last.isEmpty { (first, last) = RosterEntry.splitName(contact.organizationName) }
        return RosterEntry(firstName: first, lastName: last, phone: mobile?.value.stringValue ?? "",
                           email: contact.emailAddresses.first.map { String($0.value) })
    }

    @MainActor
    final class Picker: NSObject, @preconcurrency CNContactPickerDelegate {
        let finish: @MainActor ([RosterEntry]) -> Void
        init(_ finish: @escaping @MainActor ([RosterEntry]) -> Void) { self.finish = finish }
        func contactPicker(_ picker: CNContactPickerViewController, didSelect contacts: [CNContact]) { finish(contacts.map(ContactsImport.entry)) }
        func contactPickerDidCancel(_ picker: CNContactPickerViewController) { finish([]) }
    }
}
