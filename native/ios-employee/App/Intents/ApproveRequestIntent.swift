import AppIntents
import Foundation
import NevoraEmployeeKit

/// A request waiting on the Owner, for Siri, Shortcuts and Spotlight: kind, short name and dates. No reason or note.
struct OwnerRequestEntity: AppEntity, Identifiable {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Request"
    static let defaultQuery = OwnerRequestQuery()

    let id: String
    let kind: WaitingRequest.Kind
    let name: String
    let dates: String
    let revision: Int?

    init(_ request: WaitingRequest, timeZone: String) {
        id = request.id; kind = request.kind; name = request.name; revision = request.revision
        if let start = request.startDate {
            let end = request.endDate ?? start
            dates = start == end ? Self.day(start) : "\(Self.day(start)) – \(Self.day(end))"
        } else if let at = request.startAt {
            dates = at.formatted(Date.FormatStyle(timeZone: TimeZone(identifier: timeZone) ?? .current).weekday(.abbreviated).month(.abbreviated).day())
        } else {
            dates = ""
        }
    }

    var kindName: String {
        switch kind {
        case .timeOff: String(localized: "Time off")
        case .shiftChange: String(localized: "Shift change")
        case .timeFix: String(localized: "Time fix")
        }
    }

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(kindName) · \(name)", subtitle: "\(dates)")
    }

    /// A calendar day (yyyy-MM-dd) as "Sun, Dec 20" in the person's language, never moved by a time zone.
    static func day(_ text: String) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let parts = text.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, let date = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) else { return text }
        return date.formatted(Date.FormatStyle(timeZone: calendar.timeZone).weekday(.abbreviated).month(.abbreviated).day())
    }
}

struct OwnerRequestQuery: EntityQuery {
    func entities(for identifiers: [OwnerRequestEntity.ID]) async throws -> [OwnerRequestEntity] {
        try await suggestedEntities().filter { identifiers.contains($0.id) }
    }

    func suggestedEntities() async throws -> [OwnerRequestEntity] {
        guard let client = await IntentServices.client(), await client.savedRole == .owner,
              let requests = await IntentServices.quickly({ try await client.ownerRequests() }) else { return [] }
        return WaitingRequest.all(from: requests).map { OwnerRequestEntity($0, timeZone: requests.timeZone) }
    }
}

/// Approve one request after the Owner confirms it, on an unlocked iPhone. Sends the same decision as Requests, with one
/// operation ID for every retry. Anything with a warning, a conflict or a newer revision goes to the app instead.
struct ApproveRequestIntent: AppIntent {
    static let title: LocalizedStringResource = "Approve request"
    static let description = IntentDescription("Approves a request after you confirm it. Requests with a warning open in NEVORA.")
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Request") var request: OwnerRequestEntity

    static var parameterSummary: some ParameterSummary { Summary("Approve \(\.$request)") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let client = await IntentServices.client(), await client.savedRole == .owner else {
            return .result(dialog: IntentDialog(stringLiteral: String(localized: "Sign in to NEVORA as the Owner first.")))
        }
        let question = IntentDialog(stringLiteral: String(localized: "Approve \(request.kindName.lowercased()) for \(request.name), \(request.dates)?"))
        if #available(iOS 18, *) {
            try await requestConfirmation(actionName: .custom(acceptLabel: "Approve", acceptAlternatives: [], denyLabel: "Cancel", denyAlternatives: []),
                                          dialog: question)
        } else {
            try await requestConfirmation() // iOS 17 asks without the summary; the parameter summary names the request.
        }

        guard let fresh = await IntentServices.quickly({ try await client.ownerRequests() }) else {
            return .result(dialog: IntentDialog(stringLiteral: String(localized: "Requests didn’t load. Nothing was approved. Try again.")))
        }
        let operation = UUID()
        var check = OutsideApproval.check(request.id, seenRevision: request.revision, in: fresh, operationId: operation)
        if case .ready(.timeOff(let id, _, _)) = check, let item = fresh.timeOff.items.first(where: { $0.id == id }) {
            check = await Self.timeOffCheck(item, client: client) ? check : .needsReview
        }
        switch check {
        case .gone: return .result(dialog: IntentDialog(stringLiteral: String(localized: "This request was already decided or withdrawn.")))
        case .changed: return .result(dialog: IntentDialog(stringLiteral: String(localized: "This request changed. Open NEVORA to review it.")))
        case .needsReview: return .result(dialog: IntentDialog(stringLiteral: String(localized: "This request needs a look in NEVORA before you approve it.")))
        case .ready(let decision):
            return .result(dialog: IntentDialog(stringLiteral: await Self.send(decision, client: client, request: request)))
        }
    }

    /// Time off goes ahead only when the Owner's schedule shows it lands on no shift.
    static func timeOffCheck(_ item: OwnerTimeOff, client: APIClient) async -> Bool {
        let mondays = TimeOffConflicts.weeks(for: item)
        var weeks: [OwnerWeek] = []
        for monday in mondays {
            guard let week = await IntentServices.quickly({ try await client.ownerWeek(monday) }) else { return false }
            weeks.append(week)
        }
        return weeks.count == mondays.count && OutsideApproval.timeOffClear(item, weeks: weeks)
    }

    /// Sends once, and once more with the same operation ID when the first answer is lost.
    static func send(_ decision: OwnerDecision, client: APIClient, request: OwnerRequestEntity) async -> String {
        for _ in 0..<2 {
            switch await IntentServices.quickly(seconds: 8, { try await client.decide(decision) }) {
            case .done?:
                switch request.kind {
                case .timeOff: return String(localized: "Time off approved for \(request.name).")
                case .shiftChange: return String(localized: "Shift change approved for \(request.name).")
                case .timeFix: return String(localized: "Time fix approved for \(request.name).")
                }
            case .changed?: return String(localized: "This request changed. Open NEVORA to review it.")
            case .refused?: return String(localized: "NEVORA couldn’t approve this request. Open NEVORA to see why.")
            case .unknown?, nil: continue
            }
        }
        return String(localized: "We couldn’t confirm the approval. Try again: it won’t be sent twice.")
    }
}
