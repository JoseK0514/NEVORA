import AppIntents

/// The phrases Siri and Spotlight offer without setup. Spanish variants live in AppShortcuts.xcstrings. Shortcut tiles
/// need an SF Symbol name: iOS draws them, so this is the one place outside Phosphor.
struct NevoraShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: NextShiftIntent(), phrases: [
            "Next shift in \(.applicationName)",
            "When do I work next in \(.applicationName)",
        ], shortTitle: "Next shift", systemImageName: "calendar")
        AppShortcut(intent: WhoIsOnIntent(), phrases: [
            "Who’s on now in \(.applicationName)",
            "Who is clocked in in \(.applicationName)",
        ], shortTitle: "Who’s on now", systemImageName: "person.2")
        AppShortcut(intent: ApproveRequestIntent(), phrases: [
            "Approve requests in \(.applicationName)",
            "Approve a request in \(.applicationName)",
        ], shortTitle: "Approve request", systemImageName: "checkmark.circle")
        AppShortcut(intent: OpenRequestsIntent(), phrases: [
            "Show requests in \(.applicationName)",
        ], shortTitle: "Show requests", systemImageName: "tray")
        AppShortcut(intent: AskForTimeOffIntent(), phrases: [
            "Ask for time off in \(.applicationName)",
        ], shortTitle: "Ask for time off", systemImageName: "calendar.badge.plus")
    }
}
