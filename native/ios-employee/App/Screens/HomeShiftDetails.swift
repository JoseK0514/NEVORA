import EventKit
import EventKitUI
import SwiftUI
import NevoraEmployeeKit

// Home's next shift, Phase 1 (Dec 6, 2026): how long until it starts, who else works then, and Add to Calendar through
// the system's event editor. The editor runs outside the app, so NEVORA never asks for calendar
// access and never reads the person's calendar.

/// "Starts in 2 h 15 min", counted down each minute. Nothing once the shift has started or while it's a day or more away,
/// where the day in the card header says enough. Each number and its unit stay on one line.
struct StartsIn: View {
    let start: Date

    var body: some View {
        TimelineView(.periodic(from: .now, by: 30)) { context in
            if let left = Countdown.until(start, from: context.date) {
                Text("Starts in \(Self.duration(left))")
                    .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                    .fixedSize(horizontal: false, vertical: true)
                    .contentTransition(.numericText(countsDown: true)) // The minutes roll down.
                    .motion(Motion.settle, value: left.hours * 60 + left.minutes)
                    .accessibilityIdentifier("home.startsIn")
            }
        }
    }

    /// "2 h 15 min", "3 h", "45 min". The units read the same in English and Spanish.
    static func duration(_ left: (hours: Int, minutes: Int)) -> String {
        let nbsp = "\u{00A0}"
        let hours = left.hours > 0 ? "\(left.hours)\(nbsp)h" : nil
        let minutes = left.minutes > 0 || left.hours == 0 ? "\(left.minutes)\(nbsp)min" : nil
        return [hours, minutes].compactMap { $0 }.joined(separator: " ")
    }
}

/// Add to Calendar, as one quiet row at the foot of the shift (Jose, Dec 6, 2026: a row, not a pill; no Directions,
/// since people know where they work). After a save the glyph turns to a green check and the row says so; tapping it
/// again opens the editor again. The editor is the system's, so nothing here reads the person's calendar.
struct CalendarRow: View {
    let shift: Shift
    let timeZone: String
    @State private var added = false

    var body: some View {
        Button(action: add) {
            CardRow(leading: {
                RowGlyph(name: added ? "checkCircle" : "calendar", tone: added ? .success : nil)
                    .contentTransition(.opacity)
            }, title: added ? Text("In your calendar") : Text("Add to Calendar"), trailing: {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            })
        }
        .buttonStyle(RowPressStyle())
        .disabled(shift.interval(timeZone: timeZone) == nil)
        .accessibilityIdentifier("home.addToCalendar")
        .accessibilityHint(added ? Text("Adds it again") : Text(verbatim: ""))
        .motion(Motion.arrive, value: added)
    }

    private func add() {
        guard let draft = CalendarEditor.draft(shift, timeZone: timeZone) else { return }
        CalendarEditor.present(draft) { saved in
            guard saved else { return }
            withMotion(Motion.arrive) { added = true }
            UIAccessibility.post(notification: .announcement, argument: String(localized: "Added to your calendar."))
        }
    }
}

/// The system's new-event editor, filled in with the shift. It runs outside the app (iOS 17 and later), so it needs no
/// calendar permission; the person picks the calendar and saves or cancels there. UIKit presents it straight from the
/// top screen: inside a SwiftUI sheet its out-of-process view comes up blank.
@MainActor
enum CalendarEditor {
    struct Draft {
        let title: String
        let location: String
        let interval: DateInterval
        let timeZone: TimeZone?
    }

    /// "Shift at Calle Loíza", at the shift's address (or the place's name), in the company's time zone. No coworker
    /// names, notes or IDs go into the person's calendar.
    static func draft(_ shift: Shift, timeZone: String) -> Draft? {
        guard let interval = shift.interval(timeZone: timeZone) else { return nil }
        let address = shift.locationAddress?.trimmingCharacters(in: .whitespacesAndNewlines)
        return Draft(title: String(localized: "Shift at \(shift.locationName)"),
                     location: address?.isEmpty == false ? address! : shift.locationName,
                     interval: interval, timeZone: TimeZone(identifier: timeZone))
    }

    /// The delegate for the editor on screen; held until it closes.
    private static var open: Closer?

    static func present(_ draft: Draft, done: @escaping (Bool) -> Void) {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        guard var top = scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController else { return }
        while let next = top.presentedViewController { top = next }
        let store = EKEventStore()
        let event = EKEvent(eventStore: store)
        event.title = draft.title
        event.location = draft.location
        event.startDate = draft.interval.start
        event.endDate = draft.interval.end
        event.timeZone = draft.timeZone
        let editor = EKEventEditViewController()
        editor.eventStore = store
        editor.event = event
        let closer = Closer { saved in open = nil; done(saved) }
        editor.editViewDelegate = closer
        open = closer
        top.present(editor, animated: true)
    }

    @MainActor
    final class Closer: NSObject, @preconcurrency EKEventEditViewDelegate {
        let finish: @MainActor (Bool) -> Void
        init(_ finish: @escaping @MainActor (Bool) -> Void) { self.finish = finish }
        func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
            controller.dismiss(animated: true)
            finish(action == .saved)
        }
    }
}

/// Who else works at the same place during the shift: "Sofía M." with their position and times. Loading, failure and
/// nobody else each say so in place.
struct CoworkersList: View {
    let store: HomeStore
    let shift: Shift
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Working with you").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                .accessibilityAddTraits(.isHeader)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home.coworkers")
    }

    @ViewBuilder private var content: some View {
        let state = store.coworkersShift == shift.id ? store.coworkers : .idle
        if let read = state.value {
            if read.coworkers.isEmpty {
                Text("No one else is scheduled at \(shift.locationName) during this shift.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(Array(read.coworkers.enumerated()), id: \.offset) { index, person in
                        row(person).accessibilityIdentifier("home.coworker.\(index)")
                    }
                    if read.more {
                        Text("More people work this shift than shown here.")
                            .font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            if state.error != nil {
                retry(Text("Coworkers didn’t refresh."))
            }
        } else if state.error != nil {
            retry(state.error == .offline ? Text("You’re offline. Coworkers didn’t load.") : Text("Coworkers didn’t load."))
        } else {
            RowsSkeleton(rows: 1)
        }
    }

    private func row(_ person: Coworker) -> some View {
        let names = person.name.split(separator: " ", maxSplits: 1).map(String.init)
        // At accessibility sizes the initials sit above the name, so names and times keep the width.
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .center, spacing: 12))
        return layout {
            Initials(first: names.first ?? "", last: names.count > 1 ? names[1] : "")
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: person.name).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                Text(verbatim: Dotted.join([person.positionName, Format.timeRange(person.startTime, person.endTime)]))
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).monospacedDigit()
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }

    /// The words wrap beside Try again; at accessibility sizes the button moves under them. Never squeezed to one line.
    private func retry(_ text: Text) -> some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(alignment: .center, spacing: 12))
        return layout {
            text.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            retryButton.fixedSize()
        }
    }

    private var retryButton: some View {
        Button { Task { await store.loadCoworkers() } } label: { Text("Try again") }
            .buttonStyle(SurfaceButtonStyle(compact: true))
            .frame(minHeight: NV.target)
            .accessibilityIdentifier("home.coworkers.retry")
    }
}
