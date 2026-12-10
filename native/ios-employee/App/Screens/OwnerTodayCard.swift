import SwiftUI
import NevoraEmployeeKit

// Owner Home's Today card (Owner round, Dec 8, 2026). Jose picked mock v2, Direction B
// (docs/product/owner-dashboard-2026-12-08/mocks/owner-home-v2.png): one verdict in large type ("2 / 4 clocked in"), the
// faces of who's on today ringed by where they stand, then only the one problem worth a look. The full list is one tap
// away on Schedule's day view. Same deep teal as Employee's Next shift card.

/// Today: how many of today's shifts are clocked in, who they are, and the one person who needs a look.
struct OwnerTodayCard: View {
    let today: OwnerToday
    /// The next day with shifts this week, for a day with none ("Next shifts: Wednesday, December 9").
    var nextShiftDay: String?
    let openDay: (String) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    /// This card is always the feature card; `featureCard()` sets the colours for its children, not for this view.
    private let surface = SurfaceInk.feature

    var body: some View {
        let empty = today.shifts.isEmpty && today.counts.clockedIn == 0
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Today")) {
                if today.counts.clockedIn > 0 { LiveChip() }
            }
            if empty { quiet } else { verdict }
            if !empty, let shift = OwnerTodayWords.needsLook(today) { alert(shift) }
            if !empty { unscheduled }
            footer(empty: empty)
        }
        .featureCard(padding: 0)
        .motion(Motion.settle, value: today.shifts.map(\.status))
    }

    private var large: Bool { typeSize.isAccessibilitySize }

    // MARK: The verdict

    /// "2 / 4" over "clocked in" and the next start; the faces beside it (under it at accessibility sizes). One button:
    /// it opens today on Schedule. VoiceOver reads the sentence and each person, not the shapes.
    private var verdict: some View {
        Button { openDay(today.today) } label: {
            (large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16)) : AnyLayout(HStackLayout(alignment: .bottom, spacing: 12))) {
                figure.frame(maxWidth: large ? .infinity : nil, alignment: .leading)
                if !large { Spacer(minLength: 0) }
                OwnerTodayFaces(today: today, alignment: large ? .leading : .trailing)
            }
            .padding(.horizontal, NV.Space.inset).padding(.top, 4).padding(.bottom, 18)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(OwnerTodayWords.spoken(today))
        .accessibilityHint(Text("Opens today on Schedule"))
        .accessibilityIdentifier("owner.today.strip")
    }

    private var figure: some View {
        let on = today.working.count, total = today.shifts.count
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                Text(verbatim: "\(on)")
                    .font(NV.Font.inter(48, .bold, relativeTo: .largeTitle)).tracking(-1.8)
                    .foregroundStyle(surface.ink)
                    .contentTransition(.numericText())
                Text(verbatim: "\u{2009}/\u{2009}\(total)")
                    .font(NV.Font.inter(24, .semibold, relativeTo: .title2)).tracking(-0.4)
                    .foregroundStyle(surface.grey)
                    .contentTransition(.numericText())
            }
            .monospacedDigit()
            VStack(alignment: .leading, spacing: 2) {
                Text("clocked in").font(NV.Font.bodySmall).foregroundStyle(surface.ink2)
                if let next = OwnerTodayWords.nextStart(today) {
                    Text(verbatim: next).font(NV.Font.bodySmall).foregroundStyle(surface.grey).monospacedDigit()
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .motion(Motion.settle, value: [on, total])
    }

    /// No shifts and nobody clocked in: say so, and when the next shifts are.
    private var quiet: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("No shifts today").font(NV.Font.title).foregroundStyle(surface.ink)
            Group {
                if let day = nextShiftDay {
                    Text("Next shifts: \(Format.weekday(day)), \(Format.dayMonth(day))")
                } else {
                    Text("Shifts you publish show up here, with who’s in and who’s late.")
                }
            }
            .font(NV.Font.bodySmall).foregroundStyle(surface.ink2)
            .accessibilityIdentifier("owner.today.quiet")
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, NV.Space.inset).padding(.top, 2).padding(.bottom, 18)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("owner.today.strip")
        .transition(.inPlace)
    }

    // MARK: The one problem

    /// The person who needs a look first: not in yet, no clock-in, or late. Others are counted, not listed.
    private func alert(_ shift: OwnerToday.Shift) -> some View {
        let others = OwnerTodayWords.needingLook(today).count - 1
        return VStack(spacing: 0) {
            Rectangle().fill(surface.line).frame(height: 1).padding(.horizontal, NV.Space.inset)
            Button { openDay(today.today) } label: {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Circle().fill(surface.warning).frame(width: 8, height: 8)
                        .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 1 }
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        OwnerTodayWords.problem(shift).font(NV.Font.rowTitle).foregroundStyle(surface.ink)
                        Text(verbatim: Dotted.join([OwnerTodayWords.when(shift, timeZone: today.timeZone),
                                                    others <= 0 ? nil : others == 1 ? String(localized: "1 more needs a look") : String(localized: "\(others) more need a look")]))
                            .font(NV.Font.meta).foregroundStyle(surface.grey).monospacedDigit()
                    }
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, NV.Space.inset - 8).padding(.vertical, 14)
                // A solid fill the colour of the card here: Apple's audit reads a button without the card behind it.
                .background(NV.Color.featureMid)
                .contentShape(Rectangle())
            }
            .buttonStyle(RowPressStyle())
            .padding(.horizontal, 8)
            .accessibilityElement(children: .combine)
            .accessibilityHint(Text("Opens today on Schedule"))
            .accessibilityIdentifier("owner.today.alert")
        }
        .transition(.inPlace)
    }

    /// People clocked in without a shift today: the figure counts shifts, so they're said in words.
    @ViewBuilder private var unscheduled: some View {
        let extra = max(0, today.counts.clockedIn - today.working.count)
        if extra > 0 {
            Text(extra == 1 ? "1 more person is clocked in without a shift today." : "\(extra) more people are clocked in without a shift today.")
                .font(NV.Font.bodySmall).foregroundStyle(surface.ink2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, NV.Space.inset).padding(.top, 2).padding(.bottom, 14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityIdentifier("owner.today.unscheduled")
                .transition(.inPlace)
        }
    }

    private func footer(empty: Bool) -> some View {
        VStack(spacing: 0) {
            Rectangle().fill(surface.line).frame(height: 1)
            Button { openDay(today.today) } label: {
                HStack(spacing: 6) {
                    Text(empty ? "Open the schedule" : "See today on Schedule").font(NV.Font.bodySmallStrong).foregroundStyle(surface.link)
                    Icon("caretRight", size: 13).foregroundStyle(surface.accent).accessibilityHidden(true)
                }
                .frame(maxWidth: .infinity, minHeight: 54)
                .background(surface.rowFill)
                .contentShape(Rectangle())
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("owner.today.schedule")
            // Clear of the card's rounded corners, so the row's frame sits wholly on the card.
            .padding(.horizontal, 8).padding(.bottom, 8)
        }
    }
}

/// Up to four faces of the people on today, ringed by where they stand (green in, amber needs a look, plain later), with
/// "+N" for the rest and one short line under them ("Sofía on break"). At accessibility sizes a face is about 100 pt, so
/// two show: four would push the card, and the page with it, past the screen's edge (independent review, Dec 9, 2026).
struct OwnerTodayFaces: View {
    let today: OwnerToday
    var alignment: HorizontalAlignment = .trailing
    @Environment(\.surfaceInk) private var surface
    @Environment(\.dynamicTypeSize) private var typeSize
    /// The face grows with text size, as its letters do.
    @ScaledMetric(relativeTo: .footnote) private var side: CGFloat = 36
    private var shown: Int { typeSize.isAccessibilitySize ? 2 : 4 }

    var body: some View {
        let list = OwnerTodayWords.ordered(today.shifts)
        VStack(alignment: alignment, spacing: 8) {
            HStack(spacing: 6) {
                ForEach(list.prefix(shown)) { shift in face(shift) }
                if list.count > shown {
                    // "+5" on a disc the size of a face, so it reads as one more face and never wraps to "+" over "5"
                    // (Jose, Dec 10, 2026: hard to see beside the card's edge).
                    Text(verbatim: "+\(list.count - shown)")
                        .font(NV.Font.inter(12.5, .semibold, relativeTo: .footnote)).foregroundStyle(surface.ink)
                        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                        .padding(.horizontal, 3)
                        .frame(width: side, height: side)
                        .background(Circle().fill(Color.white.opacity(0.16)))
                }
            }
            .fixedSize()
            if let note = OwnerTodayWords.facesNote(today) {
                Text(verbatim: note).font(NV.Font.meta).foregroundStyle(surface.grey)
                    .multilineTextAlignment(alignment == .trailing ? .trailing : .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityIdentifier("owner.today.working")
    }

    /// Initials on a faint disc with a 2 pt ring inside its edge (DESIGN.MD "Faces"). The disc grows with the letters;
    /// the card's spoken sentence carries the names.
    private func face(_ shift: OwnerToday.Shift) -> some View {
        let parts = shift.employeeName.split(separator: " ")
        let letters = "\(parts.first?.prefix(1) ?? "")\(parts.dropFirst().last?.prefix(1) ?? "")".uppercased()
        return Text(verbatim: letters)
            .font(NV.Font.inter(12.5, .semibold, relativeTo: .footnote)).foregroundStyle(surface.ink)
            .frame(width: side, height: side)
            .background(Circle().fill(Color.white.opacity(0.1)))
            .overlay(Circle().strokeBorder(ring(OwnerTodayWords.state(shift)), lineWidth: 2))
            .transition(.inPlace)
    }

    private func ring(_ state: OwnerTodayWords.State) -> Color {
        switch state {
        case .on: surface.success
        case .attention: surface.warning
        case .ahead, .done: Color.white.opacity(0.28)
        }
    }
}

/// Today's card while Home loads, in its own shape: header, the figure beside the faces, the alert, the foot.
struct OwnerTodaySkeleton: View {
    var body: some View {
        let ink = SurfaceInk.feature
        VStack(alignment: .leading, spacing: 0) {
            HStack { Bone(width: 70, height: 16); Spacer(); Bone(width: 44, height: 12) }
                .padding(.horizontal, NV.Space.inset).padding(.top, 16).padding(.bottom, 10)
            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 10) { Bone(width: 96, height: 40); Bone(width: 80, height: 13); Bone(width: 140, height: 13) }
                Spacer()
                HStack(spacing: 6) { ForEach(0..<4, id: \.self) { _ in Circle().fill(ink.quiet).frame(width: 36, height: 36) } }
            }
            .padding(.horizontal, NV.Space.inset).padding(.bottom, 18)
            Rectangle().fill(ink.line).frame(height: 1).padding(.horizontal, NV.Space.inset)
            VStack(alignment: .leading, spacing: 7) { Bone(width: 200, height: 14); Bone(width: 230, height: 11) }
                .padding(.horizontal, NV.Space.inset).padding(.leading, 20).frame(minHeight: 66)
            Rectangle().fill(ink.line).frame(height: 1)
            Color.clear.frame(height: 62)
        }
        .modifier(Shimmer())
        .featureCard(padding: 0)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Loading"))
        .transition(.inPlace)
    }
}

/// Today did not load: the card keeps its place and colour, says so, and offers Try again.
struct OwnerTodayProblem: View {
    let error: APIError
    let retry: () async -> Void
    @State private var trying = false
    private let surface = SurfaceInk.feature
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Today"))
            VStack(alignment: .leading, spacing: 4) {
                (error == .offline ? Text("You’re offline. Today didn’t load.") : Text("Today didn’t load."))
                    .font(NV.Font.title).foregroundStyle(surface.ink)
                (error == .offline ? Text("Connect to Wi‑Fi or cellular data, then try again.") : Text("Try again in a moment."))
                    .font(NV.Font.bodySmall).foregroundStyle(surface.ink2)
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, NV.Space.inset).padding(.top, 2).padding(.bottom, 18)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("owner.today.strip")
            Rectangle().fill(surface.line).frame(height: 1)
            Button {
                guard !trying else { return }
                trying = true
                Task { await retry(); trying = false }
            } label: {
                HStack(spacing: 8) {
                    if trying { ProgressView().tint(.white).transition(.inPlace) }
                    Text("Try again").font(NV.Font.bodySmallStrong).foregroundStyle(surface.link)
                }
                .frame(maxWidth: .infinity, minHeight: 54)
                .background(surface.rowFill)
                .contentShape(Rectangle())
            }
            .buttonStyle(RowPressStyle())
            .disabled(trying)
            .padding(.horizontal, 8).padding(.bottom, 8)
            .accessibilityIdentifier("owner.today.retry")
        }
        .featureCard(padding: 0)
        .transition(.inPlace)
    }
}

/// Today in words. Never a row of zeros.
enum OwnerTodayWords {
    enum State { case on, attention, ahead, done }

    /// "Next starts at 2:00 PM", while a shift is still to start.
    static func nextStart(_ t: OwnerToday) -> String? {
        t.shifts.filter { $0.startAt > .now }.map(\.startAt).min()
            .map { String(localized: "Next starts at \(Format.clock($0, timeZone: t.timeZone))") }
    }

    /// What VoiceOver reads for the figure and the faces: "2 of 4 clocked in. Next starts at 2:00 PM. Luis Ortiz,
    /// working. Pedro Santiago, not in yet."
    static func spoken(_ t: OwnerToday) -> Text {
        var parts = [String(localized: "\(t.working.count) of \(t.shifts.count) clocked in")]
        if let next = nextStart(t) { parts.append(next) }
        for shift in ordered(t.shifts) {
            let words = statusString(shift) ?? String(localized: "starts at \(Format.clock(shift.startAt, timeZone: t.timeZone))")
            parts.append("\(shift.employeeName), \(words)")
        }
        return Text(verbatim: parts.joined(separator: ". "))
    }

    /// The short line under the faces: who's on break, else who's next.
    static func facesNote(_ t: OwnerToday) -> String? {
        let breaks = t.shifts.filter { $0.status == "on_break" }
        if let first = breaks.first {
            let name = first.employeeName.split(separator: " ").first.map(String.init) ?? first.employeeName
            return breaks.count == 1 ? String(localized: "\(name) on break") : String(localized: "\(breaks.count) on break")
        }
        return nil
    }

    /// Shifts that need a look, most pressing first: not in yet, no clock-in, then late. The server's missed list counts
    /// too, for a shift it no longer lists with today's.
    static func needingLook(_ t: OwnerToday) -> [OwnerToday.Shift] {
        let listed = ordered(t.shifts).filter { state($0) == .attention }
        let ids = Set(listed.map(\.id))
        return listed + t.missed.filter { !ids.contains($0.id) }.sorted { $0.startAt < $1.startAt }
    }

    static func needsLook(_ t: OwnerToday) -> OwnerToday.Shift? { needingLook(t).first }

    /// "Pedro Santiago isn’t in yet", "… has no clock-in", "… is 12 min late".
    static func problem(_ shift: OwnerToday.Shift) -> Text {
        switch shift.status {
        case "no_punches": return Text("\(shift.employeeName) has no clock-in")
        case "not_clocked_in":
            if let minutes = shift.minutesSinceStart, minutes > 0 { return Text("\(shift.employeeName) is \(minutes) min late") }
            return Text("\(shift.employeeName) isn’t in yet")
        case "clocked_in":
            if let minutes = shift.lateMinutes, minutes > 0 { return Text("\(shift.employeeName) is \(minutes) min late") }
            return Text("\(shift.employeeName) came in late")
        default: return Text("\(shift.employeeName) isn’t in yet")
        }
    }

    static func state(_ shift: OwnerToday.Shift) -> State {
        switch shift.status {
        case "clocked_in": shift.late ? .attention : .on
        case "on_break": .on
        case "not_clocked_in", "no_punches": .attention
        case "done": .done
        default: .ahead
        }
    }

    /// Not in yet, then no clock-in, late, on break, working, starting, still to come; each by start time. Done shifts
    /// are left out.
    static func ordered(_ shifts: [OwnerToday.Shift]) -> [OwnerToday.Shift] {
        func rank(_ s: OwnerToday.Shift) -> Int {
            switch s.status {
            case "not_clocked_in": 0
            case "no_punches": 1
            case "clocked_in": s.late ? 2 : 4
            case "on_break": 3
            case "starting": 5
            default: 6
            }
        }
        return shifts.filter { $0.status != "done" }.sorted { (rank($0), $0.startAt) < (rank($1), $1.startAt) }
    }

    static func statusString(_ shift: OwnerToday.Shift) -> String? {
        switch shift.status {
        case "not_clocked_in": String(localized: "Not in yet")
        case "no_punches": String(localized: "No clock-in")
        case "on_break": String(localized: "On break")
        case "clocked_in":
            if shift.late, let minutes = shift.lateMinutes, minutes > 0 { String(localized: "\(minutes) min late") }
            else if shift.late { String(localized: "Late") }
            else { String(localized: "Working") }
        case "starting": String(localized: "Starting")
        default: nil
        }
    }

    /// "Since 9:02 AM · Calle Loíza" while working; "Shift started 9:00 AM · Plaza" when not in yet; otherwise the hours,
    /// with "+1 day" on an end past midnight.
    static func when(_ shift: OwnerToday.Shift, timeZone: String) -> String {
        if shift.isWorking, let since = shift.firstClockInAt {
            return Dotted.join([String(localized: "Since \(Format.clock(since, timeZone: timeZone))"), shift.locationName])
        }
        if shift.status == "not_clocked_in" || shift.status == "no_punches" {
            return String(localized: "Shift started \(Format.clock(shift.startAt, timeZone: timeZone)) · \(shift.locationName)")
        }
        let overnight = Format.instantISODay(shift.startAt, timeZone: timeZone) != Format.instantISODay(shift.endAt, timeZone: timeZone)
        let range = Format.clock(shift.startAt, timeZone: timeZone) + Format.rangeDash + Format.clock(shift.endAt, timeZone: timeZone)
            + (overnight ? "\u{00A0}" + Format.nextDay : "")
        return Dotted.join([range, shift.locationName])
    }
}
