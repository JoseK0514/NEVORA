import SwiftUI
import NevoraEmployeeKit

/// The bell on Home: the unread count on the hero glass, and the way into Notifications.
struct InboxBell: View {
    let unread: Int
    let open: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var body: some View {
        Button(action: open) {
            Icon("notifications", size: 18).foregroundStyle(.white)
                .frame(width: 36, height: 36).heroGlass(Circle())
                .overlay(alignment: .topTrailing) {
                    if unread > 0 {
                        Text(verbatim: unread > 9 ? "9+" : "\(unread)")
                            .font(NV.Font.inter(11, .bold, relativeTo: .caption2)).monospacedDigit()
                            .dynamicTypeSize(...DynamicTypeSize.xLarge) // A count on a fixed circle; the label carries it.
                            .foregroundStyle(NV.Color.bandPillInk)
                            .padding(.horizontal, 5).frame(minWidth: 18, minHeight: 18)
                            .background(Capsule().fill(NV.Color.bandPill))
                            .offset(x: 6, y: -4)
                            .contentTransition(.numericText(value: Double(unread)))
                            .transition(reduceMotion ? .opacity : .scale.combined(with: .opacity))
                    }
                }
                .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .motion(Motion.arrive, value: unread)
        .accessibilityLabel(unread > 0 ? Text("Notifications, \(unread) unread") : Text("Notifications"))
        .accessibilityIdentifier("inbox.bell")
    }
}

/// Notifications: All or Unread, grouped Today, Yesterday and Earlier in the workplace's time zone. Each row says what
/// happened in a few words and the facts under it. Tapping one opens where it leads; a notice that's gone leaves the
/// list and says so.
struct InboxSheet: View {
    let store: InboxStore
    let owner: Bool
    /// Where to go after the sheet closes.
    let go: (InboxDestination) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var filter = Filter.all
    @State private var note: Message?

    enum Filter: Hashable { case all, unread }
    struct Message: Equatable { let tone: Tone; let text: LocalizedStringKey }

    var body: some View {
        SheetScaffold(title: Text("Notifications"), close: { dismiss() }, oneLineTitle: true) {
            // The app's own switch: 44 pt segments whose words grow with text size (the system one stays 31 pt).
            QuietSegments(selection: $filter, options: [(.all, "All"), (.unread, store.unread > 0 ? "Unread (\(store.unread))" : "Unread")],
                          label: "Show")
            .accessibilityIdentifier("inbox.filter")
            if let note { Notice(tone: note.tone, text: Text(note.text)).dropIn().accessibilityIdentifier("inbox.note") }
            content
        }
        .refreshable { await Task { await store.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: note)
        .task { await store.load() }
        .presentationDetents([.large])
    }

    @ViewBuilder private var content: some View {
        if let inbox = store.inbox.value {
            if let error = store.inbox.error {
                StaleNote(error: error, stale: Text("Notifications didn’t refresh.")) { await store.load() }
            }
            if !inbox.complete {
                Notice(tone: .warning, text: Text("Some notices couldn’t be checked. Pull down to check again."))
            }
            let shown = filter == .unread ? inbox.items.filter { !$0.read } : inbox.items
            if shown.isEmpty {
                empty(inbox).transition(.inPlace)
            } else {
                ForEach(groups(shown, zone: inbox.timeZone), id: \.name) { group in
                    VStack(spacing: 0) {
                        CardHeader(title: Text(group.title))
                        ForEach(Array(group.items.enumerated()), id: \.element.id) { index, item in
                            if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                            InboxRow(item: item, owner: owner, zone: inbox.timeZone ?? TimeZone.current.identifier, earlier: group.name == .earlier,
                                     opening: store.opening == item.id) { Task { await open(item) } }
                                .disabled(store.opening != nil)
                                .transition(.inPlace)
                        }
                    }
                    .card(padding: 0)
                    .padding(.bottom, 6)
                    .transition(.inPlace)
                }
            }
        } else if let error = store.inbox.error {
            LoadProblem(error: error, failed: Text("Your notifications didn’t load."), drawing: true) { await store.load() }
        } else {
            RowsSkeleton(rows: 4).card()
        }
    }

    private func empty(_ inbox: Inbox) -> some View {
        Group {
            if filter == .unread {
                Moment(art: .allCaughtUp, title: Text("You’re all caught up"), message: Text("Nothing unread right now."))
            } else {
                Moment(art: .nothingYet, title: Text("No notifications yet"),
                       message: owner ? Text("Requests, missed clock-ins and team news show here.") : Text("Schedule, request and pay news shows here."))
            }
        }
        .accessibilityIdentifier("inbox.empty")
    }

    private func open(_ item: InboxItem) async {
        note = nil
        switch await store.open(item) {
        case .success(.gone):
            note = Message(tone: .info, text: "That notice is no longer available, so it left the list.")
        case .success(.opened(.none)):
            note = Message(tone: .info, text: "This notice has no screen in the app yet. Open NEVORA on the web to see it.")
        case .success(.opened(let destination)):
            dismiss()
            go(destination)
        case .failure(.offline):
            note = Message(tone: .info, text: "You’re offline. Connect, then tap it again.")
        case .failure:
            note = Message(tone: .warning, text: "That notice didn’t open. Try again in a moment.")
        }
    }

    // MARK: Groups

    enum GroupName { case today, yesterday, earlier }
    struct DayGroup: Identifiable { let name: GroupName; let items: [InboxItem]; var id: GroupName { name }
        var title: LocalizedStringKey { switch name { case .today: "Today"; case .yesterday: "Yesterday"; case .earlier: "Earlier" } }
    }

    private func groups(_ items: [InboxItem], zone: String?) -> [DayGroup] {
        let zone = zone ?? TimeZone.current.identifier
        let today = Format.today(in: zone)
        // The calendar day before today, not 24 hours ago: a clock change makes some days 23 or 25 hours (Codex
        // inspection, Dec 10).
        let yesterday = CalendarMath.addDays(-1, to: today) ?? Format.instantISODay(.now.addingTimeInterval(-86_400), timeZone: zone)
        let named = Dictionary(grouping: items) { item -> GroupName in
            let day = Format.instantISODay(item.at, timeZone: zone)
            return day == today ? .today : day == yesterday ? .yesterday : .earlier
        }
        return [GroupName.today, .yesterday, .earlier].compactMap { name in
            named[name].map { DayGroup(name: name, items: $0.sorted { $0.at > $1.at }) }
        }
    }
}

/// One notice: its kind's glyph, the title in bold while unread, the facts and time under it, and a teal dot.
struct InboxRow: View {
    let item: InboxItem
    let owner: Bool
    let zone: String
    let earlier: Bool
    let opening: Bool
    let open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    private var big: Bool { typeSize.isAccessibilitySize }
    private var glyph: some View {
        RowGlyph(name: InboxWords.glyph(item), tone: item.needsAction || item.forYou ? .warning : nil)
    }
    private var state: some View {
        ZStack {
            if opening { ProgressView().controlSize(.small).tint(NV.Color.teal) }
            else if !item.read { Circle().fill(NV.Color.teal).frame(width: 9, height: 9) }
        }
        .frame(width: 18, height: 22)
    }

    var body: some View {
        let words = InboxWords(item: item, owner: owner)
        let time = earlier ? "\(Format.instantDayLong(item.at, timeZone: zone)) · \(Format.clock(item.at, timeZone: zone))" : Format.clock(item.at, timeZone: zone)
        let detail = (words.facts + [time]).joined(separator: " · ")
        Button(action: open) {
            // At accessibility sizes the glyph and dot sit above the text, as in `CardRow`, so a long word like
            // "intercambiar" keeps the full width instead of breaking.
            HStack(alignment: .top, spacing: 12) {
                if !big { glyph }
                VStack(alignment: .leading, spacing: 3) {
                    if big { HStack(alignment: .top) { glyph; Spacer(minLength: 8); state }.padding(.bottom, 6) }
                    Text(verbatim: words.title)
                        .font(item.read ? NV.Font.body : NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                    if item.needsAction {
                        Text("Action needed").font(NV.Font.metaStrong).foregroundStyle(NV.Color.amber)
                    }
                    Text(verbatim: detail).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                }
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                if !big { state }
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 14)
            .frame(minHeight: 64)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: [words.title, item.needsAction ? String(localized: "Action needed") : nil, detail,
                                            item.read ? nil : String(localized: "Unread")].compactMap { $0 }.joined(separator: ", ")))
        .accessibilityAddTraits(.isButton)
        .accessibilityValue(opening ? Text("Opening notification") : Text(verbatim: ""))
        .accessibilityIdentifier("inbox.row.\(item.id)")
    }
}

/// The words for one notice, in the person's language, from the facts the server sent (the web's rules).
struct InboxWords {
    let title: String
    let facts: [String]

    init(item: InboxItem, owner: Bool) {
        title = Self.title(item.headline(owner: owner))
        var facts: [String] = []
        if let subject = item.subject {
            facts.append(subject.isWeek ? String(localized: "Week of \(Format.dayMonth(subject.startDate))")
                                        : Format.dateRange(subject.startDate, subject.endDate))
        }
        // An Employee's ask already names the person in its title.
        if owner, let name = item.name { facts.append(name) }
        if let later = item.later { facts.append(Self.later(later)) }
        switch item.tally {
        case .shifts(0): facts.append(String(localized: "No shifts for you"))
        case .shifts(1): facts.append(String(localized: "1 shift"))
        case .shifts(let n): facts.append(String(localized: "\(n) shifts"))
        case .waiting(let n): facts.append(String(localized: "\(n) waiting"))
        case nil: break
        }
        self.facts = facts
    }

    static func later(_ status: InboxStatus) -> String {
        switch status {
        case .pending: String(localized: "Now waiting")
        case .open: String(localized: "Now open")
        case .employeePending: String(localized: "Now waiting on a coworker")
        case .managerPending: String(localized: "Now waiting on a manager")
        case .approved: String(localized: "Now approved")
        case .denied: String(localized: "Now declined")
        case .cancelled: String(localized: "Now cancelled")
        }
    }

    static func title(_ headline: InboxHeadline) -> String {
        switch headline {
        case .schedulePublished: String(localized: "Your schedule was published")
        case .timeOffApproved: String(localized: "Your time off was approved")
        case .timeOffDeclined: String(localized: "Your time off was declined")
        case .timeOffCancelled: String(localized: "Your approved time off was cancelled")
        case .calloutApproved: String(localized: "Your can’t-work request was approved")
        case .calloutDeclined: String(localized: "Your can’t-work request was declined")
        case .swapApproved: String(localized: "A shift swap was approved")
        case .swapDeclined: String(localized: "A shift swap was declined")
        case .coverApproved: String(localized: "A shift cover was approved")
        case .coverDeclined: String(localized: "A shift cover was declined")
        case .swapAsk(let name): String(localized: "\(name) asked you to swap a shift")
        case .coverAsk(let name): String(localized: "\(name) needs cover for a shift")
        case .scheduleConfirm: String(localized: "Confirm your schedule")
        case .scheduleUpdated: String(localized: "Your schedule was updated")
        case .timeOffAnswered: String(localized: "Your time-off request was answered")
        case .calloutAnswered: String(localized: "Your can’t-work request was answered")
        case .requestAvailable: String(localized: "You can respond to a shift request")
        case .requestClosed: String(localized: "A shift request is closed")
        case .requestUpdated: String(localized: "A shift request was updated")
        case .availabilityDue: String(localized: "Send your availability")
        case .availabilitySent: String(localized: "Your availability was sent")
        case .availabilityReminder: String(localized: "Reminder about your availability")
        case .updateToConfirm: String(localized: "Confirm the team update")
        case .updateShared: String(localized: "A team update was shared with you")
        case .checklistDue: String(localized: "Checklist due soon")
        case .checklistLate: String(localized: "Checklist overdue")
        case .payStatementShared: String(localized: "A pay statement was shared with you")
        case .thingsWaiting: String(localized: "Things to do are waiting for you")
        case .payrollPreparation: String(localized: "Payroll preparation changed")
        case .payStatementUpdate: String(localized: "A pay statement changed")
        case .teamUpdate: String(localized: "Team update")
        case .scheduleUpdate: String(localized: "The schedule changed")
        case .timeOffUpdate: String(localized: "Time-off request")
        case .calloutUpdate: String(localized: "Can’t-work request")
        case .shiftRequestUpdate: String(localized: "Shift request")
        case .availabilityUpdate: String(localized: "Availability changed")
        case .openShiftClaim: String(localized: "Open shift claimed")
        case .missedClockIn: String(localized: "Someone hasn’t clocked in")
        case .clockerPhoto: String(localized: "A punch photo needs review")
        case .selfTest: String(localized: "Notification test")
        case .other: String(localized: "New notice")
        }
    }

    static func glyph(_ item: InboxItem) -> String {
        switch item.kind ?? "" {
        case "SCHEDULE", "OPEN_SHIFT_CLAIM": "calendar"
        case "TIME_OFF": "timeOff"
        case "EXCHANGE": "swap"
        case "CALLOUT": "cantWork"
        case "AVAILABILITY": "availability"
        case "MANAGER_SUMMARY": "requests"
        case "MISSED_CLOCK_IN": "clock"
        case "CLOCKER_PHOTO": "profile"
        case "PAYROLL_STATEMENT", "PAYROLL_PREPARATION": "briefcase"
        case "COMMUNICATION": "info"
        default: "notifications"
        }
    }
}
