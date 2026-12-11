import SwiftUI
import NevoraEmployeeKit

/// Breaks and time off for the Owner (Dec 10, 2026), from Manage. Break types are what Clocker offers when someone
/// starts a break; their minutes are a reference for the timer, never a rule. Time-off policies: the name, how long a
/// full day is, and on or off. The earn rate and carryover cap are shown but change only on the web, where the balance
/// rules live.

enum PolicyWords {
    static func category(_ category: BreakType.Category) -> Text {
        switch category {
        case .rest: Text("Rest")
        case .meal: Text("Meal")
        case .other: Text("Other")
        }
    }

    /// Exact to the quarter hour: 465 minutes is "7.75 h", never a rounded "7.8 h" (Codex Build 9 verification, Dec 10,
    /// 2026).
    static func hours(_ minutes: Int) -> String {
        let value = (Double(minutes) / 60).formatted(.number.precision(.fractionLength(0...2)).locale(Format.locale))
        return "\(value)\u{00A0}h"
    }

    /// `offInline`: at accessibility sizes "Off" ends the detail line instead of sitting beside it, so the detail keeps
    /// whole words (a beside-label left "Descans-o" in Spanish at the largest text).
    static func breakDetail(_ type: BreakType, offInline: Bool = false) -> Text {
        let length = type.targetMinutes.map { Text("\($0) min reference") } ?? Text("No set length")
        let parts = [category(type.category), length] + (offInline && !type.active ? [Text("Off").foregroundStyle(NV.Color.ink2)] : [])
        return parts.dropFirst().reduce(parts[0]) { $0 + Text(verbatim: " · ") + $1 }
    }

    /// The row's end: "Off" with a grey dot when it's turned off, then the chevron. The words stay at full contrast.
    @ViewBuilder static func trailing(on: Bool, offInline: Bool = false) -> some View {
        HStack(spacing: 10) {
            if !on && !offInline { StatusChip(text: "Off", tone: .off) }
            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
        }
    }

    static func policyDetail(_ policy: TimeOffPolicy, offInline: Bool = false) -> Text {
        var parts = [Text("\(hours(policy.fullDayMinutes)) a day")]
        parts.append(policy.earnedMinutesPer100Hours > 0 ? Text("earns \(hours(policy.earnedMinutesPer100Hours)) per 100 h worked") : Text("no accrual rate"))
        if offInline && !policy.enabled { parts.append(Text("Off").foregroundStyle(NV.Color.ink2)) }
        return parts.dropFirst().reduce(parts[0]) { $0 + Text(verbatim: " · ") + $1 }
    }

    static func outcome(_ outcome: CommandOutcome, saved: String) -> Outcome {
        switch outcome {
        case .done: .done(saved)
        case .changed: .problem(.refused(String(localized: "Someone changed this since you opened it. The list is up to date now; open it again.")))
        case .refused(let reason) where reason == "duplicate_name":
            .problem(.refused(String(localized: "A break type already uses this name. Edit that one, or pick another name.")))
        case .refused: .problem(.refused(String(localized: "NEVORA couldn’t save this. Check it on the web.")))
        case .unknown: .problem(.unconfirmed(String(localized: "NEVORA couldn’t confirm the save. Saving again is safe: it never saves twice.")))
        }
    }

    static func failure(_ error: APIError) -> Outcome {
        switch error {
        case .denied: .problem(.refused(String(localized: "Only the owner can change these settings.")))
        case .notFound: .problem(.refused(String(localized: "This setting isn’t available anymore.")))
        case .invalid: .problem(.refused(String(localized: "Check the name and the minutes, then save again.")))
        default: .problem(ShiftWords.writeProblem(error, nothing: String(localized: "Nothing was saved.")))
        }
    }
}

struct OwnerPoliciesView: View {
    @Environment(AppModel.self) private var app
    @State private var store: OwnerPoliciesStore?
    @State private var editingBreak: BreakEdit?
    @State private var editingPolicy: TimeOffPolicy?
    @State private var outcome: Outcome?
    @Environment(\.dynamicTypeSize) private var typeSize

    struct BreakEdit: Identifiable { let type: BreakType?; var id: String { type?.id ?? "new" } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let outcome { result(outcome).dropIn().accessibilityIdentifier("policies.outcome") }
                if let store {
                    breaks(store).arrive(0)
                    policies(store).arrive(1)
                } else {
                    RowsSkeleton(rows: 4)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Breaks and time off"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await load() }.value }
        .motion(Motion.arrive, value: outcome)
        .feedback(.done, trigger: outcome) { _, new in if case .done = new { true } else { false } }
        .task {
            if store == nil { store = OwnerPoliciesStore(app: app) }
            await load()
        }
        .sheet(item: $editingBreak) { edit in
            if let store { BreakTypeSheet(type: edit.type, store: store) { outcome = $0 } }
        }
        .sheet(item: $editingPolicy) { policy in
            if let store { PolicySheet(policy: policy, store: store) { outcome = $0 } }
        }
        .accessibilityIdentifier("owner.policies")
    }

    private func load() async {
        guard let store else { return }
        async let breaks: Void = store.loadBreakTypes()
        async let policies: Void = store.loadPolicies()
        _ = await (breaks, policies)
    }

    @ViewBuilder private func result(_ outcome: Outcome) -> some View {
        switch outcome {
        case .done(let text): StatePanel(tone: .success, icon: "checkCircle", title: Text(verbatim: text))
        case .problem(let problem): ProblemNote(problem: problem)
        }
    }

    // MARK: Breaks

    @ViewBuilder private func breaks(_ store: OwnerPoliciesStore) -> some View {
        if let types = store.breakTypes.value {
            if let error = store.breakTypes.error {
                StaleNote(error: error, stale: Text("Break types didn’t refresh.")) { await store.loadBreakTypes() }
            }
            if store.breaksOff {
                StatePanel(tone: .info, icon: "prohibit", title: Text("Breaks are turned off"),
                           message: Text("Turn on Breaks on the web, in Settings, to set them up here."))
                    .accessibilityIdentifier("policies.breaks.off")
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    CardHeader(title: Text("Breaks"))
                    Text("What Clocker offers when someone starts a break. Minutes are a reference for the timer: they never end a break or change pay.")
                        .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, NV.Space.inset).padding(.bottom, 6)
                    ForEach(types) { type in
                        RowDivider(inset: NV.Space.inset + 52)
                        Button { outcome = nil; editingBreak = BreakEdit(type: type) } label: {
                            // An Off chip, not a dimmed row: at 70% the grey detail fell to 2.8:1 (Codex audit, Dec 10, 2026).
                            CardRow(leading: { RowGlyph(name: "coffee") }, title: Text(verbatim: type.name), detail: PolicyWords.breakDetail(type, offInline: typeSize.isAccessibilitySize)) {
                                PolicyWords.trailing(on: type.active, offInline: typeSize.isAccessibilitySize)
                            }
                        }
                        .buttonStyle(RowPressStyle())
                        .accessibilityIdentifier("policies.break.\(type.id)")
                    }
                    RowDivider()
                    Button { outcome = nil; editingBreak = BreakEdit(type: nil) } label: {
                        HStack(spacing: 8) { Icon("plus", size: 16); Text("Add a break type") }
                            .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                            .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
                    }
                    .buttonStyle(RowPressStyle())
                    .disabled(store.saving)
                    .accessibilityIdentifier("policies.break.add")
                    Spacer().frame(height: 6)
                }
                .card(padding: 0)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("policies.breaks")
            }
        } else if let error = store.breakTypes.error {
            LoadProblem(error: error, failed: Text("Break types didn’t load.")) { await store.loadBreakTypes() }
        } else {
            RowsSkeleton(rows: 2)
        }
    }

    // MARK: Time off

    @ViewBuilder private func policies(_ store: OwnerPoliciesStore) -> some View {
        if let list = store.policies.value {
            if let error = store.policies.error {
                StaleNote(error: error, stale: Text("Time-off policies didn’t refresh.")) { await store.loadPolicies() }
            }
            if list.isEmpty {
                Notice(tone: .info, icon: "timeOff", text: Text("Set up time-off policies on the web first. Then you can change their name, full day and on or off here."))
                    .padding(.horizontal, 4)
                    .accessibilityIdentifier("policies.timeOff.empty")
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    CardHeader(title: Text("Time off"))
                    ForEach(Array(list.enumerated()), id: \.element.id) { index, policy in
                        if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                        Button { outcome = nil; editingPolicy = policy } label: {
                            CardRow(leading: { RowGlyph(name: "timeOff") }, title: Text(verbatim: policy.label), detail: PolicyWords.policyDetail(policy, offInline: typeSize.isAccessibilitySize)) {
                                PolicyWords.trailing(on: policy.enabled, offInline: typeSize.isAccessibilitySize)
                            }
                        }
                        .buttonStyle(RowPressStyle())
                        .accessibilityIdentifier("policies.policy.\(policy.code)")
                    }
                    Spacer().frame(height: 6)
                }
                .card(padding: 0)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("policies.timeOff")
            }
        } else if let error = store.policies.error {
            LoadProblem(error: error, failed: Text("Time-off policies didn’t load.")) { await store.loadPolicies() }
        } else {
            RowsSkeleton(rows: 2)
        }
    }
}

// MARK: - Break type sheet

private struct BreakTypeSheet: View {
    let type: BreakType?
    let store: OwnerPoliciesStore
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft: BreakTypeDraft
    @State private var opened: BreakTypeDraft
    @State private var discarding = false
    @State private var problem: Problem?
    @State private var showErrors = false
    /// After an unknown answer the same save goes again unchanged.
    @State private var locked = false
    @FocusState private var naming: Bool

    init(type: BreakType?, store: OwnerPoliciesStore, report: @escaping (Outcome) -> Void) {
        self.type = type; self.store = store; self.report = report
        let draft = BreakTypeDraft(editing: type)
        _draft = State(initialValue: draft); _opened = State(initialValue: draft)
    }

    private var dirty: Bool { draft != opened }

    var body: some View {
        SheetScaffold(title: type == nil ? Text("Add a break type") : Text("Edit break type"),
                      close: { if dirty && !store.saving { discarding = true } else if !store.saving { dismiss() } }) {
            VStack(alignment: .leading, spacing: 6) {
                FieldHeader(title: Text("Name"), count: draft.name.count, limit: BreakTypeDraft.nameLimit)
                TextField(text: Binding(get: { draft.name }, set: { draft.name = String($0.prefix(BreakTypeDraft.nameLimit)) }),
                          prompt: Text(verbatim: "")) { Text("Name") }
                    .wrappingHint(Text("For example, Lunch"), showing: draft.name.isEmpty)
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                    .padding(.horizontal, 14).frame(minHeight: 50)
                    .background(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(NV.Color.card))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                        .strokeBorder(naming ? NV.Color.teal : NV.Color.fieldEdge.opacity(0.5), lineWidth: naming ? 2 : 1))
                    .focused($naming)
                    .textInputAutocapitalization(.sentences)
                    .submitLabel(.done)
                    // Held while a save is out or unconfirmed: a retry must send the same draft under the same operation
                    // (Codex Build 9 verification, Dec 10, 2026).
                    .disabled(locked || store.saving)
                    .accessibilityIdentifier("policies.breakSheet.name")
                if showErrors && draft.problem == .name {
                    Text("Give the break a name, up to 80 characters.").font(NV.Font.meta).foregroundStyle(NV.Color.red)
                        .accessibilityIdentifier("policies.breakSheet.nameError")
                }
            }
            SegmentedChoice(label: Text("Kind of break"), selection: $draft.category,
                            options: BreakType.Category.allCases.map { .init(value: $0, title: PolicyWords.category($0)) },
                            id: "policies.breakSheet.category")
                .disabled(locked || store.saving)
            VStack(alignment: .leading, spacing: 0) {
                Toggle(isOn: Binding(get: { draft.targetMinutes != nil }, set: { draft.targetMinutes = $0 ? (draft.targetMinutes ?? 15) : nil })) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Reference length").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                        Text("Clocker shows the time left. The break ends only when the person ends it.")
                            .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .tint(NV.Color.teal)
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                .accessibilityIdentifier("policies.breakSheet.hasLength")
                if let minutes = draft.targetMinutes {
                    RowDivider()
                    // NEVORA's own − and + buttons, as on Staffing, in place of the system stepper.
                    CountStepper(label: Text("Length"), value: Binding(get: { minutes }, set: { draft.targetMinutes = $0 }),
                                 range: 5...240, identifier: "policies.breakSheet.minutes", step: 5,
                                 display: { String(localized: "\($0) min") })
                        .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                }
                RowDivider()
                Toggle(isOn: $draft.active) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Offer on Clocker").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                        Text("Turned off, it leaves Clocker. Breaks already recorded keep it.")
                            .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .tint(NV.Color.teal)
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                .accessibilityIdentifier("policies.breakSheet.active")
            }
            .card(padding: 0)
            .disabled(locked || store.saving)
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("policies.breakSheet.problem") }
        } action: {
            Button { Task { await save() } } label: {
                CommandLabel(phase: store.saving ? .busy : .idle) { locked ? Text("Save again") : Text("Save") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.saving))
            .disabled(store.saving || (!dirty && !locked))
            .accessibilityIdentifier("policies.breakSheet.save")
            StillWorking(busy: store.saving)
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .discardGuard(dirty: dirty, busy: store.saving, asking: $discarding) { dismiss() }
    }

    private func save() async {
        naming = false
        problem = nil
        guard draft.problem == nil else { showErrors = true; return }
        let saved = type == nil ? String(localized: "Break type added.") : String(localized: "Break type saved.")
        switch await store.save(draft) {
        case .success(.unknown):
            locked = true
            problem = .unconfirmed(String(localized: "NEVORA couldn’t confirm the save. Saving again is safe: it never saves twice."))
        case .success(let outcome):
            locked = false
            switch PolicyWords.outcome(outcome, saved: saved) {
            case .done(let text): report(.done(text)); dismiss()
            case .problem(let found): problem = found
            }
        case .failure(let error):
            if error == .offline { locked = true }
            if case .problem(let found) = PolicyWords.failure(error) { problem = found }
        }
    }
}

// MARK: - Policy sheet

private struct PolicySheet: View {
    let policy: TimeOffPolicy
    let store: OwnerPoliciesStore
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var draft: TimeOffPolicyDraft
    @State private var discarding = false
    @State private var problem: Problem?
    @State private var locked = false
    @FocusState private var naming: Bool

    init(policy: TimeOffPolicy, store: OwnerPoliciesStore, report: @escaping (Outcome) -> Void) {
        self.policy = policy; self.store = store; self.report = report
        _draft = State(initialValue: TimeOffPolicyDraft(editing: policy))
    }

    private var dirty: Bool { draft.label != policy.label || draft.enabled != policy.enabled || draft.fullDayMinutes != policy.fullDayMinutes }

    var body: some View {
        SheetScaffold(title: Text(verbatim: policy.label), close: { if dirty && !store.saving { discarding = true } else if !store.saving { dismiss() } }) {
            VStack(alignment: .leading, spacing: 6) {
                FieldHeader(title: Text("Name"), count: draft.label.count, limit: TimeOffPolicyDraft.labelLimit)
                TextField(text: Binding(get: { draft.label }, set: { draft.label = String($0.prefix(TimeOffPolicyDraft.labelLimit)) }),
                          prompt: Text(verbatim: "")) { Text("Name") }
                    .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                    .padding(.horizontal, 14).frame(minHeight: 50)
                    .background(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous).fill(NV.Color.card))
                    .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
                        .strokeBorder(naming ? NV.Color.teal : NV.Color.fieldEdge.opacity(0.5), lineWidth: naming ? 2 : 1))
                    .focused($naming)
                    .disabled(locked || store.saving)
                    .accessibilityIdentifier("policies.policySheet.name")
            }
            VStack(alignment: .leading, spacing: 0) {
                CountStepper(label: Text("Full day"), value: $draft.fullDayMinutes, range: 15...1440,
                             identifier: "policies.policySheet.fullDay", step: 15, display: PolicyWords.hours)
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                RowDivider()
                Toggle(isOn: $draft.enabled) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("On").font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                        Text("Turned off, it leaves the request form. Balances and history stay.")
                            .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .tint(NV.Color.teal)
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                .accessibilityIdentifier("policies.policySheet.enabled")
            }
            .card(padding: 0)
            .disabled(locked || store.saving)
            VStack(alignment: .leading, spacing: 0) {
                readOnly(Text("Earn rate"), policy.earnedMinutesPer100Hours > 0
                         ? Text("\(PolicyWords.hours(policy.earnedMinutesPer100Hours)) per 100 h worked") : Text("No company accrual rate"))
                RowDivider()
                readOnly(Text("Carryover"), policy.carryoverCapMinutes > 0
                         ? Text("Up to \(PolicyWords.hours(policy.carryoverCapMinutes)) into the next year") : Text("No company carryover allowance"))
                Text("Change these on the web, where the balance rules are.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 12)
            }
            .card(padding: 0)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("policies.policySheet.readOnly")
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("policies.policySheet.problem") }
        } action: {
            Button { Task { await save() } } label: {
                CommandLabel(phase: store.saving ? .busy : .idle) { locked ? Text("Save again") : Text("Save") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: store.saving))
            .disabled(store.saving || !draft.isValid || (!dirty && !locked))
            .accessibilityIdentifier("policies.policySheet.save")
            StillWorking(busy: store.saving)
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .discardGuard(dirty: dirty, busy: store.saving, asking: $discarding) { dismiss() }
    }

    private func readOnly(_ label: Text, _ value: Text) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            label.font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            value.font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 8)
        .accessibilityElement(children: .combine)
    }

    private func save() async {
        naming = false
        problem = nil
        switch await store.save(draft) {
        case .success(.unknown):
            locked = true
            problem = .unconfirmed(String(localized: "NEVORA couldn’t confirm the save. Saving again is safe: it never saves twice."))
        case .success(let outcome):
            locked = false
            switch PolicyWords.outcome(outcome, saved: String(localized: "Time-off policy saved.")) {
            case .done(let text): report(.done(text)); dismiss()
            case .problem(let found): problem = found
            }
        case .failure(let error):
            if error == .offline { locked = true }
            if case .problem(let found) = PolicyWords.failure(error) { problem = found }
        }
    }
}
