import SwiftUI
import NevoraEmployeeKit

struct HomeView: View {
    let me: Me
    let store: HomeStore
    @Binding var tab: AppTab
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                greeting
                content
                shortcuts
            }
            .padding(.horizontal, NV.Space.gutter)
            .padding(.bottom, 28)
            .animation(Motion.arrive, value: store.home.value == nil)
        }
        .background(NV.Color.canvas)
        .refreshable { await store.load() }
        .task { if store.home == .idle { await store.load() } }
        .toolbar(.hidden, for: .navigationBar)
    }

    private var greeting: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: Format.longDay(Format.today(in: me.profile.timeZone)))
                .font(NV.Font.metaStrong).foregroundStyle(NV.Color.grey)
            Text("Hi, \(me.employee.firstName)").font(NV.Font.display).foregroundStyle(NV.Color.ink)
                .accessibilityAddTraits(.isHeader)
            FreshnessLine(updated: store.updatedAt, offline: store.home.error == .offline)
        }
        .padding(.top, 14).padding(.bottom, 6)
    }

    @ViewBuilder private var content: some View {
        if let home = store.home.value {
            if let error = store.home.error, error != .offline {
                StatePanel(tone: .warning, title: Text("Home didn’t refresh."), message: Text("You’re seeing what loaded earlier. Try again."),
                           actionTitle: "Try again") { await store.load() }
            }
            ShiftCard(home: home, open: { tab = .schedule }).arrive(0)
            if !home.unpublishedLocations.isEmpty {
                Notice(text: Text("\(ListFormatter.localizedString(byJoining: home.unpublishedLocations)): this week isn’t published yet. Shifts there can still change."))
                    .arrive(1)
            }
            attention(home).arrive(2)
        } else if let error = store.home.error {
            StatePanel(tone: error == .offline ? .warning : .problem, icon: error == .offline ? "offline" : nil,
                       title: error == .offline ? Text("You’re offline.") : Text("Your next shift didn’t load."),
                       message: error == .offline ? Text("Connect to Wi‑Fi or cellular data, then try again.") : Text("Try again in a moment."),
                       actionTitle: "Try again") { await store.load() }
        } else {
            ShiftCardSkeleton()
            RowsSkeleton(rows: 2)
        }
    }

    @ViewBuilder private func attention(_ home: Home) -> some View {
        if home.attention.isEmpty {
            if home.allSet {
                HStack(spacing: 12) {
                    IconBadge(name: "checkCircle", tint: NV.Color.green, fill: NV.Color.green50)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("You’re all set").font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                        Text("Nothing needs you right now.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                    }
                }
                .card()
                .accessibilityElement(children: .combine)
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text("Needs you").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                    Spacer()
                    Text(verbatim: "\(home.attention.count)").font(NV.Font.metaStrong).monospacedDigit()
                        .foregroundStyle(NV.Color.teal).padding(.horizontal, 9).frame(minHeight: 22)
                        .background(Capsule().fill(NV.Color.teal50)).accessibilityHidden(true)
                }
                .padding(.bottom, 6)
                ForEach(home.attention) { item in
                    Button { tab = item.kind == "schedule" ? .schedule : item.kind == "time_correction" ? .time : .requests } label: {
                        HStack(spacing: 12) {
                            IconBadge(name: icon(item.kind), tint: item.required ? NV.Color.amber : NV.Color.teal, fill: item.required ? NV.Color.amber50 : NV.Color.teal50)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: item.label).font(NV.Font.body).foregroundStyle(NV.Color.ink).multilineTextAlignment(.leading)
                                // Schedule items are keyed by week; name the week so two alerts never read the same.
                                if item.kind == "schedule", CalendarMath.date(item.id) != nil {
                                    Text("Week of \(Format.weekRange(item.id))").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                                }
                            }
                            Spacer(minLength: 8)
                            Icon("caretRight", size: 14).foregroundStyle(NV.Color.grey)
                        }
                        .padding(.vertical, 10)
                        .frame(minHeight: NV.touch)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(PressableStyle())
                    if item.id != home.attention.last?.id || item.kind != home.attention.last?.kind { Divider().overlay(NV.Color.line).padding(.leading, 48) }
                }
            }
            .card()
        }
    }

    private func icon(_ kind: String) -> String {
        switch kind { case "schedule": "calendar"; case "time_off": "timeOff"; case "time_correction": "fixTime"; default: "swap" }
    }

    /// Four balanced tiles with full labels (iPhone finding): an equal 2×2 grid whose labels wrap instead of truncating,
    /// and one column at accessibility text sizes.
    private var shortcuts: some View {
        let items: [(LocalizedStringKey, String, AppTab)] = [
            ("Time off", "timeOff", .requests), ("Can’t work", "cantWork", .requests),
            ("Swap shift", "swap", .requests), ("Fix my time", "fixTime", .time),
        ]
        let columns = typeSize.isAccessibilitySize ? [GridItem(.flexible())] : [GridItem(.flexible(), spacing: NV.Space.cardGap), GridItem(.flexible())]
        return VStack(alignment: .leading, spacing: 10) {
            Text("Shortcuts").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                .padding(.top, 10)
            LazyVGrid(columns: columns, spacing: NV.Space.cardGap) {
                ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                    Button { tab = item.2 } label: {
                        VStack(alignment: .leading, spacing: 12) {
                            IconBadge(name: item.1)
                            Spacer(minLength: 0)
                            Text(item.0).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(maxWidth: .infinity, minHeight: typeSize.isAccessibilitySize ? 0 : 96, alignment: .topLeading)
                        .card(padding: 14)
                    }
                    .buttonStyle(PressableStyle())
                    .sensoryFeedback(.selection, trigger: tab)
                    .arrive(3 + index)
                }
            }
        }
    }
}

/// Next or current shift: when, then a start-to-end line, then where.
struct ShiftCard: View {
    let home: Home
    var open: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false

    var body: some View {
        let shift = home.currentShift ?? home.nextShift
        let live = home.currentShift != nil
        Button(action: open) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 8) {
                    if live {
                        Circle().fill(NV.Color.green).frame(width: 8, height: 8)
                            .overlay(Circle().stroke(NV.Color.green.opacity(0.35), lineWidth: 6).scaleEffect(pulse ? 1.6 : 0.8).opacity(pulse ? 0 : 1))
                            .onAppear { if !reduceMotion { withAnimation(.easeOut(duration: 1.6).repeatForever(autoreverses: false)) { pulse = true } } }
                    }
                    Text(live ? "On shift now" : "Next shift").font(NV.Font.metaStrong).foregroundStyle(live ? NV.Color.green : NV.Color.teal)
                    Spacer()
                    if let shift, let when = Format.relativeDay(shift.date, timeZone: home.timeZone) {
                        Text(when).font(NV.Font.caption).foregroundStyle(NV.Color.teal)
                            .padding(.horizontal, 10).frame(minHeight: 24).background(Capsule().fill(NV.Color.teal50))
                    }
                }
                if let shift {
                    Text(verbatim: Format.longDay(shift.date)).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                    TimeLine(shift: shift)
                    ShiftMeta(shift: shift)
                } else {
                    Text("No upcoming shifts").font(NV.Font.title).foregroundStyle(NV.Color.ink)
                    Text("New shifts show up here once they’re published.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                }
            }
            .card()
        }
        .buttonStyle(PressableStyle())
        .accessibilityElement(children: .combine)
        .accessibilityHint(Text("Opens your schedule"))
        .accessibilityIdentifier("home.shift")
    }
}

/// Start and end joined by a short rail, with the length on the end row.
struct TimeLine: View {
    let shift: Shift
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            row(Format.time(shift.startTime), dot: true, detail: nil)
            Rectangle().fill(NV.Color.tealEdge).frame(width: 2, height: 14).padding(.leading, 4)
            row(Format.time(shift.endTime), dot: false, detail: Text("\(Format.hours(minutes: shift.minutes)) h"))
        }
    }
    private func row(_ time: String, dot: Bool, detail: Text?) -> some View {
        HStack(spacing: 12) {
            Circle().strokeBorder(NV.Color.teal, lineWidth: 2).background(Circle().fill(dot ? NV.Color.teal : NV.Color.card))
                .frame(width: 10, height: 10)
            Text(verbatim: time).font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
            if let detail { detail.font(NV.Font.meta).foregroundStyle(NV.Color.grey) }
        }
    }
}

struct ShiftMeta: View {
    let shift: Shift
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label { Text(verbatim: shift.locationName) } icon: { Icon("location", size: 16) }
            if let position = shift.positionName {
                Label { Text(verbatim: position) } icon: { Icon("position", size: 16) }
            }
            if shift.designatedLead {
                Label { Text("Lead for this shift") } icon: { Icon("lead", size: 16) }
            }
        }
        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
    }
}
