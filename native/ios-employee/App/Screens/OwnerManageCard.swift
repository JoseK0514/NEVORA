import SwiftUI
import NevoraEmployeeKit

/// More's way into the Owner's work that isn't a tab: Timecards, team availability, Team updates, checklists and the
/// hours export, then breaks and time off and locations. Clocker tablets sit under Your company. History is on Requests, and sign-in help,
/// time-off balances and no-show history are on each person in Team.
struct OwnerManageCard: View {
    let owner: OwnerMe
    var checklists: OwnerChecklistsStore?

    var body: some View {
        CardGroup(title: Text("Manage")) {
            // Weekly work first, then setup that changes rarely.
            NavLinkRow(icon: "clock", title: Text("Timecards"), detail: Text("Approve weeks and fix time"), id: "owner.manage.timecards") {
                TimecardsView(timeZone: owner.profile.timeZone)
            }
            NavLinkRow(icon: "availability", title: Text("Availability"), detail: Text("Who has sent theirs, and the deadline"),
                       id: "owner.manage.availability") {
                TeamAvailabilityView()
            }
            NavLinkRow(icon: "megaphone", title: Text("Team updates"), detail: Text("Send a message and see who read it"),
                       id: "owner.manage.updates") {
                OwnerUpdatesView()
            }
            if let checklists {
                NavLinkRow(icon: "checklist", title: Text("Checklists"), detail: Text("Opening, closing and other routines"),
                           id: "owner.manage.checklists") {
                    OwnerChecklistsView(store: checklists, timeZone: owner.profile.timeZone)
                }
            }
            NavLinkRow(icon: "briefcase", title: Text("Export hours"), detail: Text("A spreadsheet file to share"), id: "owner.manage.export") {
                HoursExportView(timeZone: owner.profile.timeZone)
            }
            NavLinkRow(icon: "coffee", title: Text("Breaks and time off"), detail: Text("Break types and time-off policies"),
                       id: "owner.manage.policies") {
                OwnerPoliciesView()
            }
            NavLinkRow(icon: "location", title: Text("Locations"), detail: Text("Add, change or close where your team works"),
                       id: "owner.manage.locations") {
                LocationsView()
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.manage")
    }
}

struct OwnerClockerTablets: View {
    let team: TeamStore
    let timeZone: String
    @Environment(AppModel.self) private var app
    @State private var store: ClockerSetupStore?
    @State private var sheet: Setup?

    private enum Setup: Identifiable {
        case add, replace(ClockerTablet)
        var id: String {
            switch self {
            case .add: "add"
            case .replace(let tablet): "tablet:" + tablet.id
            }
        }
        var tablet: ClockerTablet? {
            if case .replace(let tablet) = self { return tablet }
            return nil
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                Button { sheet = .add } label: { Text("Add a Clocker tablet") }
                    .buttonStyle(PrimaryButtonStyle())
                    .accessibilityIdentifier("clocker.tablets.add")
                inventory
            }
            .padding(.horizontal, NV.Space.gutter)
            .padding(.vertical, 12)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Clocker tablets"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await store?.loadTablets() }
        .task {
            if store == nil { store = ClockerSetupStore(app: app) }
            await store?.loadTablets()
        }
        .sheet(item: $sheet, onDismiss: { Task { await store?.loadTablets() } }) { action in
            ClockerSetupSheet(team: team, replacement: action.tablet)
        }
    }

    @ViewBuilder private var inventory: some View {
        if let tablets = store?.tablets.value {
            if tablets.isEmpty {
                StatePanel(tone: .info, icon: "tablet", title: Text("No Clocker tablets yet"))
            } else {
                VStack(spacing: 0) {
                    ForEach(tablets) { tablet in
                        if tablet.id != tablets.first?.id { RowDivider(inset: NV.Space.rowText) }
                        Button { sheet = .replace(tablet) } label: {
                            CardRow(leading: { RowGlyph(name: "tablet") }, title: Text(verbatim: tablet.name),
                                    detail: tabletDetail(tablet), trailing: {
                                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                            })
                        }
                        .buttonStyle(RowPressStyle())
                        .accessibilityLabel(Text(verbatim: tablet.name))
                        .accessibilityValue(tabletDetail(tablet))
                        .accessibilityHint(Text("Get a new code"))
                        .accessibilityIdentifier("clocker.tablet.\(tablet.id)")
                    }
                }
                .card(padding: 0)
            }
        } else if let error = store?.tablets.error {
            StatePanel(tone: .warning, icon: "warning",
                       title: error == .offline ? Text("You’re offline.") : Text("Clocker tablets didn’t load."),
                       actionTitle: "Try again", action: { await store?.loadTablets() })
        } else {
            ProgressView().frame(maxWidth: .infinity).padding()
                .accessibilityLabel(Text("Loading Clocker tablets"))
        }
    }

    private func tabletDetail(_ tablet: ClockerTablet) -> Text {
        let location = Text(verbatim: tablet.locationName)
        let status: Text
        switch tablet.state {
        case .pending: status = Text("Waiting for setup")
        case .active: status = Text("Connected")
        case .expired: status = Text("Code expired")
        case .revoked: status = Text("Access removed")
        case .unregistered: status = Text("Setup needed")
        }
        guard let seen = tablet.lastSeenAt else { return Text("\(location) · \(status)") }
        let date = seen.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened, locale: Format.locale,
                                                   timeZone: TimeZone(identifier: timeZone) ?? .current))
        return Text("\(location) · \(status)\nLast seen \(date)")
    }
}

/// On a person in Team: help them sign in, their time-off balance, and their no-shows.
struct PersonHelpCard: View {
    let person: PersonDetail

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if person.active && person.role != .owner {
                NavLinkRow(icon: "lock", title: Text("Help them sign in"), detail: Text("A reset code or their Clocker PIN"), id: "person.signInHelp") {
                    SignInHelpView(employeeId: person.id, name: person.firstName)
                }
                RowDivider(inset: NV.Space.rowText)
            }
            NavLinkRow(icon: "timeOff", title: Text("Time off balance"), detail: Text("Balances, history and adjustments"), id: "person.balance") {
                TimeOffBalanceView(employeeId: person.id, name: person.firstName)
            }
            if person.role != .owner {
                RowDivider(inset: NV.Space.rowText)
                NavLinkRow(icon: "cantWork", title: Text("No-show history"), detail: Text("Shifts missed with no notice"), id: "person.noShows") {
                    NoShowHistoryView(employeeId: person.id, name: person.firstName)
                }
            }
        }
        .padding(.vertical, 4)
        .card(padding: 0)
        .accessibilityElement(children: .contain)
    }
}
