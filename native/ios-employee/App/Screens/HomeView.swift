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
                if let home = store.home.value {
                    ShiftCard(home: home, open: { tab = .schedule })
                    if !home.unpublishedLocations.isEmpty {
                        Notice(icon: "info", text: Text("Not published yet at \(ListFormatter.localizedString(byJoining: home.unpublishedLocations)). Shifts there may still change."))
                    }
                    attention(home)
                } else if store.home.isLoading || store.home == .idle {
                    SkeletonCard().accessibilityLabel(Text("Loading"))
                }
                if let error = store.home.error { LoadFailure(error: error) { await store.load() } }
                shortcuts
            }
            .padding(.horizontal, NV.Space.gutter)
            .padding(.bottom, 24)
        }
        .background(NV.Color.canvas)
        .refreshable { await store.load() }
        .task { if store.home == .idle { await store.load() } }
        .toolbar(.hidden, for: .navigationBar)
        .accessibilityIdentifier("home")
    }

    private var greeting: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Hi, \(me.employee.firstName)").font(NV.Font.display).foregroundStyle(NV.Color.ink)
                .accessibilityAddTraits(.isHeader)
            Text(verbatim: me.profile.workspace).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
        }
        .padding(.top, 12).padding(.bottom, 4)
    }

    @ViewBuilder private func attention(_ home: Home) -> some View {
        if home.attention.isEmpty {
            if home.allSet {
                HStack(spacing: 12) {
                    IconBadge(name: "checkCircle", tint: NV.Color.green, fill: NV.Color.green50)
                    Text("You’re all set.").font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                }
                .card()
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                Text("Needs your attention").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink)
                    .accessibilityAddTraits(.isHeader).padding(.bottom, 8)
                ForEach(home.attention) { item in
                    Button { tab = item.kind == "schedule" ? .schedule : item.kind == "time_correction" ? .time : .requests } label: {
                        HStack(spacing: 12) {
                            IconBadge(name: icon(item.kind), tint: item.required ? NV.Color.amber : NV.Color.teal, fill: item.required ? NV.Color.amber50 : NV.Color.teal50)
                            Text(verbatim: item.label).font(NV.Font.body).foregroundStyle(NV.Color.ink).multilineTextAlignment(.leading)
                            Spacer(minLength: 8)
                            Icon("caretRight", size: 16).foregroundStyle(NV.Color.grey)
                        }
                        .frame(minHeight: NV.touch)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(PressableStyle())
                    if item.id != home.attention.last?.id { Divider().overlay(NV.Color.line) }
                }
            }
            .card()
        }
    }

    private func icon(_ kind: String) -> String {
        switch kind { case "schedule": "calendar"; case "time_off": "timeOff"; case "time_correction": "fixTime"; default: "swap" }
    }

    /// Four balanced tiles with full labels (iPhone finding): equal 2x2 grid, labels wrap instead of truncating, one
    /// column at accessibility text sizes.
    private var shortcuts: some View {
        let items: [(LocalizedStringKey, String, AppTab)] = [
            ("Time off", "timeOff", .requests), ("Can’t work", "cantWork", .requests),
            ("Swap shift", "swap", .requests), ("Fix my time", "fixTime", .time),
        ]
        let columns = typeSize.isAccessibilitySize ? [GridItem(.flexible())] : [GridItem(.flexible(), spacing: NV.Space.cardGap), GridItem(.flexible())]
        return VStack(alignment: .leading, spacing: 8) {
            Text("Shortcuts").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                .padding(.top, 8)
            LazyVGrid(columns: columns, spacing: NV.Space.cardGap) {
                ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                    Button { tab = item.2 } label: {
                        VStack(alignment: .leading, spacing: 10) {
                            IconBadge(name: item.1)
                            Text(item.0).font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                        }
                        .frame(maxWidth: .infinity, minHeight: typeSize.isAccessibilitySize ? 0 : 104, alignment: .topLeading)
                        .card(padding: 14)
                    }
                    .buttonStyle(PressableStyle())
                }
            }
        }
    }
}

struct ShiftCard: View {
    let home: Home
    var open: () -> Void
    var body: some View {
        let shift = home.currentShift ?? home.nextShift
        Button(action: open) {
            VStack(alignment: .leading, spacing: 10) {
                Text(home.currentShift != nil ? "On shift now" : "Next shift")
                    .font(NV.Font.metaStrong).foregroundStyle(NV.Color.teal)
                if let shift {
                    Text(verbatim: Format.longDay(shift.date)).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                    Text(verbatim: Format.timeRange(shift.startTime, shift.endTime)).font(NV.Font.figure).foregroundStyle(NV.Color.ink)
                    ShiftMeta(shift: shift)
                } else {
                    Text("No upcoming shifts").font(NV.Font.title).foregroundStyle(NV.Color.ink)
                    Text("New shifts show here when they’re published.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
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

struct ShiftMeta: View {
    let shift: Shift
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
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

struct Notice: View {
    let icon: String
    let text: Text
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Icon(icon, size: 18).foregroundStyle(NV.Color.teal)
            text.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NV.Color.teal50, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

struct SkeletonCard: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach([0.35, 0.7, 0.5], id: \.self) { width in
                RoundedRectangle(cornerRadius: 6).fill(NV.Color.quiet).frame(height: 16)
                    .containerRelativeFrame(.horizontal) { length, _ in length * width }
            }
        }
        .card()
    }
}
