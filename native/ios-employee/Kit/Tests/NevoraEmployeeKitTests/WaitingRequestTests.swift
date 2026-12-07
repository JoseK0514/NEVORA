import Foundation
import Testing
@testable import NevoraEmployeeKit

@MainActor
struct WaitingRequestTests {
    static func requests(_ json: String = OwnerTests.requests) throws -> OwnerRequests {
        try JSONDecoder.nevora.decode(OwnerRequests.self, from: Data(json.utf8))
    }

    @Test func listsWhatTheServerReadWithShortNamesAndNoReasons() throws {
        let list = WaitingRequest.all(from: try Self.requests())
        #expect(list.map(\.id) == ["timeOff:TO-1", "shiftChange:c1"])
        #expect(list.map(\.name) == ["Ana R.", "Rosa D."])
        #expect(list[0].startDate == "2026-12-20" && list[0].endDate == "2026-12-22" && list[0].revision == nil)
        #expect(list[1].revision == 2 && list[1].approvable)
        #expect(!String(describing: list).contains("Family visit") && !String(describing: list).contains("Fever"))
    }

    @Test func approvalUsesTheFreshRevisionAndOneOperationId() throws {
        let fresh = try Self.requests(), operation = UUID()
        guard case .ready(let decision) = OutsideApproval.check("shiftChange:c1", seenRevision: 2, in: fresh, operationId: operation) else {
            Issue.record("expected ready"); return
        }
        #expect(decision == .shiftChange(fresh.shiftChanges.items[0], approve: true, operationId: operation))
        #expect(OutsideApproval.check("shiftChange:c1", seenRevision: 1, in: fresh, operationId: operation) == .changed)
        #expect(OutsideApproval.check("timeOff:TO-1", seenRevision: nil, in: fresh, operationId: operation) == .ready(.timeOff(requestId: "TO-1", approve: true, note: nil)))
    }

    @Test func goneOnlyWhenTheKindWasReadAndUnknownKindsNeedTheApp() throws {
        let fresh = try Self.requests()
        #expect(OutsideApproval.check("timeOff:TO-9", seenRevision: nil, in: fresh, operationId: UUID()) == .gone)
        // Time fixes were unavailable in this read, so a missing fix isn't proof it was decided.
        #expect(OutsideApproval.check("timeFix:f1", seenRevision: 1, in: fresh, operationId: UUID()) == .needsReview)
        #expect(OutsideApproval.check("payroll:x", seenRevision: nil, in: fresh, operationId: UUID()) == .needsReview)
    }

    @Test func aWarningOrABlockedFixNeedsTheApp() throws {
        let warned = try Self.requests(OwnerTests.requests.replacingOccurrences(of: #""canApprove":true,"notice":null"#, with: #""canApprove":true,"notice":"Rosa would pass 40 hours""#))
        #expect(OutsideApproval.check("shiftChange:c1", seenRevision: 2, in: warned, operationId: UUID()) == .needsReview)
        #expect(!WaitingRequest.all(from: warned)[1].approvable)
        let fix = #"{"state":"ready","items":[{"id":"f1","revision":3,"kind":"ENTRY_BOUNDARY","employeeName":"Luis Ortiz","locationName":"Main","originalStartAt":"2026-12-05T12:00:00Z","originalEndAt":"2026-12-05T20:00:00Z","proposedStartAt":"2026-12-05T11:30:00Z","proposedEndAt":"2026-12-05T20:00:00Z","breakName":null,"reason":"Forgot","createdAt":"t","canDecide":true,"canDecline":true,"baseChanged":true}]}"#
        let fixes = try Self.requests(OwnerTests.requests.replacingOccurrences(of: #""timeFixes":{"state":"unavailable"}"#, with: #""timeFixes":\#(fix)"#))
        #expect(OutsideApproval.check("timeFix:f1", seenRevision: 3, in: fixes, operationId: UUID()) == .needsReview)
        #expect(WaitingRequest.all(from: fixes).last?.startAt != nil)
    }
}
