import SwiftUI
import NevoraEmployeeKit

/// Team updates on iPhone (Dec 10, 2026), on the web's own routes `/api/mobile/v1/{owner|employee}/updates/…`. An
/// Employee reads the updates sent to them and taps Got it; the Owner writes one for everyone or one location and sees
/// who confirmed. Updates stay behind the company's switch, the first-release gate and the retention hold: while any of
/// them holds, the server answers "turned off" and these screens say so.

// MARK: - Shared words

enum TeamUpdateWords {
    static func when(_ date: Date?, timeZone: String) -> String? {
        guard let date else { return nil }
        return "\(Format.instantDayLong(date, timeZone: timeZone)) · \(Format.clock(date, timeZone: timeZone))"
    }

    static func audience(_ audience: TeamUpdate.Audience?, places: [TeamUpdateContext.Place]) -> String {
        switch audience {
        case .everyone?: String(localized: "Everyone")
        case .location(let id)?: places.first { $0.id == id }?.label ?? String(localized: "One location")
        case .other?, nil: String(localized: "Selected people")
        }
    }

    static func confirmProblem(_ outcome: TeamUpdateOutcome) -> Problem? {
        switch outcome {
        case .done: nil
        case .changed: .refused(String(localized: "This update changed. Read it again, then tap Got it."))
        case .refused: .refused(String(localized: "You can’t confirm this update anymore."))
        case .unknown: .unconfirmed(String(localized: "NEVORA couldn’t confirm this. Trying again is safe: it never counts twice."))
        }
    }

    static func failure(_ error: APIError, nothing: String) -> Problem {
        if error == .notFound { return .refused(String(localized: "Team updates are turned off.")) }
        return ShiftWords.writeProblem(error, nothing: nothing)
    }
}

/// The panel every updates screen shows while the company has updates turned off.
private struct UpdatesOff: View {
    let owner: Bool
    var body: some View {
        StatePanel(tone: .info, icon: "prohibit", title: Text("Team updates are turned off"),
                   message: owner ? Text("They aren’t available for your company yet. Nothing was sent.")
                                  : Text("Your employer hasn’t turned on team updates."))
            .accessibilityIdentifier("updates.off")
    }
}

/// Which update a notice opened, if any.
struct UpdatesFocus: Identifiable, Equatable {
    let target: String?
    var id: String { target ?? "all" }
}

// MARK: - Employee

/// The updates sent to this person, opened from a notice in the inbox or from More. The one a notice points at comes first.
struct EmployeeUpdatesSheet: View {
    var focus: String?
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var store: TeamUpdatesStore?
    @State private var problem: Problem?
    @State private var confirmed: String?

    var body: some View {
        SheetScaffold(title: Text("Team updates"), close: { dismiss() }) {
            if let store { content(store) } else { RowsSkeleton(rows: 2) }
        }
        .motion(Motion.arrive, value: store?.list.value)
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .feedback(.done, trigger: confirmed) { _, new in new != nil }
        .task {
            if store == nil { store = TeamUpdatesStore(app: app, owner: false) }
            await store?.load()
            // Seeing an update that doesn't need Got it reads it, as tapping Mark as read does on the web.
            await store?.markShownRead()
        }
        .accessibilityIdentifier("updates.employee")
    }

    @ViewBuilder private func content(_ store: TeamUpdatesStore) -> some View {
        if let list = store.list.value {
            if let error = store.list.error {
                StaleNote(error: error, stale: Text("Team updates didn’t refresh.")) { await store.load() }
            }
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("updates.problem") }
            if store.off {
                UpdatesOff(owner: false)
            } else if list.updates.isEmpty {
                Moment(art: .allCaughtUp, title: Text("No team updates"),
                       message: Text("When your employer sends an update, it shows here."))
                    .padding(.top, 12)
                    .accessibilityIdentifier("updates.empty")
            } else {
                ForEach(Array(ordered(list).enumerated()), id: \.element.id) { index, update in
                    UpdateCard(update: update, timeZone: list.timeZone ?? TimeZone.current.identifier,
                               busy: store.confirming == update.id, disabled: store.confirming != nil) {
                        Task { await confirm(update, store: store) }
                    }
                    .arrive(index).transition(.inPlace)
                }
            }
        } else if let error = store.list.error {
            LoadProblem(error: error, failed: Text("Team updates didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 2)
        }
    }

    /// Waiting first, newest next; the one a notice opened goes to the top.
    private func ordered(_ list: TeamUpdateList) -> [TeamUpdate] {
        let all = list.ordered
        guard let focus, let index = all.firstIndex(where: { $0.id == focus }) else { return all }
        var rest = all
        let first = rest.remove(at: index)
        return [first] + rest
    }

    private func confirm(_ update: TeamUpdate, store: TeamUpdatesStore) async {
        problem = nil
        switch await store.confirm(update) {
        case .success(let outcome):
            problem = TeamUpdateWords.confirmProblem(outcome)
            if outcome == .done { confirmed = update.id }
        case .failure(let error):
            problem = TeamUpdateWords.failure(error, nothing: String(localized: "Your Got it wasn’t sent."))
        }
    }
}

/// One update for the person it was sent to: its title, when it came, the message, and Got it when it asks for one.
private struct UpdateCard: View {
    let update: TeamUpdate
    let timeZone: String
    let busy: Bool
    let disabled: Bool
    let confirm: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Icon("megaphone", size: 16).foregroundStyle(update.needsConfirmation ? NV.Color.amber : NV.Color.teal)
                    .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }
                    .accessibilityHidden(true)
                Text(verbatim: update.title).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
            }
            if let when = TeamUpdateWords.when(update.publishedAt, timeZone: timeZone) {
                Text(verbatim: when).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
            Text(verbatim: update.body).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
            footer
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("updates.item.\(update.id)")
    }

    @ViewBuilder private var footer: some View {
        if let confirmedAt = update.confirmedAt {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Icon("checkCircle", size: 14).foregroundStyle(NV.Color.teal).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
                Text("You confirmed it \(TeamUpdateWords.when(confirmedAt, timeZone: timeZone) ?? "")")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("updates.confirmed.\(update.id)")
        } else if update.canConfirm {
            VStack(alignment: .leading, spacing: 8) {
                if update.needsConfirmation {
                    Text("Your employer asked you to confirm you read this.")
                        .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                }
                Button(action: confirm) { CommandLabel(phase: busy ? .busy : .idle) { Text("Got it") } }
                    .buttonStyle(update.needsConfirmation ? AnyButtonStyle(PrimaryButtonStyle(busy: busy)) : AnyButtonStyle(SecondaryButtonStyle()))
                    .disabled(disabled)
                    .accessibilityLabel(Text("Got it, \(update.title)"))
                    .accessibilityIdentifier("updates.gotIt.\(update.id)")
            }
            .padding(.top, 4)
        }
    }
}

/// More's row for an Employee: shown once updates load and are on.
struct EmployeeUpdatesRow: View {
    @Environment(AppModel.self) private var app
    @State private var store: TeamUpdatesStore?
    @State private var open = false

    var body: some View {
        // A stack, not a Group: a Group with nothing in it runs no task, so the row could never appear.
        VStack(spacing: 0) {
            if let store, let list = store.list.value, !store.off {
                Button { open = true } label: {
                    CardRow(leading: { RowGlyph(name: "megaphone", tone: list.waitingCount > 0 ? .warning : nil) },
                            title: Text("Team updates"),
                            detail: list.waitingCount > 0 ? Text("\(list.waitingCount) to confirm") : Text("Messages from your employer")) {
                        HStack(spacing: 10) {
                            if list.waitingCount > 0 { CountPill(count: list.waitingCount) }
                            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                        }
                    }
                }
                .buttonStyle(RowPressStyle())
                .card(padding: 0)
                .accessibilityIdentifier("more.updates")
            }
        }
        .task {
            if store == nil { store = TeamUpdatesStore(app: app, owner: false) }
            await store?.load()
        }
        .sheet(isPresented: $open, onDismiss: { Task { await store?.load() } }) { EmployeeUpdatesSheet() }
    }
}

// MARK: - Owner

/// The Owner's updates: write one, and see who confirmed each. From Manage, or as a sheet from a notice.
struct OwnerUpdatesView: View {
    var focus: String?
    @Environment(AppModel.self) private var app
    @State private var store: TeamUpdatesStore?
    @State private var writing = false
    @State private var outcome: Outcome?
    @State private var opened: String?
    @State private var followedFocus = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 3) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Team updates"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value }
        .motion(Motion.arrive, value: store?.list.value)
        .motion(Motion.arrive, value: outcome)
        .feedback(.done, trigger: outcome) { _, new in if case .done = new { true } else { false } }
        .problemFeedback(problem)
        .task {
            if store == nil { store = TeamUpdatesStore(app: app, owner: true) }
            await store?.load()
            if store?.off == false, store?.context.value == nil { await store?.loadContext() }
            if !followedFocus, let focus, let update = store?.list.value?.updates.first(where: { $0.id == focus }) {
                followedFocus = true
                opened = update.id
            }
        }
        .sheet(isPresented: $writing) {
            if let store { WriteUpdateSheet(store: store) { outcome = $0 } }
        }
        .navigationDestination(item: $opened) { id in
            if let store, let update = store.list.value?.updates.first(where: { $0.id == id }) { OwnerUpdateDetail(update: update, store: store) }
        }
        .accessibilityIdentifier("owner.updates")
    }

    private var problem: Problem? { if case .problem(let problem) = outcome { problem } else { nil } }

    @ViewBuilder private func content(_ store: TeamUpdatesStore) -> some View {
        if let list = store.list.value {
            if let error = store.list.error {
                StaleNote(error: error, stale: Text("Team updates didn’t refresh.")) { await store.load() }
            }
            if let outcome { result(outcome).dropIn().accessibilityIdentifier("updates.outcome") }
            if store.off {
                UpdatesOff(owner: true)
            } else {
                Button { outcome = nil; writing = true } label: { HStack(spacing: 8) { Icon("plus", size: 18); Text("Write an update") } }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(store.sending)
                    .accessibilityIdentifier("updates.write")
                    .arrive(0).transition(.inPlace)
                if list.updates.isEmpty {
                    Moment(art: .nothingYet, title: Text("No updates yet"),
                           message: Text("Send your team a message. Ask them to confirm, and see who read it."))
                        .padding(.top, 12)
                        .accessibilityIdentifier("updates.empty")
                } else {
                    sentCard(list, places: store.context.value?.locations ?? []).arrive(1).transition(.inPlace)
                }
            }
        } else if let error = store.list.error {
            LoadProblem(error: error, failed: Text("Team updates didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 3)
        }
    }

    @ViewBuilder private func result(_ outcome: Outcome) -> some View {
        switch outcome {
        case .done(let text): StatePanel(tone: .success, icon: "checkCircle", title: Text(verbatim: text))
        case .problem(let problem): ProblemNote(problem: problem)
        }
    }

    private func sentCard(_ list: TeamUpdateList, places: [TeamUpdateContext.Place]) -> some View {
        let zone = list.timeZone ?? TimeZone.current.identifier
        let updates = list.updates.sorted { ($0.publishedAt ?? .distantPast) > ($1.publishedAt ?? .distantPast) }
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Sent"))
            ForEach(Array(updates.enumerated()), id: \.element.id) { index, update in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                Button { opened = update.id } label: {
                    CardRow(leading: { RowGlyph(name: "megaphone") }, title: Text(verbatim: update.title),
                            detail: detail(update, places: places, zone: zone)) {
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    }
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("updates.sent.\(update.id)")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("updates.sent")
    }

    private func detail(_ update: TeamUpdate, places: [TeamUpdateContext.Place], zone: String) -> Text {
        let to = Text(verbatim: Dotted.join([TeamUpdateWords.audience(update.audience, places: places),
                                             TeamUpdateWords.when(update.publishedAt, timeZone: zone) ?? ""].filter { !$0.isEmpty }))
        guard update.confirmation != .none, update.recipientCount > 0 else { return to }
        let done = update.confirmedCount == update.recipientCount
        return to + Text(verbatim: "\n")
            + Text("\(update.confirmedCount) of \(update.recipientCount) confirmed").foregroundStyle(done ? NV.Color.teal : NV.Color.ink2)
    }
}

/// The Owner's sheet when a notice opens an update: the same screen in its own stack, with a way to close.
struct OwnerUpdatesSheet: View {
    let focus: String?
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            OwnerUpdatesView(focus: focus)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button { dismiss() } label: { Text("Close") }.accessibilityIdentifier("sheet.close")
                    }
                }
        }
    }
}

/// One sent update: the message, and who confirmed it and who hasn't yet.
private struct OwnerUpdateDetail: View {
    let update: TeamUpdate
    let store: TeamUpdatesStore

    private var current: TeamUpdate { store.list.value?.updates.first { $0.id == update.id } ?? update }
    private var zone: String { store.list.value?.timeZone ?? TimeZone.current.identifier }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                message
                people
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Update"))
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await Task { await store.load() }.value }
        .accessibilityIdentifier("updates.detail")
    }

    private var message: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: current.title).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Text(verbatim: Dotted.join([TeamUpdateWords.audience(current.audience, places: store.context.value?.locations ?? []),
                                        TeamUpdateWords.when(current.publishedAt, timeZone: zone) ?? ""].filter { !$0.isEmpty }))
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
            Text(verbatim: current.body).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card()
    }

    @ViewBuilder private var people: some View {
        let recipients = current.recipients ?? []
        if current.confirmation == .none {
            Notice(tone: .info, icon: "info", text: recipients.isEmpty ? Text("You didn’t ask them to confirm this update.")
                                                                     : Text("Sent to \(recipients.count) people. You didn’t ask them to confirm."))
                .padding(.horizontal, 4)
                .accessibilityIdentifier("updates.detail.noConfirm")
        } else if recipients.isEmpty {
            Notice(tone: .info, icon: "info", text: Text("Who confirmed shows here once people get this update."))
                .padding(.horizontal, 4)
        } else {
            let waiting = recipients.filter { $0.confirmedAt == nil }.sorted { $0.name < $1.name }
            let done = recipients.filter { $0.confirmedAt != nil }.sorted { ($0.confirmedAt ?? .distantPast) > ($1.confirmedAt ?? .distantPast) }
            VStack(alignment: .leading, spacing: 0) {
                CardHeader(title: Text("\(done.count) of \(recipients.count) confirmed"))
                if !waiting.isEmpty {
                    group(Text("Not yet"), waiting, id: "updates.detail.waiting")
                }
                if !done.isEmpty {
                    if !waiting.isEmpty { RowDivider() }
                    group(Text("Confirmed"), done, id: "updates.detail.confirmed")
                }
                Spacer().frame(height: 6)
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("updates.detail.people")
        }
    }

    private func group(_ title: Text, _ people: [TeamUpdate.Recipient], id: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            title.font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                .padding(.horizontal, NV.Space.inset).padding(.top, 10).padding(.bottom, 2)
                .accessibilityAddTraits(.isHeader)
            ForEach(people) { person in
                let parts = person.name.split(separator: " ", maxSplits: 1).map(String.init)
                CardRow(leading: { Initials(first: parts.first ?? "", last: parts.dropFirst().first ?? "", muted: person.confirmedAt == nil) },
                        title: Text(verbatim: person.name),
                        detail: person.confirmedAt.flatMap { TeamUpdateWords.when($0, timeZone: zone) }.map { Text(verbatim: $0) }) { EmptyView() }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("\(id).\(person.employeeId)")
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier(id)
    }
}

// MARK: - Writing one

private struct WriteUpdateSheet: View {
    let store: TeamUpdatesStore
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft = TeamUpdateDraft()
    @State private var discarding = false
    @State private var checking = false
    @State private var ready: TeamUpdatePreview?
    @State private var asking = false
    @State private var problem: Problem?
    /// After an unknown answer the same update goes again unchanged, so a retry can never send it twice.
    @State private var locked = false
    @FocusState private var focus: Field?
    private enum Field { case title, body }

    private var dirty: Bool { !draft.title.isEmpty || !draft.body.isEmpty }
    private var busy: Bool { checking || store.sending }

    var body: some View {
        SheetScaffold(title: Text("Write an update"), close: { if dirty && !busy { discarding = true } else if !busy { dismiss() } }) {
            Text("It goes to everyone you pick, in the app and by notification.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            switch store.context {
            case .loaded(let context): form(context)
            case .failed(let error, let previous):
                if let previous { form(previous) } else if error == .notFound { UpdatesOff(owner: true) }
                else { LoadProblem(error: error, failed: Text("Your locations didn’t load.")) { await store.loadContext() } }
            default: RowsSkeleton(rows: 3)
            }
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("updates.sheet.problem") }
        } action: {
            Button { Task { await check() } } label: {
                CommandLabel(phase: busy ? .busy : .idle) { locked ? Text("Send again") : Text("Send update") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: busy))
            .disabled(!draft.isComplete || busy || store.context.value == nil)
            .accessibilityIdentifier("updates.sheet.send")
            StillWorking(busy: busy)
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .discardGuard(dirty: dirty, busy: busy, asking: $discarding) { dismiss() }
        .confirmation(Text("Send this update?"), isPresented: $asking) {
            Button("Send update") { if let ready { Task { await send(ready) } } }
            Button("Keep editing", role: .cancel) { ready = nil }
        } message: {
            if let ready { ready.count == 1 ? Text("It goes to 1 person.") : Text("It goes to \(ready.count) people.") }
        }
        .task { if store.context.value == nil { await store.loadContext() } }
    }

    private func form(_ context: TeamUpdateContext) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                audienceField(context)
                RowDivider()
                Toggle(isOn: $draft.askToConfirm) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Ask them to confirm").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                        Text("They tap Got it, and you see who read it").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .tint(NV.Color.teal)
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                .accessibilityIdentifier("updates.sheet.confirm")
            }
            .card(padding: 0)
            .disabled(locked)

            field(Text("Title"), text: $draft.title, limit: TeamUpdateDraft.titleLimit, hint: Text("For example, Closed on Monday"),
                  lines: 1...3, which: .title, id: "updates.sheet.title")
            field(Text("Message"), text: $draft.body, limit: TeamUpdateDraft.bodyLimit, hint: Text("What your team needs to know"),
                  lines: 4...12, which: .body, id: "updates.sheet.body")
        }
    }

    private func audienceField(_ context: TeamUpdateContext) -> some View {
        let label: String = switch draft.audience {
        case .everyone: String(localized: "Everyone")
        case .location(let id): context.locations.first { $0.id == id }?.label ?? String(localized: "One location")
        }
        return Menu {
            Picker(selection: Binding(get: { draft.audience }, set: { draft.audience = $0; ready = nil })) {
                Text("Everyone").tag(TeamUpdateDraft.Audience.everyone)
                ForEach(context.locations) { Text(verbatim: $0.label).tag(TeamUpdateDraft.Audience.location($0.id)) }
            } label: { EmptyView() }
        } label: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Send to").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    Text(verbatim: label).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron)
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
            .contentShape(Rectangle())
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Send to"))
        .accessibilityValue(Text(verbatim: label))
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("updates.sheet.audience")
    }

    private func field(_ title: Text, text: Binding<String>, limit: Int, hint: Text, lines: ClosedRange<Int>, which: Field, id: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            FieldHeader(title: title, count: text.wrappedValue.count, limit: limit)
            TextField(text: Binding(get: { text.wrappedValue }, set: { text.wrappedValue = String($0.prefix(limit)); ready = nil }),
                      prompt: Text(verbatim: ""), axis: .vertical) { title }
                .wrappingHint(hint, showing: text.wrappedValue.isEmpty)
                .lineLimit(lines)
                .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                .padding(.horizontal, 14).padding(.vertical, 12)
                .background(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(NV.Color.card))
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                    .strokeBorder(focus == which ? NV.Color.teal : NV.Color.fieldEdge.opacity(0.5), lineWidth: focus == which ? 2 : 1))
                .textInputAutocapitalization(.sentences)
                .focused($focus, equals: which)
                .disabled(locked)
                .accessibilityIdentifier(id)
        }
    }

    /// First the server counts who gets it; the Owner confirms that number before anything is sent.
    private func check() async {
        focus = nil
        problem = nil
        if locked, let ready { await send(ready); return }
        checking = true
        defer { checking = false }
        switch await store.preview(draft) {
        case .success(.ready(let preview)):
            if preview.count == 0 {
                problem = .refused(String(localized: "No one is in this audience yet. Pick another, or add people on the web."))
            } else {
                ready = preview
                asking = true
            }
        case .success(.refused):
            problem = .refused(String(localized: "This update can’t go to that audience. Check who it goes to, then try again."))
        case .failure(let error):
            problem = TeamUpdateWords.failure(error, nothing: String(localized: "Nothing was sent."))
        }
    }

    private func send(_ preview: TeamUpdatePreview) async {
        problem = nil
        switch await store.send(draft, preview: preview) {
        case .success(.done):
            report(.done(preview.count == 1 ? String(localized: "Update sent to 1 person.")
                                            : String(localized: "Update sent to \(preview.count) people.")))
            dismiss()
        case .success(.changed):
            locked = false
            ready = nil
            draft = TeamUpdateDraft(audience: draft.audience, title: draft.title, body: draft.body, askToConfirm: draft.askToConfirm)
            problem = .refused(String(localized: "Your team changed since you checked. Send again to see who gets it now."))
        case .success(.refused):
            locked = false
            ready = nil
            problem = .refused(String(localized: "NEVORA couldn’t send this update. You may not manage that location anymore."))
        case .success(.unknown):
            locked = true
            ready = preview
            problem = .unconfirmed(String(localized: "NEVORA couldn’t confirm it was sent. Sending again is safe: it never goes out twice."))
        case .failure(let error):
            if error == .offline { locked = true; ready = preview }
            problem = TeamUpdateWords.failure(error, nothing: String(localized: "Nothing was sent."))
        }
    }
}
