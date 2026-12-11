import SwiftUI
import NevoraEmployeeKit

/// Find cover for an approved can't-work: the shift, where its cover stands, and who can take it in the company's own
/// order. The Owner picks people and sends them "Coverage available". Someone sent it in the last 15 minutes (the
/// approval sends it to everyone listed) can't be picked until then, so Offer never goes out only to be refused. The
/// screen refreshes every 15 seconds while the cover is open.
struct OwnerCoverView: View {
    let calloutId: String
    /// The company's zone: the cover's deadline is read in it, like the shift's own date and times.
    let timeZone: String
    @Environment(AppModel.self) private var app
    @State private var store: CoverStore?
    @State private var picked: Set<String> = []
    @State private var confirming = false
    @State private var result: (tone: Tone, text: String)?
    @State private var problem: Problem?
    @State private var sent = 0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store {
                    // Minutes in "Sent 3 min ago" move on their own; the list re-reads every 15 seconds while it's open.
                    TimelineView(.periodic(from: .now, by: 20)) { context in
                        content(store, now: context.date)
                    }
                } else {
                    RowsSkeleton(rows: 3)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Find cover"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.cover.value)
        .motion(Motion.arrive, value: problem)
        .feedback(.done, trigger: sent)
        .problemFeedback(problem)
        .task {
            if store == nil { store = CoverStore(app: app, calloutId: calloutId) }
            guard let store else { return }
            await store.load()
            await store.follow()
        }
        .accessibilityIdentifier("owner.cover")
    }

    @ViewBuilder private func content(_ store: CoverStore, now: Date) -> some View {
        if let cover = store.cover.value {
            if let error = store.cover.error {
                StaleNote(error: error, stale: Text("This didn’t refresh.")) { await store.load() }
            }
            if let shift = cover.shift {
                VStack(alignment: .leading, spacing: 6) {
                    if let name = cover.calledOut?.name {
                        Text("\(name) can’t work").font(NV.Font.metaStrong).foregroundStyle(NV.Color.ink2)
                    }
                    ShiftSummaryCard(date: shift.date, start: shift.startTime, end: shift.endTime,
                                     detail: Dotted.join([shift.positionName, shift.locationName]))
                }
                .arrive(0)
            }
            status(cover).arrive(1)
            if cover.status == .open {
                if let result { Notice(tone: result.tone, text: Text(verbatim: result.text)).dropIn() }
                people(cover, store: store, now: now).arrive(2).transition(.inPlace)
                if let problem { ProblemNote(problem: problem).dropIn() }
                if !cover.people.isEmpty { offerButton(cover, store: store, now: now).arrive(3).transition(.inPlace) }
                StillWorking(busy: store.offering)
            }
        } else if let error = store.cover.error {
            LoadProblem(error: error, failed: Text("Find cover didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 4)
        }
    }

    // MARK: Status

    @ViewBuilder private func status(_ cover: OwnerCover) -> some View {
        switch cover.status {
        case .open:
            if let deadline = cover.deadline {
                InsetNote(icon: "timer", title: Text("Open until \(Self.deadline(deadline, timeZone: timeZone))"))
                    .card(padding: 0).accessibilityIdentifier("owner.cover.deadline")
            }
        case .waiting:
            StatePanel(tone: .info, icon: "wait", title: Text("\(cover.takenBy?.name ?? String(localized: "Someone")) wants to take it"),
                       message: Text("Decide it in Requests."))
                .accessibilityIdentifier("owner.cover.waiting")
        case .covered:
            StatePanel(tone: .success, icon: "checkCircle", title: Text("\(cover.takenBy?.name ?? String(localized: "Someone")) is covering it"))
                .accessibilityIdentifier("owner.cover.covered")
        case .closed:
            StatePanel(tone: .info, title: Text("This cover request is closed."))
                .accessibilityIdentifier("owner.cover.closed")
        case .notOpen:
            StatePanel(tone: .info, title: Text("Cover isn’t open for this shift."), message: Text("Only an approved can’t-work opens it."))
                .accessibilityIdentifier("owner.cover.notOpen")
        }
    }

    // MARK: People

    @ViewBuilder private func people(_ cover: OwnerCover, store: CoverStore, now: Date) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Who can take it")) { if !cover.people.isEmpty { CountPill(count: cover.people.count) } }
            if cover.eligibilityUnverified {
                InsetNote(icon: "warning", tone: .warning, title: Text("Some of your company’s rules aren’t set up, so this list may leave people out."))
                    .padding(.horizontal, 4)
            }
            if cover.people.isEmpty {
                InsetNote(icon: "team", title: Text("No one else can take this shift."),
                          detail: Text("Everyone is already working, off or over their hours."))
                    .padding(.horizontal, 4).padding(.bottom, 8)
            } else {
                if let wait = Cooldown.allWaiting(cover.people, now: now) {
                    InsetNote(icon: "wait", title: Text("Everyone here was sent it in the last 15 minutes."),
                              detail: Text("You can ask again at \(Format.sentenceEnd(wait.formatted(.dateTime.hour().minute())))."))
                        .padding(.horizontal, 4)
                        .accessibilityIdentifier("owner.cover.allWaiting")
                }
                ForEach(Array(cover.people.enumerated()), id: \.element.id) { index, person in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 38) }
                    CoverPersonRow(person: person, picked: picked.contains(person.employeeId), now: now,
                                   noteSaysWhen: Cooldown.allWaiting(cover.people, now: now) != nil) {
                        if picked.contains(person.employeeId) { picked.remove(person.employeeId) } else { picked.insert(person.employeeId) }
                    }
                    .disabled(store.offering)
                    .transition(.inPlace)
                }
                Spacer().frame(height: 6)
            }
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.cover.people")
        .onChange(of: cover.people) { _, list in
            // Someone who left the list, or was just sent it, can't stay picked.
            picked = picked.filter { id in list.contains { $0.employeeId == id && Cooldown.until($0, now: .now) == nil } }
        }
    }

    private func offerButton(_ cover: OwnerCover, store: CoverStore, now: Date) -> some View {
        let ready = picked.filter { id in cover.people.contains { $0.employeeId == id && Cooldown.until($0, now: now) == nil } }
        return Button { confirming = true } label: {
            CommandLabel(phase: store.offering ? .busy : .idle) {
                ready.isEmpty ? Text("Offer the shift") : ready.count == 1 ? Text("Offer to 1 person") : Text("Offer to \(ready.count) people")
            }
        }
        .buttonStyle(PrimaryButtonStyle(busy: store.offering))
        .disabled(ready.isEmpty || store.offering)
        .accessibilityIdentifier("owner.cover.offer")
        .confirmation(Text(ready.count == 1 ? "Send this shift to 1 person?" : "Send this shift to \(ready.count) people?"), isPresented: $confirming) {
            Button("Send") { Task { await offer(Array(ready), cover: cover, store: store) } }
            Button("Not now", role: .cancel) {}
        } message: {
            Text("They get a notification. Whoever takes it first gets the shift, unless it needs your OK.")
        }
    }

    private func offer(_ ids: [String], cover: OwnerCover, store: CoverStore) async {
        problem = nil
        result = nil
        let names = Dictionary(cover.people.map { ($0.employeeId, $0.name) }, uniquingKeysWith: { first, _ in first })
        switch await store.offer(ids) {
        case .success(.offered(let offered, let skipped)):
            sent += 1
            picked = []
            let who = ListFormatter.localizedString(byJoining: offered.compactMap { names[$0] })
            var text = offered.isEmpty ? "" : String(localized: "Sent to \(who).")
            let recent = skipped.filter { $0.reason == .recentlyOffered }.compactMap { names[$0.employeeId] }
            let gone = skipped.filter { $0.reason == .notEligible }.compactMap { names[$0.employeeId] }
            if !recent.isEmpty { text += " " + String(localized: "\(ListFormatter.localizedString(byJoining: recent)) got it in the last 15 minutes.") }
            if !gone.isEmpty { text += " " + String(localized: "\(ListFormatter.localizedString(byJoining: gone)) can’t take it any more.") }
            withMotion(Motion.arrive) { result = (offered.isEmpty ? .warning : .success, text.trimmingCharacters(in: .whitespaces)) }
            UIAccessibility.post(notification: .announcement, argument: text)
        case .success(.changed):
            problem = .refused(String(localized: "The cover changed. Check the list and try again."))
        case .success(.refused(let reason)):
            problem = .refused(Self.refusal(reason))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. Nothing was sent."))
        default:
            problem = .unconfirmed(String(localized: "We couldn’t confirm it was sent. Pull down to check before sending again."))
        }
    }

    /// "Thursday 6:00 AM" in the company's zone, whatever zone the phone is in.
    static func deadline(_ date: Date, timeZone: String) -> String {
        var style = Date.FormatStyle(locale: Format.locale).weekday(.wide).hour().minute()
        style.timeZone = TimeZone(identifier: timeZone) ?? .current
        return date.formatted(style)
    }

    static func refusal(_ reason: String) -> String {
        switch reason {
        case "taken": String(localized: "Someone already took this shift.")
        case "closed", "not_open": String(localized: "This cover request is closed.")
        case "recently_offered": String(localized: "Everyone you picked got it in the last 15 minutes.")
        case "not_eligible": String(localized: "The people you picked can’t take it any more.")
        default: String(localized: "It wasn’t sent. Try again in a moment.")
        }
    }
}

/// The 15-minute gap between offers of the same shift to the same person (the server's
/// `COVER_REOFFER_COOLDOWN_MINUTES`). The server checks again; this keeps the Owner from picking someone it would skip.
enum Cooldown {
    static let minutes = 15

    /// When this person can be sent it again, or nil if they can be now.
    static func until(_ person: OwnerCover.Person, now: Date) -> Date? {
        guard let sent = person.invitedAt else { return nil }
        let ready = sent.addingTimeInterval(TimeInterval(minutes * 60))
        return ready > now ? ready : nil
    }

    /// The first moment anyone can be asked again, when nobody can be now.
    static func allWaiting(_ people: [OwnerCover.Person], now: Date) -> Date? {
        let waits = people.map { until($0, now: now) }
        guard !people.isEmpty, waits.allSatisfy({ $0 != nil }) else { return nil }
        return waits.compactMap { $0 }.min()
    }
}

/// One person who can take the shift: a check box, the name, their hours before and after, why they're listed, and
/// when they were last sent it.
struct CoverPersonRow: View {
    let person: OwnerCover.Person
    let picked: Bool
    let now: Date
    /// The note above the list already gives the time anyone can be asked again, so the row doesn't repeat it.
    var noteSaysWhen = false
    let toggle: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let wait = Cooldown.until(person, now: now)
        Button(action: toggle) {
            HStack(alignment: .top, spacing: 14) {
                CheckMark(checked: picked && wait == nil, enabled: wait == nil).padding(.top, 1)
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: person.name).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                    Text(verbatim: hours).font(NV.Font.meta).foregroundStyle(NV.Color.grey).monospacedDigit()
                    if !person.reasons.isEmpty {
                        Text(verbatim: Dotted.join(person.reasons.map(Self.reason))).font(NV.Font.meta).foregroundStyle(NV.Color.ink2)
                    }
                    if let sentAt = person.invitedAt {
                        sentLine(sentAt, wait: wait).font(NV.Font.meta).foregroundStyle(wait == nil ? NV.Color.grey : NV.Color.amber)
                    }
                    if person.needsYourOk { StatusChip(text: "Needs your OK", tone: .wait).padding(.top, 3) }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: NV.touch, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPressStyle())
        // Waiting out the 15 minutes: not selectable, and the line under the name says until when.
        .disabled(wait != nil)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(picked && wait == nil ? [.isSelected] : [])
        .accessibilityIdentifier("owner.cover.person.\(person.employeeId)")
    }

    private var hours: String {
        let after = String(localized: "\(Self.number(person.weekHours))\u{00A0}h this week, \(Self.number(person.afterHours))\u{00A0}h with this shift")
        guard let limit = person.limit else { return after }
        return Dotted.join([after, String(localized: "limit \(Self.number(limit))\u{00A0}h")])
    }

    private func sentLine(_ sentAt: Date, wait: Date?) -> Text {
        let ago = max(0, Int(now.timeIntervalSince(sentAt) / 60))
        let sent = ago == 0 ? Text("Sent less than 1 min ago.") : ago < 60 ? Text("Sent \(ago) min ago.")
            : Text("Sent at \(Format.sentenceEnd(sentAt.formatted(.dateTime.hour().minute()))).")
        guard let wait, !noteSaysWhen else { return sent }
        let left = max(1, Int((wait.timeIntervalSince(now) / 60).rounded(.up)))
        return ago == 0 ? Text("Sent less than 1 min ago. You can ask again in \(left) min.")
            : Text("Sent \(ago) min ago. You can ask again in \(left) min.")
    }

    nonisolated static func number(_ value: Double) -> String { value.formatted(.number.precision(.fractionLength(0...1))) }

    static func reason(_ reason: OwnerCover.Reason) -> String {
        switch reason {
        case .underTarget: String(localized: "Under their target hours")
        case .homeLocation: String(localized: "Works at this location")
        case .availabilityConfirmed: String(localized: "Said they’re available")
        }
    }
}

/// A square check box for picking several (RadioMark is for picking one).
struct CheckMark: View {
    let checked: Bool
    var enabled = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .fill(checked ? NV.Color.tealFill : enabled ? NV.Color.card : NV.Color.disabledFill)
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .strokeBorder(checked ? NV.Color.tealFill : enabled ? NV.Color.fieldEdge : NV.Color.line, lineWidth: 1.5)
            Icon("check", size: 14).foregroundStyle(.white)
                .scaleEffect(checked || reduceMotion ? 1 : 0.4).opacity(checked ? 1 : 0)
        }
        .frame(width: 22, height: 22)
        .animation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.3, dampingFraction: 0.6), value: checked)
        .accessibilityHidden(true)
    }
}
