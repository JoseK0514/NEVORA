import SwiftUI
import NevoraEmployeeKit

/// Staffing per location (Dec 10, 2026, the web's Scheduling rules > Staffing per location): how many people a shift
/// needs when its shift time doesn't say, and whether every shift needs a Lead. Fill the week needs both.
struct StaffingView: View {
    var store: ScheduleSettingsStore?
    /// Open straight to one location (from Fill the week's "Needs setup").
    var focus: String? = nil
    @Environment(AppModel.self) private var app
    @State private var own: ScheduleSettingsStore?
    @State private var editing: OwnerScheduleSettings.Staffing?
    @State private var saved: String?
    @State private var opened = false

    private var current: ScheduleSettingsStore? { store ?? own }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let current { content(current) } else { RowsSkeleton(rows: 3) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Staffing"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await current?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: current?.settings.value)
        .motion(Motion.arrive, value: saved)
        .feedback(.done, trigger: saved) { _, now in now != nil }
        .sheet(item: $editing) { staffing in
            if let current { StaffingSheet(store: current, staffing: staffing) { text in withMotion(Motion.arrive) { saved = text } } }
        }
        .task {
            if store == nil && own == nil { own = ScheduleSettingsStore(app: app) }
            if current?.settings.value == nil { await current?.load() }
            if let focus, !opened, let match = current?.settings.value?.staffing.first(where: { $0.locationId == focus }) { opened = true; editing = match }
        }
        .accessibilityIdentifier("owner.staffing")
    }

    @ViewBuilder private func content(_ store: ScheduleSettingsStore) -> some View {
        if let read = store.settings.value {
            if let error = store.settings.error {
                StaleNote(error: error, stale: Text("Staffing didn’t refresh.")) { await store.load() }
            }
            if let saved { Notice(tone: .success, text: Text(verbatim: saved)).dropIn().accessibilityIdentifier("staffing.saved") }
            Text("Fill the week uses these when a shift time doesn’t say how many people it needs.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
            if read.staffing.isEmpty {
                NoLocationNote(text: Text("Add a location first. Staffing belongs to a location."), identifier: "staffing.addLocation") { await store.load() }
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(read.staffing.enumerated()), id: \.element.id) { index, staffing in
                        if index > 0 { RowDivider() }
                        let detail = StaffingText.detail(staffing)
                        Button { saved = nil; editing = staffing } label: {
                            CardRow(leading: { EmptyView() }, title: Text(verbatim: staffing.name), detail: Text(verbatim: detail), stacksTrailing: true) {
                                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                            }
                        }
                        .buttonStyle(RowPressStyle())
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(Text(verbatim: "\(staffing.name), \(detail)"))
                        .accessibilityAddTraits(.isButton)
                        .accessibilityIdentifier("staffing.row.\(staffing.locationId)")
                    }
                }
                .padding(.vertical, 4)
                .card(padding: 0)
                .arrive(0)
            }
        } else if let error = store.settings.error {
            LoadProblem(error: error, failed: Text("Staffing didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 3)
        }
    }
}

enum StaffingText {
    /// "3 people per shift · Lead on every shift", or "Not set yet".
    static func detail(_ staffing: OwnerScheduleSettings.Staffing) -> String {
        guard let people = staffing.people, let lead = staffing.lead else { return String(localized: "Not set yet. Fill the week skips it.") }
        let count = people == 1 ? String(localized: "1 person per shift") : String(localized: "\(people) people per shift")
        return Dotted.join([count, lead ? String(localized: "Lead on every shift") : String(localized: "No Lead needed")])
    }
}

/// People per shift and the Lead rule for one location.
struct StaffingSheet: View {
    let store: ScheduleSettingsStore
    let staffing: OwnerScheduleSettings.Staffing
    let saved: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var people = 1
    @State private var lead = false
    @State private var problem: Problem?
    @State private var lastDraft: StaffingDraft?
    @State private var discarding = false
    @State private var loaded = false

    private var changed: Bool { loaded && (people != staffing.people || lead != staffing.lead) }

    var body: some View {
        SheetScaffold(title: Text("Staffing"), close: { if changed && !store.saving { discarding = true } else { dismiss() } }) {
            Text(verbatim: staffing.name).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink2)
            VStack(alignment: .leading, spacing: 16) {
                CountStepper(label: Text("People per shift"), detail: Text("When a shift time doesn’t say."), value: $people, range: 1...100, identifier: "staffing.people")
                RowDivider(inset: 0)
                Toggle(isOn: $lead) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Every shift needs a Lead").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                        Text("Fill the week makes one person on each shift the Lead.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                .tint(NV.Color.teal)
                .frame(minHeight: NV.target)
                .accessibilityIdentifier("staffing.lead")
            }
            .card(padding: 18)
            if !staffing.isSet {
                Notice(tone: .info, text: Text("This location isn’t set yet. Saving sets both."))
            }
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("staffing.problem") }
        } action: {
            Button { Task { await send() } } label: {
                CommandLabel(phase: store.saving ? .busy : .idle) { Text("Save staffing") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.saving))
            .disabled(store.saving || !changed)
            .accessibilityIdentifier("staffing.save")
            StillWorking(busy: store.saving)
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .discardGuard(dirty: changed, busy: store.saving, asking: $discarding) { dismiss() }
        .onAppear {
            guard !loaded else { return }
            people = staffing.people ?? 1; lead = staffing.lead ?? false; loaded = true
        }
    }

    private func send() async {
        problem = nil
        let next = StaffingDraft(staffing, people: people, lead: lead)
        let draft = lastDraft.flatMap { $0.expectedVersion == next.expectedVersion && $0.people == next.people && $0.lead == next.lead ? $0 : nil } ?? next
        lastDraft = draft
        switch await store.save(draft) {
        case .success(.done):
            saved(String(localized: "Saved staffing for \(staffing.name)."))
            dismiss()
        case .success(.changed):
            lastDraft = nil
            problem = .refused(String(localized: "Someone changed this staffing after it loaded. Nothing was saved. Close this and check the latest."))
        case .success(.refused):
            problem = .refused(String(localized: "\(staffing.name) is closed, so its staffing can’t change."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was saved."))
        case .failure(.denied): problem = .refused(String(localized: "Only the Owner can change staffing."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm it was saved. Try again: it won’t be saved twice."))
        }
    }
}

/// How trades and cover requests are approved, and how long before a shift they must be asked and finished (the web's
/// Scheduling rules > Shift requests). Owner only; each kind saves on its own, checked against its revision.
struct RequestPolicyView: View {
    let store: ScheduleSettingsStore
    @State private var editing: Scope?
    @State private var saved: String?

    struct Scope: Identifiable, Hashable {
        let id: String
        var title: Text { id == "swap" ? Text("Trades") : Text("Cover requests") }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                content
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Shift requests"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store.settings.value)
        .motion(Motion.arrive, value: saved)
        .feedback(.done, trigger: saved) { _, now in now != nil }
        .sheet(item: $editing) { scope in
            if let requests = store.settings.value?.requests {
                RequestPolicySheet(store: store, scope: scope, policy: scope.id == "swap" ? requests.swap : requests.coverage) { text in
                    withMotion(Motion.arrive) { saved = text }
                }
            }
        }
        .task { if store.settings.value == nil { await store.load() } }
        .accessibilityIdentifier("owner.requestPolicy")
    }

    @ViewBuilder private var content: some View {
        if let read = store.settings.value {
            if let error = store.settings.error {
                StaleNote(error: error, stale: Text("Shift requests didn’t refresh.")) { await store.load() }
            }
            if let saved { Notice(tone: .success, text: Text(verbatim: saved)).dropIn().accessibilityIdentifier("requestPolicy.saved") }
            Text("Until a rule is set, trades and cover requests wait for a manager.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
            if let requests = read.requests {
                VStack(alignment: .leading, spacing: 0) {
                    row(Scope(id: "swap"), requests.swap)
                    RowDivider()
                    row(Scope(id: "coverage"), requests.coverage)
                }
                .padding(.vertical, 4)
                .card(padding: 0)
                .arrive(0)
            } else {
                StatePanel(tone: .warning, title: Text("The request rules didn’t load."), message: Text("Pull down to try again, or check them on the web."))
            }
        } else if let error = store.settings.error {
            LoadProblem(error: error, failed: Text("Shift requests didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 2)
        }
    }

    private func row(_ scope: Scope, _ policy: OwnerScheduleSettings.RequestPolicy) -> some View {
        let detail = PolicyText.summary(policy)
        return Button { saved = nil; editing = scope } label: {
            CardRow(leading: { RowGlyph(name: scope.id == "swap" ? "swap" : "pickUp") }, title: scope.title, detail: Text(verbatim: detail), stacksTrailing: true) {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            }
        }
        .buttonStyle(RowPressStyle())
        .accessibilityIdentifier("requestPolicy.\(scope.id)")
    }
}

enum PolicyText {
    static func mode(_ mode: String?) -> String {
        switch mode {
        case "AUTOMATIC_WHEN_VALID": String(localized: "Approved automatically")
        case "MANAGER_REVIEW": String(localized: "A manager reviews")
        default: String(localized: "Not set yet")
        }
    }

    /// "Approved automatically · Ask 1 day before · Finish 2 h before".
    static func summary(_ policy: OwnerScheduleSettings.RequestPolicy) -> String {
        Dotted.join([mode(policy.mode),
                     policy.askMinutes.map { String(localized: "Ask \(before($0))") },
                     policy.finishMinutes.map { String(localized: "Finish \(before($0))") }])
    }

    /// "1 day before", "2 h before", "90 min before", "up to the start".
    static func before(_ minutes: Int) -> String {
        if minutes == 0 { return String(localized: "up to the start") }
        if minutes % 1440 == 0 { let d = minutes / 1440; return d == 1 ? String(localized: "1 day before") : String(localized: "\(d) days before") }
        if minutes % 60 == 0 { return String(localized: "\(minutes / 60) h before") }
        return String(localized: "\(minutes) min before")
    }

    /// The deadlines offered, as the web's minutes. Another saved value stays offered as it is.
    static let presets = [0, 30, 60, 120, 240, 480, 720, 1440, 2880, 4320, 10080]
}

/// One kind's rule: how requests are approved, and the two deadlines.
struct RequestPolicySheet: View {
    let store: ScheduleSettingsStore
    let scope: RequestPolicyView.Scope
    let policy: OwnerScheduleSettings.RequestPolicy
    let saved: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft: RequestPolicyDraft?
    @State private var lastDraft: RequestPolicyDraft?
    @State private var problem: Problem?
    @State private var discarding = false

    private var changed: Bool {
        guard let draft else { return false }
        return draft.mode != policy.mode || draft.askMinutes != policy.askMinutes || draft.finishMinutes != policy.finishMinutes
    }

    var body: some View {
        SheetScaffold(title: scope.title, close: { if changed && !store.saving { discarding = true } else { dismiss() } }) {
            if let binding = Binding($draft) {
                modes(binding)
                deadlines(binding)
                if binding.wrappedValue.problem == "order" {
                    Text("“Finish at least” can’t be more hours before than “Ask at least”. Choose the same or fewer hours.")
                        .font(NV.Font.meta).foregroundStyle(NV.Color.red).fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("requestPolicy.order")
                }
                Text("Requests already sent keep their earlier deadline.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
            }
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("requestPolicy.problem") }
        } action: {
            Button { Task { await send() } } label: {
                CommandLabel(phase: store.saving ? .busy : .idle) { Text("Save rule") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.saving))
            .disabled(store.saving || !changed || draft?.problem != nil)
            .accessibilityIdentifier("requestPolicy.save")
            StillWorking(busy: store.saving)
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.swap, value: draft)
        .problemFeedback(problem)
        .discardGuard(dirty: changed, busy: store.saving, asking: $discarding) { dismiss() }
        .onAppear { if draft == nil { draft = RequestPolicyDraft(scope: scope.id, from: policy) } }
    }

    private func modes(_ draft: Binding<RequestPolicyDraft>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("How requests are approved"))
            option(draft, nil, Text("Not set yet"), Text("Requests wait for a manager."), id: "none")
            RowDivider()
            option(draft, "AUTOMATIC_WHEN_VALID", Text("Automatically"), Text("When the request passes every schedule rule."), id: "automatic")
            RowDivider()
            option(draft, "MANAGER_REVIEW", Text("A manager reviews"), Text("A manager approves or declines each one."), id: "review")
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
    }

    private func option(_ draft: Binding<RequestPolicyDraft>, _ mode: String?, _ title: Text, _ detail: Text, id: String) -> some View {
        let on = draft.wrappedValue.mode == mode
        return Button { draft.wrappedValue.mode = mode } label: {
            CardRow(leading: { EmptyView() }, title: title, detail: detail, trailing: {
                Icon("check", size: 18).foregroundStyle(NV.Color.teal).opacity(on ? 1 : 0)
            })
        }
        .buttonStyle(RowPressStyle())
        .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
        .accessibilityIdentifier("requestPolicy.mode.\(id)")
    }

    private func deadlines(_ draft: Binding<RequestPolicyDraft>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            deadline(Text("Ask at least"), draft.askMinutes, id: "ask")
            RowDivider(inset: 0)
            deadline(Text("Finish at least"), draft.finishMinutes, id: "finish")
        }
        .card(padding: 18)
    }

    private func deadline(_ label: Text, _ value: Binding<Int?>, id: String) -> some View {
        let options = (PolicyText.presets + [value.wrappedValue].compactMap { $0 }).reduce(into: [Int]()) { if !$0.contains($1) { $0.append($1) } }.sorted()
        return Menu {
            Button { value.wrappedValue = nil } label: { Text("Not decided") }
            ForEach(options, id: \.self) { minutes in
                Button { value.wrappedValue = minutes } label: { Text(verbatim: PolicyText.before(minutes).capitalizedSentence) }
            }
        } label: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    label.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                    Text(verbatim: value.wrappedValue.map { PolicyText.before($0).capitalizedSentence } ?? String(localized: "Not decided"))
                        .font(NV.Font.body).foregroundStyle(value.wrappedValue == nil ? NV.Color.grey : NV.Color.ink)
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron)
            }
            .frame(minHeight: NV.touch)
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("requestPolicy.\(id)")
    }

    private func send() async {
        guard let next = draft else { return }
        problem = nil
        let draft = lastDraft.flatMap { $0.expectedRevision == next.expectedRevision && $0.mode == next.mode && $0.askMinutes == next.askMinutes && $0.finishMinutes == next.finishMinutes ? $0 : nil } ?? next
        lastDraft = draft
        switch await store.save(draft) {
        case .success(.done):
            saved(scope.id == "swap" ? String(localized: "Saved the rule for trades.") : String(localized: "Saved the rule for cover requests."))
            dismiss()
        case .success(.changed):
            lastDraft = nil
            problem = .refused(String(localized: "Someone changed this rule after it loaded. Nothing was saved. Close this and check the latest."))
        case .success(.refused):
            problem = .refused(String(localized: "Choose how requests are approved or a deadline before saving."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was saved."))
        case .failure(.denied): problem = .refused(String(localized: "Only the Owner can change this rule."))
        case .failure(.invalid): problem = .refused(String(localized: "Check the deadlines, then try again."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm it was saved. Try again: it won’t be saved twice."))
        }
    }
}

private extension String {
    var capitalizedSentence: String { prefix(1).uppercased() + dropFirst() }
}
