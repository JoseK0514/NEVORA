import SwiftUI
import NevoraEmployeeKit

/// Fill the week (Dec 8, 2026): the web's planner drafts shifts for this week from the staffing needs, availability and
/// approved time off. It never publishes. The sheet asks how to fill and where, then shows what it did and what's still
/// short; the draft itself is the week behind the sheet, which reloads with every answer.
struct FillWeekSheet: View {
    let week: OwnerWeek
    let store: OwnerScheduleStore
    let report: (Outcome) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var mode: FillMode
    /// Nil means every location.
    @State private var locationId: String?
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?
    @State private var result: FillResult?
    @State private var allGaps = false
    @State private var confirmingBuild = false
    /// Shift times or staffing opened from Needs setup, at the location that lacks it.
    @State private var settingUp: SetupTarget?
    struct SetupTarget: Identifiable {
        let locationId: String
        var staffing = false
        var id: String { (staffing ? "staffing:" : "times:") + locationId }
    }

    init(week: OwnerWeek, store: OwnerScheduleStore, report: @escaping (Outcome) -> Void) {
        self.week = week; self.store = store; self.report = report
        _mode = State(initialValue: week.isEmpty ? .buildWeek : .fillGaps)
        let open = week.locations.filter { $0.status != .published }
        // "All locations" can't include a published one, so with one in the week the first draft location is chosen.
        _locationId = State(initialValue: week.locations.count > 1 && open.count < week.locations.count ? open.first?.id : nil)
    }

    /// Locations the planner can work on: a draft, or nothing scheduled yet.
    private var open: [WeekLocation] { week.locations.filter { $0.status != .published } }
    private var published: [WeekLocation] { week.locations.filter { $0.status == .published } }
    private var allowsAll: Bool { published.isEmpty }
    /// Draft shifts that Build the whole week may move or remove, in the location it will work on.
    private var replacing: Int {
        guard mode == .buildWeek else { return 0 }
        return week.shifts.filter { $0.state == .draft && (locationId == nil || $0.locationId == locationId) }.count
    }

    var body: some View {
        SheetScaffold(title: Text("Fill the week"), close: { dismiss() }) {
            if let result {
                resultView(result).transition(.inPlace)
            } else {
                form.transition(.inPlace)
            }
        }
        .motion(Motion.arrive, value: problem)
        .motion(Motion.arrive, value: result)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .interactiveDismissDisabled(phase == .busy)
        .sheet(item: $settingUp) { target in
            NavigationStack {
                Group {
                    if target.staffing { StaffingView(focus: target.locationId) } else { ShiftTimesView(focus: target.locationId) }
                }
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { settingUp = nil }.accessibilityIdentifier("shiftTimes.done") } }
            }
        }
        .confirmation(Text("Rebuild the draft?"), isPresented: $confirmingBuild) {
            Button("Build the draft") { Task { await fill() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            replacing == 1 ? Text("1 draft shift can move or be removed. Published shifts don’t change.")
                : Text("\(replacing) draft shifts can move or be removed. Published shifts don’t change.")
        }
    }

    // MARK: Before

    @ViewBuilder private var form: some View {
        Text("NEVORA drafts shifts for \(Format.weekRange(week.weekStart)) from your staffing needs, people’s availability and approved time off. Nothing is published: you review the draft first.")
            .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
        VStack(alignment: .leading, spacing: 0) {
            choice(.fillGaps, title: Text("Fill open spots"),
                   detail: Text("Keeps every shift and adds people where you’re short."))
            RowDivider()
            choice(.buildWeek, title: Text("Build the whole week"),
                   detail: Text("Plans the draft from your staffing needs. It can move or remove draft shifts."))
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.fill.modes")
        if week.locations.count > 1 { locationField }
        if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("owner.fill.problem") }
        VStack(spacing: 10) {
            Button { if replacing > 0 { confirmingBuild = true } else { Task { await fill() } } } label: {
                CommandLabel(phase: phase) { mode == .fillGaps ? Text("Fill open spots") : Text("Build the draft") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
            .disabled(phase != .idle || (locationId == nil && !allowsAll) || open.isEmpty)
            .accessibilityIdentifier("owner.fill.run")
            StillWorking(busy: phase == .busy)
        }
        .padding(.top, 4)
    }

    private func choice(_ value: FillMode, title: Text, detail: Text) -> some View {
        let selected = mode == value
        return Button { withMotion(Motion.arrive) { mode = value; problem = nil } } label: {
            HStack(alignment: .top, spacing: 14) {
                RadioMark(selected: selected).padding(.top, 1)
                VStack(alignment: .leading, spacing: 3) {
                    title.font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    detail.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                }
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 14)
            .frame(minHeight: 64)
            .contentShape(Rectangle())
        }
        .buttonStyle(BareButtonStyle())
        .disabled(phase != .idle)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier("owner.fill.mode.\(value == .fillGaps ? "gaps" : "build")")
        .feedback(.selection, trigger: selected) { _, now in now }
    }

    private var locationField: some View {
        let name = locationId.flatMap { id in week.locations.first { $0.id == id }?.name }
        return VStack(alignment: .leading, spacing: 0) {
            Menu {
                Picker(selection: $locationId) {
                    if allowsAll { Text("All locations").tag(String?.none) }
                    ForEach(open) { Text(verbatim: $0.name).tag(Optional($0.id)) }
                } label: { EmptyView() }
            } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Location").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                        Group { if let name { Text(verbatim: name) } else { Text("All locations") } }
                            .font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).multilineTextAlignment(.leading)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron)
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                .contentShape(Rectangle())
            }
            .disabled(phase != .idle)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text("Location"))
            .accessibilityValue(name.map { Text(verbatim: $0) } ?? Text("All locations"))
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("owner.fill.location")
            if !published.isEmpty {
                RowDivider()
                Text(published.count == 1
                     ? "\(published[0].name) is published, so NEVORA leaves it as it is."
                     : "\(ListFormatter.localizedString(byJoining: published.map(\.name))) are published, so NEVORA leaves them as they are.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
                    .accessibilityIdentifier("owner.fill.published")
            }
        }
        .card(padding: 0)
    }

    // MARK: After

    @ViewBuilder private func resultView(_ result: FillResult) -> some View {
        let words = FillWords.headline(result)
        Note(tone: words.tone, title: Text(verbatim: words.title), detail: Text(verbatim: words.detail))
            .card(padding: 16)
            .accessibilityIdentifier("owner.fill.result")
            .onAppear { UIAccessibility.post(notification: .announcement, argument: words.title) }
        if result.status != .invalid { figures(result) }
        if !result.gaps.isEmpty { gaps(result) }
        if !result.setupExceptions.isEmpty { setup(result) }
        if !result.warnings.isEmpty { warnings(result) }
        Button { dismiss() } label: { result.changed ? Text("See the draft") : Text("Back to the schedule") }
            .buttonStyle(PrimaryButtonStyle())
            .padding(.top, 4)
            .accessibilityIdentifier("owner.fill.done")
    }

    private func figures(_ result: FillResult) -> some View {
        let s = result.summary
        let parts = [s.added == 1 ? String(localized: "1 added") : String(localized: "\(s.added) added"),
                     s.removed == 0 ? nil : s.removed == 1 ? String(localized: "1 removed") : String(localized: "\(s.removed) removed"),
                     s.preserved == 0 ? nil : s.preserved == 1 ? String(localized: "1 kept") : String(localized: "\(s.preserved) kept")]
        return VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: Dotted.join(parts)).font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
                .fixedSize(horizontal: false, vertical: true)
            Group {
                if let shown = s.coverage.shown { Text("\((Double(shown) / 100).formatted(.percent)) of scheduled time is fully staffed") } else { Text("No staffing needs set") }
            }
            .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card(padding: 18)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("owner.fill.figures")
    }

    private func gaps(_ result: FillResult) -> some View {
        let list = result.orderedGaps
        let shown = allGaps ? list : Array(list.prefix(5))
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Still short"), stacksTrailing: true) { CountPill(count: list.count) }
            ForEach(Array(shown.enumerated()), id: \.offset) { index, gap in
                if index > 0 { RowDivider() }
                CardRow(leading: { RowGlyph(name: gap.missingLead ? "lead" : "team", tone: .warning) },
                        title: Text(verbatim: "\(Format.weekday(gap.date, style: .abbreviated)) · \(Format.shiftRange(gap.startTime, gap.endTime))"),
                        detail: Text(verbatim: FillWords.gap(gap, week: week))) { EmptyView() }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("owner.fill.gap.\(index)")
            }
            if list.count > shown.count {
                RowDivider()
                Button { withMotion(Motion.arrive) { allGaps = true } } label: {
                    Text("Show all \(list.count)").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                        .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
                        .padding(.horizontal, NV.Space.inset)
                        .contentShape(Rectangle())
                }
                .buttonStyle(BareButtonStyle())
                .accessibilityIdentifier("owner.fill.gaps.all")
                .transition(.inPlace)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.fill.gaps")
    }

    private func setup(_ result: FillResult) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Needs setup"), stacksTrailing: true) { CountPill(count: result.setupExceptions.count) }
            ForEach(Array(result.setupExceptions.enumerated()), id: \.offset) { index, place in
                if index > 0 { RowDivider() }
                CardRow(leading: { RowGlyph(name: "location") },
                        title: Text(verbatim: week.locations.first { $0.id == place.locationId }?.name ?? String(localized: "A location")),
                        detail: Text(verbatim: FillWords.setupOrder(place.issues.map(\.code)).map(FillWords.setup).joined(separator: "\n"))) { EmptyView() }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("owner.fill.setup.\(index)")
            }
            Text("NEVORA skipped these. Finish their setup, then fill the week again.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, NV.Space.inset).padding(.top, 4).padding(.bottom, 4)
            // Shift times and staffing are set here on the phone (Dec 10, 2026); the rest of the setup stays on the web.
            if let place = result.setupExceptions.first(where: { $0.issues.contains { $0.code == "STAFFING_NOT_CONFIGURED" } }) {
                Button { settingUp = SetupTarget(locationId: place.locationId, staffing: true) } label: {
                    HStack(spacing: 8) { Icon("team", size: 16); Text("Set staffing").fixedSize(horizontal: false, vertical: true) }
                        .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                        .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
                        .padding(.horizontal, NV.Space.inset).contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.fill.setup.staffing")
            }
            if let place = result.setupExceptions.first(where: { $0.issues.contains { $0.code == "COVERAGE_NOT_CONFIGURED" } }) {
                Button { settingUp = SetupTarget(locationId: place.locationId) } label: {
                    HStack(spacing: 8) { Icon("clock", size: 16); Text("Set shift times").fixedSize(horizontal: false, vertical: true) }
                        .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                        .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
                        .padding(.horizontal, NV.Space.inset).contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.fill.setup.shiftTimes")
            }
            Spacer().frame(height: 12)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.fill.setup")
    }

    private func warnings(_ result: FillResult) -> some View {
        let counts = Dictionary(grouping: result.warnings, by: \.code).mapValues(\.count)
        let codes = counts.keys.sorted()
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Check before you publish"), stacksTrailing: true) { CountPill(count: result.warnings.count) }
            ForEach(Array(codes.enumerated()), id: \.offset) { index, code in
                if index > 0 { RowDivider() }
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Icon("warning", size: 14).foregroundStyle(NV.Color.amber)
                    Text(verbatim: ShiftWords.reason(code)).font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 8)
                    if let count = counts[code], count > 1 {
                        Text(verbatim: "\(count)").font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
                    }
                }
                .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
                .accessibilityElement(children: .combine)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.fill.warnings")
    }

    // MARK: Send

    private func fill() async {
        problem = nil
        phase = .busy
        switch await store.fill(week.weekStart, mode: mode, locationId: week.locations.count > 1 ? locationId : nil) {
        case .success(.done(let value)):
            phase = .done
            if let text = FillWords.reported(value) { report(.done(text)) }
            try? await Task.sleep(for: .milliseconds(500))
            withMotion(Motion.arrive) { result = value }
            phase = .idle
        case .success(.changed):
            phase = .idle
            problem = .refused(String(localized: "The schedule changed while NEVORA was working, so nothing was saved. Try again."))
        case .success(.notDraft(let names)):
            phase = .idle
            problem = .refused(names.isEmpty
                ? String(localized: "This week is published. Fill the week works only on a draft.")
                : String(localized: "\(ListFormatter.localizedString(byJoining: names)) is published. Fill the week works only on a draft, so choose another location."))
        case .success(.unknown):
            phase = .idle
            problem = .unconfirmed(String(localized: "NEVORA couldn’t confirm whether the draft changed. Close this and check the week before you try again."))
        case .failure(.denied):
            phase = .idle
            problem = .refused(String(localized: "You can’t change this schedule anymore. Ask an owner to check whether the draft changed."))
        case .failure(.invalid):
            phase = .idle
            problem = .refused(String(localized: "This week can’t be filled as it is. Close this, refresh the schedule and try again."))
        case .failure:
            phase = .idle
            problem = .unconfirmed(String(localized: "NEVORA couldn’t confirm whether the draft changed. Close this and check the week before you try again."))
        }
    }
}

/// The words for a planner's answer, in the Owner's language. The server's own messages are English, so the app
/// speaks from the codes.
enum FillWords {
    struct Headline { let tone: Tone; let title: String; let detail: String }

    static func headline(_ result: FillResult) -> Headline {
        let added = result.summary.added
        switch result.status {
        case .complete where result.changed:
            return Headline(tone: .success, title: String(localized: "The draft is ready"),
                            detail: String(localized: "Every staffing need is covered. Review the week, then publish."))
        case .complete:
            return Headline(tone: .success, title: String(localized: "Nothing to fill"),
                            detail: String(localized: "The draft already covers every staffing need."))
        case .partial where added == 0 && !result.changed:
            return Headline(tone: .warning, title: String(localized: "No one could be added"),
                            detail: String(localized: "No one available fits the open spots. They’re listed below."))
        case .partial:
            return Headline(tone: .warning, title: String(localized: "Draft saved, with spots still open"),
                            detail: String(localized: "Review what’s still short below, then publish when it’s ready."))
        case .limit:
            return Headline(tone: .warning, title: String(localized: "Draft saved before NEVORA finished"),
                            detail: String(localized: "It reached its search limit. Review what’s still short below."))
        case .invalid:
            return Headline(tone: .info, title: String(localized: "Nothing was filled"),
                            detail: String(localized: "These locations need setup first."))
        case .unknown:
            return Headline(tone: .info, title: String(localized: "The draft was updated"),
                            detail: String(localized: "Review the week before you publish."))
        }
    }

    /// The line the Schedule keeps after the sheet closes, only when the draft changed.
    static func reported(_ result: FillResult) -> String? {
        guard result.changed else { return nil }
        let s = result.summary
        if s.removed > 0 {
            return String(localized: "The draft changed: \(s.added) added, \(s.removed) removed. Review the week, then publish.")
        }
        return s.added == 1 ? String(localized: "Added 1 shift to the draft. Review the week, then publish.")
            : String(localized: "Added \(s.added) shifts to the draft. Review the week, then publish.")
    }

    static func gap(_ gap: FillResult.Gap, week: OwnerWeek) -> String {
        var parts: [String?] = []
        if week.locations.count > 1 { parts.append(week.locations.first { $0.id == gap.locationId }?.name) }
        if gap.positions.isEmpty {
            if gap.missingStaff > 0 { parts.append(gap.missingStaff == 1 ? String(localized: "1 more person") : String(localized: "\(gap.missingStaff) more people")) }
        } else {
            for position in gap.positions {
                let name = week.positions.first { $0.id == position.positionId }?.name ?? String(localized: "A position")
                parts.append(String(localized: "\(name): \(position.missing) more"))
            }
        }
        if gap.missingLead { parts.append(String(localized: "Needs a lead")) }
        return Dotted.join(parts)
    }

    /// One line per thing to finish, in the order the web's setup page asks for them.
    static func setupOrder(_ codes: [String]) -> [String] {
        let order = ["WORKSPACE_INACTIVE", "LOCATION_INACTIVE", "STAFFING_NOT_CONFIGURED", "COVERAGE_NOT_CONFIGURED", "POSITION_REQUIREMENT_INVALID", "NO_ELIGIBLE_EMPLOYEES"]
        let known = order.filter(codes.contains)
        return known.isEmpty ? ["OTHER"] : known
    }

    static func setup(_ code: String) -> String {
        switch code {
        case "STAFFING_NOT_CONFIGURED": String(localized: "Set minimum staffing and the lead rule.")
        case "COVERAGE_NOT_CONFIGURED": String(localized: "Add at least one shift time.")
        case "POSITION_REQUIREMENT_INVALID": String(localized: "Fix a position in a coverage period.")
        case "NO_ELIGIBLE_EMPLOYEES": String(localized: "Choose who can work here.")
        case "LOCATION_INACTIVE": String(localized: "This location isn’t active.")
        case "WORKSPACE_INACTIVE": String(localized: "The company isn’t active.")
        default: String(localized: "Review the scheduling setup.")
        }
    }
}
