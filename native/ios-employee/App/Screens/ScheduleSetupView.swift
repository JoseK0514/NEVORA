import SwiftUI
import NevoraEmployeeKit

/// Schedule > Scheduling setup (Dec 10, 2026): the Owner's one place for what scheduling reads, as the web's Schedule
/// settings groups it. Each row opens its own screen.
struct ScheduleSetupView: View {
    let schedule: OwnerScheduleStore
    @Environment(AppModel.self) private var app
    @State private var settings: ScheduleSettingsStore?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                CardGroup {
                    SetupLinkRow(icon: "clock", title: Text("Shift times"), detail: Text("Each location’s shifts and how many people they need"),
                                 identifier: "setup.shiftTimes") { ShiftTimesView() }
                    RowDivider(inset: NV.Space.inset + 52)
                    SetupLinkRow(icon: "team", title: Text("Staffing"), detail: staffingDetail, identifier: "setup.staffing") { StaffingView(store: settings) }
                    RowDivider(inset: NV.Space.inset + 52)
                    SetupLinkRow(icon: "requests", title: Text("Shift requests"), detail: Text("How trades and cover requests are approved"),
                                 identifier: "setup.requests") {
                        if let settings { RequestPolicyView(store: settings) }
                    }
                }
                .arrive(0)
                weekStart.arrive(1)
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Scheduling setup"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await settings?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: settings?.settings.value)
        .task {
            if settings == nil { settings = ScheduleSettingsStore(app: app) }
            if settings?.settings.value == nil { await settings?.load() }
        }
        .accessibilityIdentifier("owner.setup")
    }

    /// "People per shift and the Lead rule", or how many locations still need it.
    private var staffingDetail: Text {
        let unset = settings?.settings.value?.staffing.filter { !$0.isSet }.count ?? 0
        if unset == 1 { return Text("1 location isn’t set yet") }
        if unset > 1 { return Text("\(unset) locations aren’t set yet") }
        return Text("People per shift and the Lead rule")
    }

    /// The week start is the web's (Scheduling rules > Week starts on); the phone only shows it.
    @ViewBuilder private var weekStart: some View {
        if let read = settings?.settings.value {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Week starts on").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                    Spacer(minLength: 8)
                    Text(verbatim: read.weekStartsOn.map(Format.dayName) ?? String(localized: "Unavailable"))
                        .font(NV.Font.body).foregroundStyle(NV.Color.ink2)
                }
                Text("Change it on the web, in Scheduling rules.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
            .card(padding: 18)
            .accessibilityIdentifier("setup.weekStart")
        } else if let error = settings?.settings.error {
            LoadProblem(error: error, failed: Text("Scheduling settings didn’t load.")) { await settings?.load() }
        }
    }
}

/// The Schedule tab's way into Scheduling setup: one row in its own card, under Open shifts.
struct ScheduleSetupEntry: View {
    let schedule: OwnerScheduleStore
    var body: some View {
        NavigationLink { ScheduleSetupView(schedule: schedule) } label: {
            CardRow(leading: { RowGlyph(name: "fillWeek") }, title: Text("Scheduling setup"),
                    detail: Text("Shift times, staffing and requests")) {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            }
        }
        .buttonStyle(RowPressStyle())
        .card(padding: 0)
        .accessibilityIdentifier("owner.schedule.setup")
    }
}
