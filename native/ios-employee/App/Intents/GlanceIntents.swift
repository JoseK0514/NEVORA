import AppIntents
import SwiftUI
import NevoraEmployeeKit

// Siri, Shortcuts and Spotlight answers (docs/native/phase-3-plan.md, feature 1). Each answer comes from the server when
// it replies within a few seconds, otherwise from the snapshot with the time it was read. Nothing here sends a request
// on the person's behalf except ApproveRequestIntent, which asks first and needs an unlocked iPhone.

struct NextShiftIntent: AppIntent {
    static let title: LocalizedStringResource = "Next shift"
    static let description = IntentDescription("Says when and where you work next.")

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let client = await IntentServices.client() else { return .result(dialog: IntentDialog(stringLiteral: String(localized: "Sign in to NEVORA first."))) }
        guard await client.savedRole != .owner else {
            return .result(dialog: IntentDialog(stringLiteral: String(localized: "Next shift is for employees. Ask who’s on now instead.")))
        }
        let fresh = await IntentServices.refreshEmployee(client)
        let id = await client.savedEmployeeId
        guard let snapshot = fresh ?? id.flatMap({ IntentServices.glance?.read(for: $0) }) else {
            return .result(dialog: IntentDialog(stringLiteral: String(localized: "Your next shift didn’t load. Try again.")))
        }
        return .result(dialog: IntentDialog(stringLiteral: Self.answer(snapshot, now: .now, fresh: fresh != nil)))
    }

    static func answer(_ snapshot: GlanceSnapshot, now: Date, fresh: Bool) -> String {
        let format = SpokenFormat(timeZone: snapshot.timeZone)
        let moment = GlanceTimeline.moments(from: snapshot, now: now).first
        var text: String
        if let shift = moment?.current {
            text = String(localized: "You’re on shift until \(format.time(shift.end)) at \(shift.locationName).")
        } else if let shift = moment?.next {
            text = String(localized: "Your next shift is \(format.day(shift.start)), \(format.time(shift.start)) to \(format.time(shift.end)) at \(shift.locationName).")
        } else {
            text = String(localized: "You have no shifts scheduled.")
        }
        if !fresh { text += " " + String(localized: "As of \(format.time(snapshot.observedAt)).") }
        return text
    }
}

struct WhoIsOnIntent: AppIntent {
    static let title: LocalizedStringResource = "Who’s on now"
    static let description = IntentDescription("Says who is clocked in at your company.")

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let client = await IntentServices.client() else { return .result(dialog: IntentDialog(stringLiteral: String(localized: "Sign in to NEVORA first."))) }
        guard await client.savedRole == .owner else {
            return .result(dialog: IntentDialog(stringLiteral: String(localized: "Who’s on now is for Owners.")))
        }
        let fresh = await IntentServices.refreshOwner(client)
        let id = await client.savedEmployeeId
        guard let snapshot = fresh ?? id.flatMap({ IntentServices.glance?.read(for: $0) }), let owner = snapshot.owner,
              fresh != nil || snapshot.freshness(now: .now) != .stale else {
            return .result(dialog: IntentDialog(stringLiteral: String(localized: "Today didn’t load. Try again.")))
        }
        var text = Self.answer(owner)
        if fresh == nil { text += " " + String(localized: "As of \(SpokenFormat(timeZone: snapshot.timeZone).time(snapshot.observedAt)).") }
        return .result(dialog: IntentDialog(stringLiteral: text))
    }

    static func answer(_ owner: OwnerGlance) -> String {
        let names = owner.onNow.prefix(3).map(\.name).formatted(.list(type: .and))
        switch owner.onNowCount {
        case 0: return String(localized: "No one is clocked in right now.")
        case 1: return String(localized: "\(names) is clocked in.")
        case 2...3: return String(localized: "\(owner.onNowCount) people are clocked in: \(names).")
        default: return String(localized: "\(owner.onNowCount) people are clocked in, including \(names).")
        }
    }
}

struct OpenRequestsIntent: AppIntent {
    static let title: LocalizedStringResource = "Show requests"
    static let description = IntentDescription("Opens the requests waiting for you.")
    static let openAppWhenRun = true

    @MainActor func perform() async throws -> some IntentResult {
        IntentServices.links.set(.requests)
        return .result()
    }
}

struct AskForTimeOffIntent: AppIntent {
    static let title: LocalizedStringResource = "Ask for time off"
    static let description = IntentDescription("Opens a time-off request in NEVORA. You check it and send it there.")
    static let openAppWhenRun = true

    @Parameter(title: "First day") var start: Date?
    @Parameter(title: "Last day") var end: Date?

    @MainActor func perform() async throws -> some IntentResult {
        let day = { (date: Date?) in date.map { Self.isoDay($0) } }
        IntentServices.links.set(.timeOff(start: day(start), end: day(end ?? start)))
        return .result()
    }

    static func isoDay(_ date: Date) -> String {
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}

/// Days and times for spoken answers, in the company's time zone: "Tue, Dec 8", "8:00 AM".
struct SpokenFormat {
    let zone: TimeZone
    init(timeZone: String) { zone = TimeZone(identifier: timeZone) ?? .current }
    func day(_ date: Date) -> String { date.formatted(Date.FormatStyle(timeZone: zone).weekday(.wide).month(.abbreviated).day()) }
    func time(_ date: Date) -> String { date.formatted(Date.FormatStyle(timeZone: zone).hour().minute()) }
}
