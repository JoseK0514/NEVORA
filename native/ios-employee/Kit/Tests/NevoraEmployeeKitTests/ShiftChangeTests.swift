import Foundation
import Testing
@testable import NevoraEmployeeKit

struct ShiftChangeTests {
    let shift = ReviewedShift(id: "s1", date: "2026-12-08", startTime: "08:00", endTime: "16:00", location: "Main", position: nil, lead: false, person: nil, weekStart: "2026-12-07",
                              terms: ["sourceShiftId": "s1", "sourceEpisodeId": "00000000-0000-4000-8000-000000000001", "sourceTermsFingerprint": "v1:aa"])
    let target = ReviewedShift(id: "t1", date: "2026-12-09", startTime: "09:00", endTime: "17:00", location: "Main", position: nil, lead: false, person: "Sam R.", weekStart: nil,
                               terms: ["targetShiftId": "t1", "targetEpisodeId": "00000000-0000-4000-8000-000000000002", "targetTermsFingerprint": "v1:bb"])

    func json(_ c: ShiftChangeCommand) throws -> [String: Any] { try JSONSerialization.jsonObject(with: JSONEncoder().encode(c)) as! [String: Any] }

    @Test func commandsCarryExactlyTheWebKeys() throws {
        let callout = try json(.callout(shift, reason: .illness, note: "  "))
        #expect(Set(callout.keys) == ["kind", "operationId", "sourceShiftId", "sourceEpisodeId", "sourceTermsFingerprint", "reasonCode"])
        let other = try json(.callout(shift, reason: .other, note: " Flat tire "))
        #expect(other["reasonNote"] as? String == "Flat tire")
        let swap = try json(.swap(shift, with: target))
        #expect(Set(swap.keys) == ["kind", "operationId", "sourceShiftId", "sourceEpisodeId", "sourceTermsFingerprint", "targetShiftId", "targetEpisodeId", "targetTermsFingerprint"])
        let accept = try json(.respond("ACCEPT", requestId: "r1", revision: 3))
        #expect(accept["expectedRevision"] as? Int == 3 && accept["kind"] as? String == "ACCEPT")
    }
}
