import SwiftUI
import UIKit
import NevoraEmployeeKit

/// Profile: who you are and how you sign in, opened by tapping your name at the top of More (Jose, Dec 9, 2026). Your
/// details (name, Employee ID, locations, email, phone), then Sign-in and security (password, Face ID), then Sign out
/// and Delete my account. More keeps your work and the app's settings.
///
/// An Employee's name is changed by their manager. An Owner changes theirs on their own page in Team, the same edit the
/// server already allows for them there, so Profile's Name row opens that page.
struct ProfileView: View {
    struct Person {
        let name: String
        let firstName: String
        let lastName: String
        let sub: Text
        let employeeId: String
        let locations: [String]
        var allLocations = false
        let email: String?
        let phone: String?
    }

    let person: Person
    var owner = false
    /// The Owner's Team, for the Name row.
    var team: TeamStore? = nil
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var contact: ContactStore?
    @State private var editing: ContactField?
    @State private var changingPassword = false
    @State private var openingTeamPage = false
    @State private var copied = false
    /// Puts Copy back; a second tap starts it over, so the first tap's timer can't cut the second "Copied" short.
    @State private var copyReset: Task<Void, Never>?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                header.arrive(0)
                details.arrive(1)
                CardGroup(title: Text("Sign-in and security")) {
                    PasswordRow { changingPassword = true }
                    FaceIDRow()
                }
                .arrive(2)
                AccountActions(employeeId: person.employeeId)
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 28)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Profile"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        // Not cancelled by a redraw (see HeroScreen). The name comes from the account read, so it's read again too.
        .refreshable { await Task { await contact?.load(); await app.confirm() }.value }
        .sheet(item: $editing) { field in if let contact { ContactSheet(store: contact, start: field) } }
        .sheet(isPresented: $changingPassword) { ChangePasswordSheet() }
        .navigationDestination(isPresented: $openingTeamPage) {
            if let team { PersonView(store: team, id: person.employeeId) }
        }
        .feedback(.done, trigger: copied) { _, now in now }
        .task {
            if contact == nil { contact = ContactStore(app: app, owner: owner) }
            if contact?.contact == nil { await contact?.load() }
        }
    }

    /// The large initials, the name and the role, as on a person's page in Team.
    private var header: some View {
        (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(spacing: 14))) {
            Initials(first: person.firstName, last: person.lastName, large: true)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: person.name).font(NV.Font.title).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                person.sub.font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("profile.header")
    }

    /// The details as the contact read has them once it's here, so a save shows at once.
    private var details: some View {
        let read = contact?.contact
        return ProfileDetails(
            locations: person.locations, allLocations: person.allLocations,
            email: read.map { $0.email.isEmpty ? nil : $0.email } ?? person.email,
            phone: read.map { $0.phone.isEmpty ? nil : $0.phone } ?? person.phone,
            pendingEmail: read?.pending?.email, signInEmail: owner, edit: { editing = $0 }
        ) {
            nameRow
            RowDivider()
            idRow
            RowDivider()
        }
    }

    @ViewBuilder private var nameRow: some View {
        if owner, team != nil {
            Button { openingTeamPage = true } label: {
                ProfileLine(label: "Name", value: Text(verbatim: person.name), note: Text("Change it on your page in Team."), chevron: true)
            }
            .buttonStyle(RowPressStyle())
            .accessibilityHint(Text("Opens your page in Team"))
            .accessibilityIdentifier("profile.name")
        } else if owner {
            ProfileLine(label: "Name", value: Text(verbatim: person.name), note: Text("Change it on your page in Team."))
                .accessibilityIdentifier("profile.name")
        } else {
            ProfileLine(label: "Name", value: Text(verbatim: person.name), note: Text("Ask your manager or Owner to change your name."))
                .accessibilityIdentifier("profile.name")
        }
    }

    /// The ID you sign in with, and a way to copy it (the answer to Forgot ID? once you're signed in).
    private var idRow: some View {
        let stacked = typeSize.isAccessibilitySize
        return (stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 12))) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Employee ID").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                Text(verbatim: person.employeeId).font(NV.Font.body).foregroundStyle(NV.Color.ink).textSelection(.enabled)
                Text("You sign in with it.").font(NV.Font.meta).foregroundStyle(NV.Color.ink2)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: stacked ? .infinity : nil, alignment: .leading)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("profile.employeeId")
            if !stacked { Spacer(minLength: 0) }
            Button { copyId() } label: {
                HStack(spacing: 6) {
                    Icon(copied ? "check" : "copy", size: 16)
                    copied ? Text("Copied") : Text("Copy")
                }
                .font(NV.Font.bodySmallStrong).foregroundStyle(copied ? NV.Color.green : NV.Color.teal)
                .contentTransition(.interpolate)
                .frame(minWidth: NV.target, minHeight: NV.target).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(copied ? Text("Employee ID copied") : Text("Copy Employee ID"))
            .accessibilityIdentifier("profile.copyId")
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 8)
    }

    private func copyId() {
        UIPasteboard.general.string = person.employeeId
        withMotion(Motion.arrive) { copied = true }
        UIAccessibility.post(notification: .announcement, argument: String(localized: "Employee ID copied"))
        copyReset?.cancel()
        copyReset = Task {
            try? await Task.sleep(for: .seconds(2.4))
            guard !Task.isCancelled else { return }
            withMotion(Motion.arrive) { copied = false }
        }
    }
}

/// One fact on Profile: the label, the value, a line under it, and a chevron when the row opens something.
struct ProfileLine: View {
    let label: LocalizedStringKey
    let value: Text
    var note: Text? = nil
    var chevron = false

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                value.font(NV.Font.body).foregroundStyle(NV.Color.ink)
                if let note { note.font(NV.Font.meta).foregroundStyle(NV.Color.ink2) }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            if chevron { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron).accessibilityHidden(true) }
        }
        .padding(.horizontal, NV.Space.inset).padding(.vertical, 12)
        .frame(minHeight: NV.target)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
