import SwiftUI
import NevoraEmployeeKit

/// Team availability, one week at a time: who still owes it, what everyone sent, and the week's deadline. People change
/// their own availability; the Owner reads it and sets the deadline.
struct TeamAvailabilityView: View {
    @Environment(AppModel.self) private var app
    @State private var store: TeamAvailabilityStore?
    @State private var editing = false
    @State private var confirmingRemove = false
    @State private var problem: Problem?
    @State private var saved: LocalizedStringKey?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 4) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Availability"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.week.value)
        .motion(Motion.arrive, value: problem)
        .feedback(.done, trigger: saved) { _, now in now != nil }
        .problemFeedback(problem)
        .sheet(isPresented: $editing) {
            if let store, let week = store.week.value {
                // The sheet stays open when a save fails, so it shows the problem itself; the screen behind can't be seen.
                DeadlineSheet(week: week, problem: problem) { date in await save(date, store: store) }
            }
        }
        .task {
            if store == nil { store = TeamAvailabilityStore(app: app) }
            if store?.week.value == nil { await store?.load() }
        }
        .accessibilityIdentifier("owner.availability")
    }

    @ViewBuilder private func content(_ store: TeamAvailabilityStore) -> some View {
        WeekSwitcher(weekStart: store.weekStart, busy: store.week.isLoading || store.savingDeadline) { monday in
            problem = nil; saved = nil
            Task { await store.show(week: monday) }
        }
        .arrive(0)
        if let week = store.week.value {
            if let error = store.week.error {
                StaleNote(error: error, stale: Text("Availability didn’t refresh.")) { await store.load() }
            }
            if let saved { Notice(tone: .success, text: Text(saved)).dropIn().accessibilityIdentifier("availability.saved") }
            deadline(week, store: store).arrive(1).transition(.inPlace)
            if let problem { ProblemNote(problem: problem).dropIn() }
            if !week.missing.isEmpty { missing(week).arrive(2).transition(.inPlace) }
            sent(week).arrive(3).transition(.inPlace)
        } else if let error = store.week.error {
            LoadProblem(error: error, failed: Text("Availability didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 4)
        }
    }

    private func deadline(_ week: OwnerAvailabilityWeek, store: TeamAvailabilityStore) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text("Deadline").font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink)
                Spacer(minLength: 8)
                if week.locked { StatusChip(text: "Locked", tone: .stop) }
            }
            Group {
                if let date = week.deadline {
                    Text(verbatim: AvailabilityText.deadline(date, timeZone: week.timeZone)).transition(.inPlace)
                } else {
                    Text("No deadline for this week").transition(.inPlace)
                }
            }
            .font(NV.Font.body).foregroundStyle(NV.Color.ink)
            .accessibilityIdentifier("availability.deadline")
            // Only when there's a deadline: with none, people can change the week until it starts.
            if week.locked || week.deadline != nil {
                Text(week.locked ? "People can’t change this week any more." : "After the deadline, people can’t change this week.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .transition(.inPlace)
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { deadlineButtons(week, store: store) }
                VStack(spacing: 10) { deadlineButtons(week, store: store) }
            }
            StillWorking(busy: store.savingDeadline)
        }
        .card(padding: 18)
        .accessibilityElement(children: .contain)
        .confirmation(Text("Remove the deadline?"), isPresented: $confirmingRemove) {
            Button("Remove deadline", role: .destructive) { Task { await save(nil, store: store) } }
            Button("Not now", role: .cancel) {}
        } message: { Text("People can change this week until it starts.") }
    }

    @ViewBuilder private func deadlineButtons(_ week: OwnerAvailabilityWeek, store: TeamAvailabilityStore) -> some View {
        Button { problem = nil; editing = true } label: {
            CommandLabel(phase: store.savingDeadline ? .busy : .idle, tint: NV.Color.ink) { Text(week.deadline == nil ? "Set deadline" : "Change deadline") }
        }
        .buttonStyle(SecondaryButtonStyle())
        .disabled(store.savingDeadline)
        .accessibilityIdentifier("availability.edit")
        if week.deadline != nil {
            Button { confirmingRemove = true } label: { Text("Remove deadline") }
                .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.22)))
                .disabled(store.savingDeadline)
                .accessibilityIdentifier("availability.remove")
                .transition(.inPlace)
        }
    }

    private func missing(_ week: OwnerAvailabilityWeek) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Still owe availability"), stacksTrailing: true) { CountPill(count: week.missing.count) }
            ForEach(Array(week.missing.enumerated()), id: \.element.id) { index, person in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                CardRow(leading: { initials(person.name) }, title: Text(verbatim: person.name), stacksTrailing: true, trailing: {
                    StatusChip(text: person.state == .locked ? "Locked" : "Not sent", tone: person.state == .locked ? .stop : .wait)
                })
                .accessibilityElement(children: .combine)
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("availability.missing")
    }

    private func sent(_ week: OwnerAvailabilityWeek) -> some View {
        let people = week.people.filter(\.submitted)
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Sent")) { CountPill(count: people.count) }
            if people.isEmpty {
                InsetNote(icon: "availability", title: Text("No one has sent availability for this week yet."))
            }
            ForEach(Array(people.enumerated()), id: \.element.id) { index, person in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                CardRow(leading: { initials(person.name) }, title: Text(verbatim: person.name),
                        detail: Text(verbatim: AvailabilityText.windows(person)), trailing: { EmptyView() })
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("availability.person.\(person.employeeId)")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("availability.sent")
    }

    private func initials(_ name: String) -> some View {
        let parts = name.split(separator: " ")
        return Initials(first: String(parts.first ?? ""), last: String(parts.dropFirst().last ?? ""), muted: false)
    }

    private func save(_ date: Date?, store: TeamAvailabilityStore) async -> Bool {
        problem = nil; saved = nil
        switch await store.setDeadline(date) {
        case .success(.done):
            withMotion(Motion.arrive) { saved = date == nil ? "Deadline removed." : "Deadline saved." }
            return true
        case .success(.changed(let reason)) where reason == "time_zone":
            problem = .refused(String(localized: "The workplace’s time zone changed. Check the deadline and save again."))
        case .success(.changed): problem = .refused(String(localized: "This week changed. Check it and save again."))
        case .success(.refused): problem = .refused(String(localized: "That deadline can’t be used. Choose another."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Nothing was saved."))
        default: problem = .unconfirmed(String(localized: "We couldn’t confirm it was saved. Pull down to check."))
        }
        return false
    }
}

enum AvailabilityText {
    static func deadline(_ date: Date, timeZone: String) -> String {
        var f = Date.FormatStyle(locale: Format.locale).weekday(.wide).month(.abbreviated).day().hour().minute()
        f.timeZone = TimeZone(identifier: timeZone) ?? .current
        return date.formatted(f)
    }

    /// "Mon 6:00 AM – 3:00 PM · Tue …", Monday first; or that they can't work this week.
    static func windows(_ person: OwnerAvailabilityWeek.Person) -> String {
        if person.state == .unavailableAllWeek || (person.submitted && person.windows.isEmpty) { return String(localized: "Not available all week") }
        let order = [1, 2, 3, 4, 5, 6, 0]
        return person.windows.sorted { (order.firstIndex(of: $0.dayOfWeek) ?? 0, $0.startTime) < (order.firstIndex(of: $1.dayOfWeek) ?? 0, $1.startTime) }
            .map { "\(short($0.dayOfWeek)) \(Format.timeRange($0.startTime, $0.endTime))" }
            .joined(separator: "\n")
    }

    static func short(_ dayOfWeek: Int) -> String {
        var c = Calendar(identifier: .gregorian)
        c.locale = Format.locale
        let symbols = c.shortWeekdaySymbols
        return symbols.indices.contains(dayOfWeek) ? symbols[dayOfWeek] : ""
    }
}

/// Picks the deadline's day and time in the workplace's zone, whatever zone the phone is in.
struct DeadlineSheet: View {
    let week: OwnerAvailabilityWeek
    let problem: Problem?
    let save: (Date) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var date = Date()
    @State private var saving = false
    @State private var ready = false

    private var zone: TimeZone { TimeZone(identifier: week.timeZone) ?? .current }

    var body: some View {
        SheetScaffold(title: Text("Deadline"), close: { dismiss() }) {
            VStack(alignment: .leading, spacing: 12) {
                Text("Week of \(Format.weekRange(week.weekStart))").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink2)
                // The sheet's title already says Deadline; VoiceOver still reads the picker's label.
                DatePicker(selection: $date) { Text("Deadline").font(NV.Font.bodySmallStrong) }
                    .labelsHidden()
                    .tint(NV.Color.teal)
                    .environment(\.timeZone, zone)
                    .accessibilityIdentifier("deadline.picker")
                Text("Times are \(zone.localizedName(for: .generic, locale: Format.locale) ?? week.timeZone).")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
            }
            .card(padding: 18)
            if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("deadline.problem") }
            Button {
                Task {
                    saving = true
                    if await save(date) { dismiss() }
                    saving = false
                }
            } label: { CommandLabel(phase: saving ? .busy : .idle) { Text("Save deadline") } }
            .buttonStyle(PrimaryButtonStyle(busy: saving))
            .disabled(saving)
            .accessibilityIdentifier("deadline.save")
            StillWorking(busy: saving)
        }
        .motion(Motion.arrive, value: problem)
        .onAppear {
            guard !ready else { return }
            ready = true
            // The current deadline, or the Thursday before the week at 5 PM in the workplace.
            if let current = week.deadline { date = current; return }
            var c = Calendar(identifier: .gregorian); c.timeZone = zone
            let p = week.weekStart.split(separator: "-").compactMap { Int($0) }
            if p.count == 3, let monday = c.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: 17)) {
                date = c.date(byAdding: .day, value: -4, to: monday) ?? monday
            }
        }
    }
}
