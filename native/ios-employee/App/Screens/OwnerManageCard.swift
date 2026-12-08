import SwiftUI
import NevoraEmployeeKit

/// More's way into the Owner's weekly work that isn't a tab: Timecards, team availability, the hours export, checklists
/// and adding a Clocker tablet. History is on Requests, and sign-in help and time-off balances are on each person in Team.
struct OwnerManageCard: View {
    let owner: OwnerMe
    var team: TeamStore?
    var checklists: OwnerChecklistsStore?
    @State private var addingTablet = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Manage"))
            row(icon: "clock", title: Text("Timecards"), detail: Text("Approve weeks and fix time"), id: "owner.manage.timecards") {
                TimecardsView(timeZone: owner.profile.timeZone)
            }
            RowDivider(inset: NV.Space.inset + 52)
            row(icon: "availability", title: Text("Availability"), detail: Text("Who has sent theirs, and the deadline"), id: "owner.manage.availability") {
                TeamAvailabilityView()
            }
            RowDivider(inset: NV.Space.inset + 52)
            row(icon: "briefcase", title: Text("Export hours"), detail: Text("A spreadsheet file to share"), id: "owner.manage.export") {
                HoursExportView(timeZone: owner.profile.timeZone)
            }
            if let checklists {
                RowDivider(inset: NV.Space.inset + 52)
                row(icon: "checklist", title: Text("Checklists"), detail: Text("Opening, closing and other routines"), id: "owner.manage.checklists") {
                    OwnerChecklistsView(store: checklists, timeZone: owner.profile.timeZone)
                }
            }
            if let team {
                RowDivider(inset: NV.Space.inset + 52)
                Button { addingTablet = true } label: {
                    CardRow(leading: { RowGlyph(name: "tablet") }, title: Text("Add a Clocker tablet"),
                            detail: Text("A setup code the tablet scans"), trailing: {
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("owner.manage.clocker")
                .sheet(isPresented: $addingTablet) { ClockerSetupSheet(team: team) }
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.manage")
    }

    private func row<Destination: View>(icon: String, title: Text, detail: Text, id: String, @ViewBuilder destination: () -> Destination) -> some View {
        NavigationLink(destination: destination) {
            CardRow(leading: { RowGlyph(name: icon) }, title: title, detail: detail, trailing: {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            })
        }
        .buttonStyle(RowPressStyle())
        .accessibilityIdentifier(id)
    }
}

/// On a person in Team: help them sign in, and their time-off balance.
struct PersonHelpCard: View {
    let person: PersonDetail

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if person.active && person.role != .owner {
                NavigationLink { SignInHelpView(employeeId: person.id, name: person.firstName) } label: {
                    CardRow(leading: { RowGlyph(name: "lock") }, title: Text("Help them sign in"), detail: Text("A reset code or their Clocker PIN"), trailing: {
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    })
                }
                .buttonStyle(RowPressStyle())
                .accessibilityIdentifier("person.signInHelp")
                RowDivider(inset: NV.Space.inset + 52)
            }
            NavigationLink { TimeOffBalanceView(employeeId: person.id, name: person.firstName) } label: {
                CardRow(leading: { RowGlyph(name: "timeOff") }, title: Text("Time off balance"), detail: Text("Balances, history and adjustments"), trailing: {
                    Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                })
            }
            .buttonStyle(RowPressStyle())
            .accessibilityIdentifier("person.balance")
        }
        .padding(.vertical, 4)
        .card(padding: 0)
        .accessibilityElement(children: .contain)
    }
}
