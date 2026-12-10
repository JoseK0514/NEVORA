import SwiftUI
import NevoraEmployeeKit

/// Schedule > Scheduling setup (Dec 10, 2026): the Owner's one place for what scheduling reads, as the web's Schedule
/// settings groups it. Each row opens its own screen.
struct ScheduleSetupView: View {
    let schedule: OwnerScheduleStore

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                CardGroup {
                    SetupLinkRow(icon: "clock", title: Text("Shift times"), detail: Text("Each location’s shifts and how many people they need"),
                                 identifier: "setup.shiftTimes") { ShiftTimesView() }
                }
                .arrive(0)
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Scheduling setup"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .accessibilityIdentifier("owner.setup")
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
