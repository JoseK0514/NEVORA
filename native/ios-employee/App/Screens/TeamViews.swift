import SwiftUI
import NevoraEmployeeKit

/// Where the Owner goes inside Team.
enum TeamRoute: Hashable {
    case person(String)
}

/// Which people the roster shows.
enum TeamFilter: Hashable, CaseIterable { case all, active, inactive }

/// The Owner's Team tab. The band carries the controls: Add person beside the wordmark, then one row with the search (by
/// name, Employee ID or location) and the status filter, so the people start right under the band (Jose chose this on
/// Dec 6, 2026). Each person opens to their details and sign-in invitation.
struct TeamView: View {
    let store: TeamStore
    /// Raised by Home's first-step card: the add form opens once the roster is here.
    var addRequests = 0
    @State private var adding = false
    /// Add several at once, opened from the Add person sheet once it has closed.
    @State private var addingSeveral = false
    @State private var switchingToSeveral = false
    @State private var addedSeveral: Int?
    @State private var handledAdds = 0
    @State private var newPerson: String?
    @State private var query = ""
    @State private var filter: TeamFilter = .all
    @Environment(\.profileAvatar) private var avatar

    var body: some View {
        HeroScreen(refresh: { await store.load() }) {
            HStack(spacing: 4) {
                Wordmark(color: .white, width: 104).accessibilityHidden(true)
                Spacer(minLength: 12)
                HelpButton(topic: "team")
                if let team = store.team.value, !team.locations.isEmpty { TeamAddButton { adding = true } }
                if let avatar { ProfileAvatarButton(avatar: avatar) }
            }
            .frame(minHeight: 48)
            HeroTitle(title: Text("Team"), sub: subtitle, subID: "team.summary", reserveSub: true).padding(.top, 10)
            if let team = store.team.value, team.people.count > 1 {
                TeamFinder(query: $query, filter: $filter).padding(.top, 16).arrive(1)
            }
        } content: {
            if let team = store.team.value {
                if let error = store.team.error {
                    StaleNote(error: error, stale: Text("Team didn’t refresh.")) { await store.load() }
                }
                if team.locations.isEmpty {
                    NoLocationNote(text: Text("Your company has no open location, so no one can be added yet."), tone: .warning,
                                   identifier: "team.addLocation") { await store.load() }
                }
                if let addedSeveral {
                    Notice(tone: .success, text: addedSeveral == 1 ? Text("Added 1 person. Open them to send their invitation.")
                           : Text("Added \(addedSeveral) people. Open each one to send their invitation."))
                        .dropIn().accessibilityIdentifier("team.addedSeveral")
                }
                roster(team)
            } else if let error = store.team.error {
                LoadProblem(error: error, failed: Text("Team didn’t load.")) { await store.load() }
            } else {
                RowsSkeleton(rows: 4)
            }
        }
        .task(id: addRequests) {
            if store.team.value == nil { await store.load() }
            if addRequests > handledAdds, store.team.value?.locations.isEmpty == false { handledAdds = addRequests; adding = true }
        }
        .sheet(isPresented: $adding, onDismiss: {
            store.discardDraft()
            if switchingToSeveral { switchingToSeveral = false; addingSeveral = true }
        }) {
            if let team = store.team.value {
                AddPersonSheet(store: store, team: team, added: { newPerson = $0 }, several: { addedSeveral = nil; switchingToSeveral = true; adding = false })
            }
        }
        .sheet(isPresented: $addingSeveral) {
            if let team = store.team.value {
                RosterSheet(team: team) { count in
                    withMotion(Motion.arrive) { addedSeveral = count }
                    Task { await store.load() }
                }
            }
        }
        .feedback(.done, trigger: addedSeveral) { _, now in now != nil }
        .navigationDestination(item: $newPerson) { PersonView(store: store, id: $0) }
        .navigationDestination(for: TeamRoute.self) { route in
            switch route {
            case .person(let id): PersonView(store: store, id: id)
            }
        }
    }

    /// "8 active · 2 no longer active": the counts once, here; the cards below don't repeat them.
    private var subtitle: Text? {
        guard let people = store.team.value?.people else { return nil }
        let active = people.filter(\.active).count, former = people.count - active
        return Text(verbatim: Dotted.join([
            active == 1 ? String(localized: "1 active") : String(localized: "\(active) active"),
            former == 0 ? nil : former == 1 ? String(localized: "1 no longer active") : String(localized: "\(former) no longer active"),
        ]))
    }

    @ViewBuilder private func roster(_ team: Team) -> some View {
        let shown = TeamSearch.matches(team.people, query: query)
        let active = filter == .inactive ? [] : shown.filter(\.active)
        let former = filter == .active ? [] : shown.filter { !$0.active }
        if team.people.filter(\.active).count <= 1 && query.isEmpty && filter != .inactive {
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("People"))
                Text("No one else yet. Add the people who work for you, and they sign in here with their own Employee ID.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, active.isEmpty ? 16 : 6)
                    .accessibilityIdentifier("team.empty")
                rows(active)
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("team.people")
            .arrive(2)
            .transition(.inPlace)
            // People no longer active still show, as the subtitle counts them (independent review, Dec 9, 2026).
            if !former.isEmpty { formerCard(former) }
        } else if active.isEmpty && former.isEmpty {
            StatePanel(tone: .info, title: noMatch)
                .arrive(2)
                .accessibilityIdentifier("team.noMatch")
        } else {
            if !active.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    CardHeader(title: Text("People"))
                    rows(active)
                }
                .card(padding: 0)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("team.people")
                .arrive(2)
                .transition(.inPlace)
            }
            if !former.isEmpty { formerCard(former) }
        }
    }

    private func formerCard(_ former: [TeamMember]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("No longer active"))
            rows(former)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("team.former")
        .arrive(3)
        .transition(.inPlace)
    }

    private var noMatch: Text {
        let trimmed = query.trimmingCharacters(in: .whitespaces)
        if !trimmed.isEmpty { return Text("No one matches “\(trimmed)”.") }
        return filter == .inactive ? Text("Everyone is active.") : Text("No one is active.")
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
            .transition(.inPlace)
        }
    }
}

/// Search by name, Employee ID or location, on a white field that sits with the cards.
struct TeamAddButton: View {
    let action: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        Button(action: action) {
            // A glass capsule with its words; at accessibility sizes the plus alone, in a 44 pt circle, so the wordmark keeps its room.
            if typeSize.isAccessibilitySize {
                Icon("plus", size: 18).foregroundStyle(.white)
                    .frame(width: NV.target, height: NV.target).heroGlass(Circle())
            } else {
                HStack(spacing: 6) {
                    Icon("plus", size: 15)
                    Text("Add person").font(NV.Font.inter(14, .semibold, relativeTo: .subheadline)).lineLimit(1)
                }
                .foregroundStyle(.white)
                .padding(.leading, 12).padding(.trailing, 14)
                .frame(minHeight: 36)
                .heroGlass(NV.smallButtonShape)
                .frame(minHeight: NV.target).contentShape(Rectangle())
            }
        }
        .buttonStyle(PressableStyle())
        .accessibilityLabel(Text("Add person"))
        .accessibilityIdentifier("team.add")
    }
}

/// Search and the status filter on one glass row of the band. The filter is a 44 pt button, so the search keeps the row.
struct TeamFinder: View {
    @Binding var query: String
    @Binding var filter: TeamFilter
    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            TeamSearchField(query: $query)
            TeamFilterMenu(filter: $filter)
        }
    }
}

struct TeamSearchField: View {
    @Binding var query: String
    @FocusState private var focused: Bool
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        HStack(spacing: 8) {
            Icon("search", size: 16).foregroundStyle(.white)
            // Vertical, so the hint wraps at large text sizes instead of being cut off. Return still searches: it
            // ends editing rather than adding a line.
            // The full hint while it fits; one word at accessibility sizes, where it would be cut. VoiceOver always hears
            // the full hint. One line that fills the 44 pt row, so the whole row takes the touch.
            TextField(text: $query) {
                (typeSize.isAccessibilitySize ? Text("Search") : Text("Search by name, ID or location")).foregroundStyle(Color.white)
            }
                .font(NV.Font.inter(15, .regular, relativeTo: .body)).foregroundStyle(.white).tint(.white)
                .frame(maxWidth: .infinity, minHeight: NV.target)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .submitLabel(.search)
                .focused($focused)
                .accessibilityLabel(Text("Search by name, ID or location"))
                .accessibilityIdentifier("team.search")
            if !query.isEmpty {
                Button { query = "" } label: {
                    Icon("close", size: 13).foregroundStyle(.white)
                        .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(BareButtonStyle())
                .accessibilityLabel(Text("Clear search"))
                .accessibilityIdentifier("team.search.clear")
            }
        }
        .padding(.leading, 12).padding(.trailing, query.isEmpty ? 12 : 0)
        .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
        // An inset well, darker than the glass buttons beside it: it reads as a place to type, and keeps the hint
        // above 4.5:1. Drawn behind and around the field, never over it, so touches reach the text field itself.
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.black.opacity(0.2)))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous)
            .strokeBorder(Color.white.opacity(focused ? 0.55 : 0.16), lineWidth: focused ? 1.5 : 1).allowsHitTesting(false))
        .contentShape(Rectangle())
        .onTapGesture { focused = true }
    }
}

/// All, Active or No longer active, from a menu. A funnel on glass; filled white while the roster is filtered, and the
/// card titles below name the group shown.
struct TeamFilterMenu: View {
    @Binding var filter: TeamFilter
    var body: some View {
        let on = filter != .all
        Menu {
            Picker(selection: Binding(get: { filter }, set: { value in withMotion(Motion.swap) { filter = value } })) {
                Text("All").tag(TeamFilter.all)
                Text("Active").tag(TeamFilter.active)
                Text("No longer active").tag(TeamFilter.inactive)
            } label: { Text("Show") }
            .pickerStyle(.inline)
        } label: {
            Icon(on ? "filter.fill" : "filter", size: 18)
                .foregroundStyle(on ? NV.Color.bandPillInk : .white)
                .frame(width: NV.target, height: NV.target)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(NV.Color.bandPill.opacity(on ? 1 : 0)))
                .heroGlass(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .contentShape(Rectangle())
        }
        .menuOrder(.fixed)
        .accessibilityLabel(Text("Show"))
        .accessibilityValue(title)
        .accessibilityIdentifier("team.filter")
    }

    private var title: Text {
        switch filter {
        case .all: Text("All")
        case .active: Text("Active")
        case .inactive: Text("No longer active")
        }
    }
}

/// A person's initials in a quiet circle, the size of a row glyph.
struct Initials: View {
    let first: String
    let last: String
    var muted = false
    /// The circle grows with the text size, as the letters do, never past what the two letters need, so the row's name
    /// keeps its width (rows put the circle above the name at accessibility sizes). The letters never shrink to fit
    /// (independent review, Dec 9, 2026).
    /// The person page's header uses the large circle.
    var large = false
    @ScaledMetric(relativeTo: .subheadline) private var side: CGFloat = 36
    @ScaledMetric(relativeTo: .title2) private var largeSide: CGFloat = 48
    /// The letters' point size at this text size: the widest two capitals in Inter semibold ("MW") take about 1.9 times it.
    @ScaledMetric(relativeTo: .subheadline) private var letters: CGFloat = 14
    @ScaledMetric(relativeTo: .title2) private var largeLetters: CGFloat = 18
    var body: some View {
        let diameter = large ? max(min(largeSide, 80), largeLetters * 1.9 + 16) : max(min(side, 64), letters * 1.9 + 16)
        Text(verbatim: "\(first.prefix(1))\(last.prefix(1))".uppercased())
            .font(large ? NV.Font.inter(18, .semibold, relativeTo: .title2) : NV.Font.inter(14, .semibold, relativeTo: .subheadline))
            .lineLimit(1)
            .fixedSize()
            .padding(4)
            // Teal words on the tinted circle: about 5.3:1 in light, 7:1 in dark.
            .foregroundStyle(muted ? NV.Color.greyOnFill : NV.Color.teal)
            .frame(width: diameter, height: diameter)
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
    /// Switches to adding several at once; nil hides the link.
    var several: (() -> Void)? = nil
    @Environment(\.dismiss) private var dismiss
    @State private var draft = NewPerson()
    @State private var opened: NewPerson?
    @State private var discarding = false
    @State private var fieldProblems: Set<NewPerson.Field> = []
    @State private var problem: LocalizedStringKey?
    @State private var refusals = 0
    @FocusState private var focus: NewPerson.Field?

    private var dirty: Bool { !store.adding && opened.map { $0 != draft } ?? false }

    var body: some View {
        SheetScaffold(title: Text("Add a person"), close: { if dirty { discarding = true } else { dismiss() } }) {
            if let several {
                Button { several() } label: {
                    HStack(spacing: 8) { Icon("team", size: 16); Text("Add several at once, from Contacts or a list").fixedSize(horizontal: false, vertical: true) }
                        .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                        .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .disabled(store.adding)
                .accessibilityIdentifier("addPerson.several")
            }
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
            StillWorking(busy: store.adding)
        }
        .motion(Motion.arrive, value: problem.map { "\($0)" })
        .feedback(.refused, trigger: refusals)
        .discardGuard(dirty: dirty, busy: store.adding, asking: $discarding) { dismiss() }
        .onAppear {
            if draft.id.isEmpty { draft.id = team.suggestedId ?? "" }
            if draft.locationId.isEmpty, team.locations.count == 1 { draft.locationId = team.locations[0].id }
            // What the sheet fills in itself isn't a change to ask about.
            if opened == nil { opened = draft }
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

    private var location: some View {
        LocationChoice(locations: team.locations, selection: $draft.locationId,
                       error: fieldProblems.contains(.location) ? Self.message(.location) : nil, identifier: "addPerson.location")
    }

    private var positions: some View {
        PositionChoice(positions: team.positions, isOn: { draft.positionIds.contains($0) }, toggle: { id in
            if draft.positionIds.contains(id) { draft.positionIds.removeAll { $0 == id } } else { draft.positionIds.append(id) }
        }, identifier: "addPerson.position")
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
        withMotion(Motion.arrive) { problem = message }
        message?.announce()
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
    @State private var editing: EditTarget?
    @State private var savedNote = false
    /// Invite by QR code (docs/native/phase-4-plan.md, decision 11).
    @State private var showingCode = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(AppModel.self) private var app

    /// The edit sheet, opened from the toolbar or from "Add their email".
    struct EditTarget: Identifiable { let id = UUID(); let focusEmail: Bool }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                let read = store.person(id)
                if let detail = read.value {
                    header(detail.person).arrive(0)
                    if let error = read.error {
                        StaleNote(error: error, stale: Text("This didn’t refresh.")) { await store.loadPerson(id) }
                    }
                    if savedNote {
                        // Your own page (opened from Profile) speaks to you.
                        Notice(tone: .success, text: detail.person.isSelf ? Text("Your details are saved.") : Text("Their details are saved.")).dropIn()
                    }
                    invitation(detail).arrive(1)
                    details(detail.person).arrive(2)
                    if !detail.person.isSelf && detail.person.role != .owner { PersonHelpCard(person: detail.person).arrive(3) }
                    if !detail.person.isSelf { PersonStatusCard(store: store, person: detail.person, team: store.team.value).arrive(3) }
                } else if let error = read.error {
                    if error == .notFound {
                        StatePanel(tone: .warning, title: Text("This person isn’t at your company."))
                    } else {
                        LoadProblem(error: error, failed: Text("This didn’t load.")) { await store.loadPerson(id) }
                    }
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
        .toolbar {
            if let person = store.person(id).value?.person, person.canEdit, store.team.value != nil {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Edit") { editing = EditTarget(focusEmail: false) }
                        .font(NV.Font.bodyStrong).foregroundStyle(NV.Color.teal)
                        .frame(minWidth: NV.target, minHeight: NV.target)
                        .accessibilityLabel(Text("Edit details"))
                        .accessibilityIdentifier("person.edit")
                }
            }
        }
        .sheet(item: $editing) { target in
            if let person = store.person(id).value?.person, let team = store.team.value {
                EditPersonSheet(store: store, person: person, team: team, focusEmail: target.focusEmail) {
                    withMotion(Motion.arrive) { savedNote = true }
                    UIAccessibility.post(notification: .announcement,
                                         argument: person.isSelf ? String(localized: "Your details are saved.") : String(localized: "Their details are saved."))
                    // Your own name shows on More, Home and Profile, which read it from the account: read it again,
                    // however you got here (Profile's Name row or the Team tab).
                    if person.isSelf { Task { await app.confirm() } }
                }
            }
        }
        .refreshable { await Task { await store.loadPerson(id) }.value } // Not cancelled by a redraw (see HeroScreen).
        .feedback(.done, trigger: sent)
        .feedback(.done, trigger: savedNote) { _, new in new }
        .task {
            await store.loadPerson(id)
            if store.team.value == nil { await store.load() }
        }
    }

    private func header(_ person: PersonDetail) -> some View {
        // At accessibility sizes the circle sits above the name, so the name keeps the width.
        (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(spacing: 14))) {
            Initials(first: person.firstName, last: person.lastName, muted: !person.active, large: true)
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
        .accessibilityElement(children: .contain)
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
                        if detail.person.canEdit && !detail.person.isSelf && store.team.value != nil {
                            Button { editing = EditTarget(focusEmail: true) } label: { Text("Add their email") }
                                .buttonStyle(SecondaryButtonStyle())
                                .padding(.horizontal, NV.Space.inset).padding(.top, 4)
                                .accessibilityIdentifier("person.addEmail")
                                .transition(.inPlace)
                        }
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
                        .transition(.inPlace)
                    }
                    if status.canSend {
                        // For setting someone up in person. Teal words on the card, the quiet way beside the email.
                        Button { showingCode = true } label: {
                            HStack(spacing: 8) { Icon("qrCode", size: 18); status.deliveryAvailable ? Text("Show a QR code instead") : Text("Show a QR code") }
                                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                                .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
                        }
                        .buttonStyle(PressableStyle())
                        .disabled(busy)
                        .accessibilityHint(Text("Shows a code they scan with their phone to set up their account"))
                        .accessibilityIdentifier("person.inviteCode")
                        .sheet(isPresented: $showingCode) {
                            InviteCodeSheet(personId: id, firstName: detail.person.firstName,
                                            replacesEmail: status.current?.isOpen == true, store: store)
                        }
                    }
                    if status.canCancel {
                        // The frame sits inside the label so the whole 44 pt row takes the tap, not only the words.
                        Button(role: .destructive) { confirmCancel = true } label: {
                            Text("Cancel invitation").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.red)
                                .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
                        }
                            .disabled(busy)
                            .accessibilityIdentifier("person.cancelInvite")
                            .confirmation("Cancel the invitation?", isPresented: $confirmCancel) {
                                Button("Cancel invitation", role: .destructive) { Task { await cancel() } }
                                Button("Keep it", role: .cancel) {}
                            } message: { Text("The link in the email stops working. You can send a new one later.") }
                            .transition(.inPlace)
                    }
                }
                .padding(.horizontal, NV.Space.inset).padding(.top, 4)
                .transition(.inPlace)
            }
            Spacer().frame(height: 14)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("person.invitation")
        .motion(Motion.arrive, value: status)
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
        withMotion(Motion.arrive) { result = (tone, text) }
        text.announce()
    }
}

extension View {
    /// Send invitation leads; Send again follows an invitation already out, on the white surface.
    @ViewBuilder func inviteStyle(primary: Bool, busy: Bool) -> some View {
        if primary { buttonStyle(PrimaryButtonStyle(busy: busy)) } else { buttonStyle(SecondaryButtonStyle()) }
    }
}
