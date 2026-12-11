import SwiftUI
import NevoraEmployeeKit

/// Coverage (Dec 10, 2026, the web's Find cover): the week's open spots from today on, by location, each with the people
/// the schedule rules allow, best fit first. Adding one is an ordinary new shift, checked again by the server.
struct CoverageView: View {
    let week: String
    let schedule: OwnerScheduleStore
    @Environment(AppModel.self) private var app
    @State private var store: CoverageStore?
    @State private var asking: Pick?
    @State private var saved: String?
    @State private var problem: Problem?

    struct Pick: Identifiable, Equatable {
        let location: OwnerCoverage.Location
        let gap: OwnerCoverage.Gap
        let person: OwnerCoverage.Candidate
        var id: String { gap.id + "|" + person.employeeId }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 4) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Open spots"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.coverage.value)
        .motion(Motion.arrive, value: saved)
        .motion(Motion.arrive, value: problem)
        .feedback(.done, trigger: saved) { _, now in now != nil }
        .problemFeedback(problem)
        .confirmation(asking.map { Text("Add \($0.person.name)?") } ?? Text(verbatim: ""), isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } })) {
            Button("Add shift") { if let pick = asking { Task { await fill(pick) } } }
            Button("Cancel", role: .cancel) { asking = nil }
        } message: {
            if let pick = asking {
                Text(verbatim: confirmText(pick))
            }
        }
        .task {
            if store == nil { store = CoverageStore(app: app, week: week) }
            if store?.coverage.value == nil { await store?.load() }
        }
        .accessibilityIdentifier("owner.coverage")
    }

    @ViewBuilder private func content(_ store: CoverageStore) -> some View {
        Text("Week of \(Format.weekRange(week)). Spots no one fills yet, from today on, with the people the schedule rules allow, best fit first.")
            .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 4)
        if let all = store.coverage.value {
            let read = current(all)
            if let error = store.coverage.error {
                StaleNote(error: error, stale: Text("Open spots didn’t refresh.")) { await store.load() }
            }
            if let saved { Notice(tone: .success, text: Text(verbatim: saved)).dropIn().accessibilityIdentifier("coverage.saved") }
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("coverage.problem") }
            if read.ended > 0 {
                Text(read.ended == 1 ? "1 spot earlier today ended unfilled." : "\(read.ended) spots earlier today ended unfilled.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
                    .accessibilityIdentifier("coverage.ended")
            }
            if read.locations.isEmpty {
                StatePanel(tone: .success, icon: "checkCircle", title: read.ended > 0 ? Text("No open spots ahead.") : Text("Every spot is filled."),
                           message: read.ended > 0 ? Text("Nothing is open from now to the end of this week.") : Text("Nothing is open from today to the end of this week."))
                    .arrive(0)
                    .accessibilityIdentifier("coverage.empty")
            } else {
                ForEach(Array(read.locations.enumerated()), id: \.element.id) { index, location in
                    card(location, store: store).arrive(min(index, 3))
                }
            }
        } else if let error = store.coverage.error {
            LoadProblem(error: error, failed: Text("Open spots didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 4)
        }
    }

    /// The open spots still ahead. A window that already ended today isn't something to fill, so it leaves the list and
    /// the count and is mentioned once instead (Codex Build 9 verification, Dec 10, 2026: 7–11 AM showed "2 open" at
    /// 6:15 PM). One that has started but not ended stays: there's still time to cover the rest.
    private func current(_ coverage: OwnerCoverage) -> (locations: [OwnerCoverage.Location], ended: Int) {
        // The company's zone, from the week Schedule already read; the phone's own zone only if that isn't there.
        let zone = schedule.week(week).value.flatMap { TimeZone(identifier: $0.timeZone) } ?? .current
        var calendar = Calendar(identifier: .gregorian); calendar.timeZone = zone
        let now = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: .now)
        let today = String(format: "%04d-%02d-%02d", now.year ?? 0, now.month ?? 0, now.day ?? 0)
        let minutesNow = (now.hour ?? 0) * 60 + (now.minute ?? 0)
        func minutes(_ clock: String) -> Int? {
            let parts = clock.split(separator: ":").compactMap { Int($0) }
            return parts.count >= 2 ? parts[0] * 60 + parts[1] : nil
        }
        let yesterday = calendar.date(byAdding: .day, value: -1, to: .now).map {
            let d = calendar.dateComponents([.year, .month, .day], from: $0)
            return String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0)
        } ?? ""
        func over(_ gap: OwnerCoverage.Gap) -> Bool {
            // Yesterday's overnight window (22:00–06:00) is still on until it ends this morning (Codex RC audit, Dec 10).
            if gap.date == yesterday, let start = minutes(gap.startTime), let end = minutes(gap.endTime), end < start {
                return end <= minutesNow
            }
            if gap.date < today { return true }
            guard gap.date == today, let start = minutes(gap.startTime), let end = minutes(gap.endTime), end > start else { return false }
            return end <= minutesNow // An overnight window (ending at or after midnight) is still ahead today.
        }
        var ended = 0
        let locations: [OwnerCoverage.Location] = coverage.locations.compactMap { location in
            let ahead = location.gaps.filter { gap in
                if over(gap) { ended += gap.openPlaces; return false }
                return true
            }
            return ahead.isEmpty ? nil : location.keeping(ahead)
        }
        return (locations, ended)
    }

    private func card(_ location: OwnerCoverage.Location, store: CoverageStore) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(verbatim: location.name)) { CountPill(count: location.gaps.reduce(0) { $0 + $1.openPlaces }) }
            ForEach(Array(location.gaps.enumerated()), id: \.element.id) { index, gap in
                if index > 0 { RowDivider(inset: 0) }
                gapBlock(gap, location: location, store: store)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("coverage.location.\(location.id)")
    }

    @ViewBuilder private func gapBlock(_ gap: OwnerCoverage.Gap, location: OwnerCoverage.Location, store: CoverageStore) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: "\(Format.longDay(gap.date)) · \(Clock.range(gap.startTime, gap.endTime))")
                .font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
            Text(verbatim: needs(gap)).font(NV.Font.meta).foregroundStyle(NV.Color.amber).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, NV.Space.inset).padding(.top, 12).padding(.bottom, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("coverage.gap.\(gap.id)")
        if gap.candidates.isEmpty {
            InsetNote(icon: "team", title: Text("No one the rules allow is free."),
                      detail: Text("Check who can work this location, their availability and time off."))
        }
        ForEach(gap.candidates) { person in
            candidateRow(person, gap: gap, location: location, store: store)
        }
        if gap.moreCandidates > 0 {
            Text(gap.moreCandidates == 1 ? "1 more person could work it." : "\(gap.moreCandidates) more people could work it.")
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                .padding(.horizontal, NV.Space.inset).padding(.bottom, 8)
        }
    }

    private func candidateRow(_ person: OwnerCoverage.Candidate, gap: OwnerCoverage.Gap, location: OwnerCoverage.Location, store: CoverageStore) -> some View {
        let busy = store.filling == gap.id
        return HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: person.name).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                Text(verbatim: hours(person)).font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            Button { saved = nil; problem = nil; asking = Pick(location: location, gap: gap, person: person) } label: {
                ZStack {
                    Text("Add").opacity(busy ? 0 : 1)
                    if busy { ProgressView().controlSize(.small).tint(NV.Color.teal) }
                }
            }
            .buttonStyle(SurfaceButtonStyle(tint: NV.Color.teal))
            .disabled(store.filling != nil)
            .accessibilityLabel(Text("Add \(person.name)"))
            .accessibilityIdentifier("coverage.add.\(gap.id).\(person.employeeId)")
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 6)
    }

    /// "2 open · Cook · Lead needed".
    private func needs(_ gap: OwnerCoverage.Gap) -> String {
        let open = gap.openPlaces == 1 ? String(localized: "1 open") : String(localized: "\(gap.openPlaces) open")
        return Dotted.join([open, gap.positionName, gap.needsLead ? String(localized: "Lead needed") : nil])
    }

    /// "12 of 32 h this week" or "12 h this week".
    private func hours(_ person: OwnerCoverage.Candidate) -> String {
        let scheduled = Format.hours(minutes: Int((person.scheduledHours * 60).rounded()))
        guard let target = person.targetHours else { return String(localized: "\(scheduled) h scheduled this week") }
        return String(localized: "\(scheduled) of \(Format.hours(minutes: Int((target * 60).rounded()))) h scheduled this week")
    }

    private func confirmText(_ pick: Pick) -> String {
        let when = "\(Format.longDay(pick.gap.date)), \(Clock.range(pick.gap.startTime, pick.gap.endTime))"
        let lead = pick.gap.needsLead ? String(localized: "As the Lead. ") : ""
        let after = pick.gap.published
            ? String(localized: "This week is published, so they see it after you publish the change.")
            : String(localized: "It goes on the draft schedule.")
        return "\(when) at \(pick.location.name). \(lead)\(after)"
    }

    private func fill(_ pick: Pick) async {
        asking = nil
        guard let store else { return }
        switch await store.fill(pick.gap, at: pick.location, with: pick.person, schedule: schedule) {
        case .success(.saved(_, let warnings)):
            let base = String(localized: "Added \(pick.person.name) on \(Format.longDay(pick.gap.date)).")
            let notes = warnings.map(ShiftWords.reason)
            saved = notes.isEmpty ? base : base + " " + String(localized: "Check: \(ListFormatter.localizedString(byJoining: notes)).")
        case .success(.changed):
            problem = .refused(String(localized: "The schedule changed meanwhile. Nothing was added. Check the open spots again."))
        case .success(.refused(let reason)):
            problem = .refused(String(localized: "\(pick.person.name) can’t take it: \(ShiftWords.reason(reason)). Nothing was added."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was added."))
        case .failure(.denied): problem = .refused(String(localized: "Only the Owner can add shifts here."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm the shift was added. Check the schedule before trying again."))
        }
    }
}

/// The Schedule tab's way into this week's open spots: one row in its own card.
struct CoverageEntry: View {
    let schedule: OwnerScheduleStore
    let week: String
    var body: some View {
        NavigationLink { CoverageView(week: week, schedule: schedule) } label: {
            CardRow(leading: { RowGlyph(name: "team") }, title: Text("Open spots"),
                    detail: Text("Who could fill this week’s open spots")) {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            }
        }
        .buttonStyle(RowPressStyle())
        .card(padding: 0)
        .accessibilityIdentifier("owner.schedule.coverage")
    }
}
