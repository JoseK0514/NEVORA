import SwiftUI
import NevoraEmployeeKit

/// Locations (Dec 10, 2026, the web's Settings > Locations): where the team works. Each one has a name, a short name for
/// tight spaces, and an optional address; shift times, staffing and Clocker tablets belong to it. Closed ones stay listed
/// so they can be reopened. Every edit names the version it was made from.
struct LocationsView: View {
    /// Open the add sheet as soon as the list loads (from a "no location yet" note elsewhere).
    var startAdding = false
    @Environment(AppModel.self) private var app
    @State private var store: LocationsStore?
    @State private var editing: Editing?
    @State private var saved: String?
    @State private var startedAdding = false

    struct Editing: Identifiable {
        let location: OwnerLocations.Location?
        var id: String { location?.id ?? "+" }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 3) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Locations"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.list.value)
        .motion(Motion.arrive, value: saved)
        .feedback(.done, trigger: saved) { _, now in now != nil }
        .sheet(item: $editing, onDismiss: { store?.clearBlockers() }) { item in
            if let store { LocationSheet(store: store, location: item.location) { text in withMotion(Motion.arrive) { saved = text } } }
        }
        .task {
            if store == nil { store = LocationsStore(app: app) }
            if store?.list.value == nil { await store?.load() }
            if startAdding, !startedAdding, store?.list.value != nil { startedAdding = true; editing = Editing(location: nil) }
        }
        .accessibilityIdentifier("owner.locations")
    }

    @ViewBuilder private func content(_ store: LocationsStore) -> some View {
        if let read = store.list.value {
            if let error = store.list.error {
                StaleNote(error: error, stale: Text("Locations didn’t refresh.")) { await store.load() }
            }
            if let saved { Notice(tone: .success, text: Text(verbatim: saved)).dropIn().accessibilityIdentifier("locations.saved") }
            if read.locations.isEmpty {
                StatePanel(tone: .info, icon: "location", title: Text("No locations yet."),
                           message: Text("Add where your team works. Then you can add people, set shift times and set up Clocker tablets."))
                    .arrive(0)
                    .accessibilityIdentifier("locations.empty")
                Button { saved = nil; editing = Editing(location: nil) } label: { Text("Add location") }
                    .buttonStyle(PrimaryButtonStyle(busy: false))
                    .arrive(1)
                    .accessibilityIdentifier("locations.addFirst")
            } else {
                openCard(read.open, store: store).arrive(0)
                let closed = read.locations.filter { !$0.active }
                if !closed.isEmpty { closedCard(closed).arrive(1) }
            }
        } else if let error = store.list.error {
            LoadProblem(error: error, failed: Text("Locations didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 3)
        }
    }

    private func openCard(_ open: [OwnerLocations.Location], store: LocationsStore) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Open")) { CountPill(count: open.count) }
            if open.isEmpty {
                InsetNote(icon: "location", title: Text("Every location is closed."), detail: Text("Reopen one below, or add a new one."))
            }
            ForEach(Array(open.enumerated()), id: \.element.id) { index, location in
                if index > 0 { RowDivider() }
                row(location)
            }
            RowDivider()
            Button { saved = nil; editing = Editing(location: nil) } label: {
                HStack(spacing: 8) { Icon("plus", size: 16); Text("Add location").fixedSize(horizontal: false, vertical: true) }
                    .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                    .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 6)
                    .contentShape(Rectangle())
            }
            .buttonStyle(RowPressStyle())
            .disabled(store.saving)
            .accessibilityIdentifier("locations.add")
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("locations.open")
    }

    private func closedCard(_ closed: [OwnerLocations.Location]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Closed")) { CountPill(count: closed.count) }
            ForEach(Array(closed.enumerated()), id: \.element.id) { index, location in
                if index > 0 { RowDivider() }
                row(location)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("locations.closed")
    }

    private func row(_ location: OwnerLocations.Location) -> some View {
        let detail = LocationText.detail(location)
        return Button { saved = nil; editing = Editing(location: location) } label: {
            CardRow(leading: { EmptyView() }, title: Text(verbatim: location.name), detail: Text(verbatim: detail), stacksTrailing: true) {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            }
        }
        .buttonStyle(RowPressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: "\(location.name), \(detail)"))
        .accessibilityHint(location.active ? Text("Change or close this location") : Text("Change or reopen this location"))
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("locations.row.\(location.id)")
    }
}

enum LocationText {
    /// "525 Av. Roosevelt · 3 people · Needs shift times", one line per fact the Owner acts on.
    static func detail(_ location: OwnerLocations.Location) -> String {
        let address = location.address?.split(separator: "\n").first.map(String.init)
        guard location.active else { return Dotted.join([address, String(localized: "Closed")]) }
        let people = location.people == 1 ? String(localized: "1 person") : String(localized: "\(location.people) people")
        let state = location.state == "ready" ? String(localized: "Ready to schedule")
            : location.setup.isEmpty ? nil : String(localized: "Needs \(ListFormatter.localizedString(byJoining: location.setup.map(setup)))")
        return Dotted.join([address, people, state])
    }

    /// One missing piece of setup, as the end of "Needs …".
    static func setup(_ code: String) -> String {
        switch code {
        case "COVERAGE_NOT_CONFIGURED": String(localized: "shift times")
        case "STAFFING_NOT_CONFIGURED": String(localized: "staffing rules")
        case "NO_ELIGIBLE_EMPLOYEES": String(localized: "people who can work here")
        default: String(localized: "position rules on the web")
        }
    }

    /// What must be finished before a location can close, in the web's words, made shorter for the phone.
    static func blocker(_ code: String) -> String {
        switch code {
        case "SCHEDULE": String(localized: "Ongoing or future shifts. Remove or move them in Schedule, then publish.")
        case "STAFFING_OPENINGS": String(localized: "Future unassigned shifts and their requests. Close them in Schedule.")
        case "OPEN_SHIFT_POSTINGS": String(localized: "Open shifts no one picked up. Withdraw them in Open shifts.")
        case "OPEN_TIME": String(localized: "Someone is still clocked in here. Close their time in Timecards.")
        case "TIME_CORRECTIONS": String(localized: "Time corrections waiting for a decision.")
        case "SHIFT_REQUESTS": String(localized: "Shift requests waiting for a decision in Requests.")
        default: String(localized: "Something else still uses this location. Check it on the web.")
        }
    }
}

/// Add or change one location, close it, or reopen it.
struct LocationSheet: View {
    let store: LocationsStore
    let location: OwnerLocations.Location?
    let saved: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var shortName = ""
    @State private var address = ""
    /// A new location's short name follows its name until the Owner types their own.
    @State private var shortNameTyped = false
    @State private var problem: Problem?
    @State private var lastDraft: LocationDraft?
    @State private var confirmingClose = false
    @State private var discarding = false
    @State private var loaded = false
    @State private var settingShiftTimes = false
    @FocusState private var field: Field?

    enum Field { case name, shortName, address }

    private func draft(active: Bool) -> LocationDraft {
        var draft = location.map(LocationDraft.init(editing:)) ?? LocationDraft()
        draft.name = name; draft.shortName = shortName; draft.address = address; draft.active = active
        return draft
    }
    private var changed: Bool {
        guard loaded else { return false }
        guard let location else { return !(name.isEmpty && address.isEmpty) }
        return trim(name) != location.name || trim(shortName) != location.shortName || trim(address) != (location.address ?? "")
    }
    private var busy: Bool { store.saving }
    private func trim(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        SheetScaffold(title: location == nil ? Text("New location") : Text("Location"),
                      close: { if changed && !busy { discarding = true } else { dismiss() } }) {
            if let location, !location.active {
                Notice(tone: .info, icon: "prohibit", text: Text("Closed. No one can be scheduled here and its Clocker tablets don’t work."))
                    .accessibilityIdentifier("location.closedNote")
            }
            fields
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("location.problem") }
            // Close location sits under the fields, before the setup card: as the form's last item it straddled the
            // pinned Save on an iPhone SE, and taps on it landed on Save's bar (release audit, Dec 12, 2026).
            if let location, location.active {
                VStack(alignment: .leading, spacing: 8) {
                    Button(role: .destructive) { field = nil; confirmingClose = true } label: { Text("Close location") }
                        .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.3)))
                        .disabled(busy)
                        .accessibilityIdentifier("location.close")
                    Text("Closing stops its Clocker tablets at once.")
                        .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                }
            }
            if !store.blockers.isEmpty { blockersCard.dropIn() }
            if let location, location.active, !location.setup.isEmpty { setupCard(location) }
        } action: {
            if let location, !location.active {
                Button { Task { await send(draft(active: true), kind: .reopen) } } label: {
                    CommandLabel(phase: busy ? .busy : .idle) { Text("Reopen location") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: busy))
                .disabled(busy || draft(active: true).problem != nil)
                .accessibilityIdentifier("location.reopen")
            } else {
                Button { Task { await send(draft(active: true), kind: location == nil ? .add : .edit) } } label: {
                    CommandLabel(phase: busy ? .busy : .idle) { location == nil ? Text("Add location") : Text("Save changes") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: busy))
                .disabled(busy || draft(active: true).problem != nil || !changed)
                .accessibilityIdentifier("location.save")
            }
            StillWorking(busy: busy)
        }
        .confirmation(Text("Close \(location?.name ?? "")?"), isPresented: $confirmingClose) {
            Button("Close location", role: .destructive) { Task { await send(draft(active: false), kind: .close) } }
            Button("Keep it open", role: .cancel) {}
        } message: {
            Text("Its Clocker tablets stop working at once, and no one can be scheduled there. Its history stays, and you can reopen it later.")
        }
        .sheet(isPresented: $settingShiftTimes) {
            NavigationStack {
                ShiftTimesView(focus: location?.id)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { settingShiftTimes = false }.accessibilityIdentifier("shiftTimes.done") } }
            }
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: store.blockers)
        .problemFeedback(problem)
        .discardGuard(dirty: changed, busy: busy, asking: $discarding) { dismiss() }
        .onAppear {
            guard !loaded else { return }
            if let location { name = location.name; shortName = location.shortName; address = location.address ?? ""; shortNameTyped = true }
            loaded = true
            if location == nil { field = .name }
        }
    }

    @ViewBuilder private var fields: some View {
        VStack(alignment: .leading, spacing: 16) {
            FieldBox(label: "Name") {
                TextField(text: $name, axis: .vertical) { Text("For example, Plaza Las Américas") }
                    .lineLimit(1...3)
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .submitLabel(.next)
                    .focused($field, equals: .name)
                    .onChange(of: name) { _, now in
                        if now.contains("\n") { name = now.replacingOccurrences(of: "\n", with: ""); field = .shortName; return }
                        if now.count > 160 { name = String(now.prefix(160)) }
                        if !shortNameTyped { shortName = String(trim(name).prefix(48)) }
                    }
                    .padding(.vertical, 12)
                    .accessibilityIdentifier("location.name")
            }
            VStack(alignment: .leading, spacing: 6) {
                FieldBox(label: "Short name") {
                    TextField(text: $shortName, axis: .vertical) { Text("For example, Plaza") }
                        .lineLimit(1...2)
                        .textInputAutocapitalization(.words)
                        .autocorrectionDisabled()
                        .submitLabel(.next)
                        .focused($field, equals: .shortName)
                        .onChange(of: shortName) { _, now in
                            if now.contains("\n") { shortName = now.replacingOccurrences(of: "\n", with: ""); field = .address; return }
                            if now.count > 48 { shortName = String(now.prefix(48)) }
                            if field == .shortName { shortNameTyped = true }
                        }
                        .padding(.vertical, 12)
                        .accessibilityIdentifier("location.shortName")
                }
                Text("Shown where space is tight, like the schedule.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
            }
            VStack(alignment: .leading, spacing: 6) {
                FieldBox(label: "Address (optional)") {
                    TextField(text: $address, axis: .vertical) { Text("Street, town") }
                        .lineLimit(1...4)
                        .textContentType(.fullStreetAddress)
                        .autocorrectionDisabled()
                        .focused($field, equals: .address)
                        .onChange(of: address) { _, now in if now.count > 300 { address = String(now.prefix(300)) } }
                        .padding(.vertical, 12)
                        .accessibilityIdentifier("location.address")
                }
                Text("Your team sees it on their shifts.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
            }
        }
        .card(padding: 18)
    }

    private func setupCard(_ location: OwnerLocations.Location) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Before Fill the week can staff it"))
            ForEach(Array(location.setup.enumerated()), id: \.element) { index, code in
                if index > 0 { RowDivider() }
                if code == "COVERAGE_NOT_CONFIGURED" {
                    Button { settingShiftTimes = true } label: {
                        CardRow(leading: { RowGlyph(name: "clock") }, title: Text("Set shift times"), detail: Text("The hours and how many people each needs"), trailing: {
                            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                        })
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityIdentifier("location.setup.shiftTimes")
                } else {
                    CardRow(leading: { RowGlyph(name: code == "NO_ELIGIBLE_EMPLOYEES" ? "team" : "checklist") },
                            title: Text(verbatim: LocationText.setup(code).capitalizedFirst),
                            detail: code == "NO_ELIGIBLE_EMPLOYEES" ? Text("Choose this location on a person in Team.")
                                : code == "STAFFING_NOT_CONFIGURED" ? Text("In Schedule, under Scheduling setup.") : Text("Set them on the web, in Scheduling rules."),
                            trailing: { EmptyView() })
                        .accessibilityElement(children: .combine)
                }
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("location.setup")
    }

    private var blockersCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Finish these first"))
            ForEach(Array(store.blockers.enumerated()), id: \.element) { index, code in
                if index > 0 { RowDivider() }
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Icon("warning", size: 16).foregroundStyle(NV.Color.amber)
                    Text(verbatim: LocationText.blocker(code)).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
                .accessibilityElement(children: .combine)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("location.blockers")
    }

    private enum Kind { case add, edit, close, reopen }

    private func send(_ next: LocationDraft, kind: Kind) async {
        problem = nil
        store.clearBlockers()
        // The same content sent again (after a lost reply) keeps its operation ID.
        let draft = lastDraft.flatMap { $0.sameContent(as: next) ? $0 : nil } ?? next
        lastDraft = draft
        let title = trim(draft.name)
        switch await store.save(draft) {
        case .success(.done):
            switch kind {
            case .add: saved(String(localized: "Added \(title)."))
            case .edit: saved(String(localized: "Saved \(title)."))
            case .close: saved(String(localized: "Closed \(title). Its Clocker tablets stopped."))
            case .reopen: saved(String(localized: "Reopened \(title)."))
            }
            dismiss()
        case .success(.changed):
            lastDraft = nil
            problem = .refused(String(localized: "Someone changed this location after it loaded. Nothing was saved. Close this and check the latest details."))
        case .success(.refused(let reason)) where reason == "LOCATION_RETIREMENT_BLOCKED":
            problem = .refused(String(localized: "\(title) can’t close yet. It stays open."))
        case .success(.refused):
            problem = .refused(String(localized: "This location can’t change right now. Check it on the web."))
        case .failure(.notFound):
            problem = .refused(String(localized: "This location isn’t there anymore. Close this and check the list."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was saved."))
        case .failure(.denied): problem = .refused(String(localized: "Only the Owner can change locations."))
        case .failure(.invalid): problem = .refused(String(localized: "Check the name, short name and address, then try again."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm it was saved. Try again: it won’t be saved twice."))
        }
    }
}

private extension String {
    var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }
}

/// "No location yet" with a way to add one, for screens that need a location first (Team, Clocker setup, Open shifts).
/// Locations open in their own sheet; `added` reloads the screen underneath when it closes.
struct NoLocationNote: View {
    let text: Text
    var tone: Tone = .info
    let identifier: String
    let added: () async -> Void
    @State private var adding = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Notice(tone: tone, icon: "location", text: text)
            Button { adding = true } label: { HStack(spacing: 8) { Icon("plus", size: 16); Text("Add a location") } }
                .buttonStyle(SurfaceButtonStyle(tint: NV.Color.teal))
                .accessibilityIdentifier(identifier)
        }
        .accessibilityElement(children: .contain)
        .sheet(isPresented: $adding, onDismiss: { Task { await added() } }) {
            NavigationStack {
                LocationsView(startAdding: true)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { adding = false }.accessibilityIdentifier("locations.done") } }
            }
        }
    }
}
