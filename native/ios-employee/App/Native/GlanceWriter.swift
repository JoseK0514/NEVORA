import SwiftUI
import WidgetKit
import NevoraEmployeeKit

/// Keeps the widgets' snapshot current from what the screens already read. Widgets never call the server: after Home,
/// Hours now, Today or Requests load, the app writes one small file to the App Group and reloads the widgets that
/// show it. Sign-out clears it, so nothing from the last person stays on the Home Screen.
@MainActor
enum GlanceWriter {
    static let employeeKinds = ["NextShift"]
    static let ownerKinds = ["OnNow", "NeedsYou"]

    static func save(_ snapshot: GlanceSnapshot) {
        guard let store = IntentServices.glance else { return }
        // The same facts read again only move "Updated" forward; the widgets redraw that on their own timeline.
        if let old = store.read(), old.employeeId == snapshot.employeeId, old.employee == snapshot.employee, old.owner == snapshot.owner,
           snapshot.observedAt.timeIntervalSince(old.observedAt) < 5 * 60 { return }
        let roleChanged = store.read()?.role != snapshot.role
        try? store.save(snapshot)
        // A new person or role: every widget redraws, so the other role's widgets say who they are for instead of
        // asking to open NEVORA. Otherwise only the kinds that show this role's facts.
        if roleChanged { WidgetCenter.shared.reloadAllTimelines(); return }
        for kind in snapshot.role == .owner ? ownerKinds : employeeKinds { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
    }

    /// Sign-out, a session ended elsewhere, a password change, a deleted account or a closed company.
    static func clear() {
        IntentServices.glance?.clear()
        WidgetCenter.shared.reloadAllTimelines()
    }
}

/// The Employee's snapshot from Home and Hours now, and the "On shift" Live Activity kept in step with the open punch.
struct EmployeeGlance: ViewModifier {
    let employeeId: String
    let home: HomeStore?
    let hours: HoursStore?
    @Environment(LiveActivityCenter.self) private var shifts

    func body(content: Content) -> some View {
        content
            .onChange(of: home?.home.value, initial: true) { write() }
            .onChange(of: hours?.now.value, initial: true) {
                write()
                if let now = hours?.now.value { shifts.sync(with: now) }
            }
    }

    private func write() {
        guard let value = home?.home.value else { return }
        GlanceWriter.save(.employee(id: employeeId, home: value, hours: hours?.now.value, now: .now))
    }
}

/// The Owner's snapshot from Today and Requests.
struct OwnerGlanceWriter: ViewModifier {
    let ownerId: String
    let store: OwnerStore?

    func body(content: Content) -> some View {
        content
            .onChange(of: store?.today.value, initial: true) { write() }
            .onChange(of: store?.requests.value) { write() }
    }

    private func write() {
        guard let today = store?.today.value else { return }
        GlanceWriter.save(.owner(id: ownerId, today: today, requests: store?.requests.value, now: .now))
    }
}
