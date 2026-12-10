import XCTest

/// Breaks and time off for the Owner (Dec 10, 2026) against `scripts/ui-checks/native-owner-policies-stub.py`:
///   python3 -I scripts/ui-checks/native-owner-policies-stub.py 48733
/// with TEST_RUNNER_NEVORA_ORIGIN=http://127.0.0.1:48733 and TEST_RUNNER_NEVORA_OWNER_PASSWORD_FILE pointing at a
/// fictional password. Adds a break type, edits a policy's full day (earn rate and carryover stay read only), and
/// shows Breaks turned off.
final class OwnerPoliciesUITests: StubbedFeatureUITestCase {
    private func writes() -> [[String: Any]] { get("/__p2/policies")["writes"] as? [[String: Any]] ?? [] }

    func test1AddABreakType() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "ANA")
        openManage(app, "policies")
        XCTAssertTrue(el(app, "policies.break.bt-lunch").waitForExistence(timeout: 15))
        try audit(app, "policies-list", into: found)
        tap(app, "policies.break.add")
        let name = el(app, "policies.breakSheet.name")
        XCTAssertTrue(name.waitForExistence(timeout: 10))
        name.tap(); name.typeText("Coffee")
        tap(app, "policies.breakSheet.hasLength")
        try audit(app, "policies-break-sheet", into: found)
        tap(app, "policies.breakSheet.save")
        XCTAssertTrue(el(app, "policies.break.bt-new").waitForExistence(timeout: 15), "The new type is listed")
        let sent = writes().first
        XCTAssertEqual(sent?["name"] as? String, "Coffee")
        XCTAssertEqual(sent?["expectedVersion"] as? Int, 0)
        XCTAssertEqual(sent?["targetMinutes"] as? Int, 15)
        XCTAssertTrue(sent?["id"] is NSNull)
        report(found, "policies-break-audit")
    }

    func test2DuplicateNameIsRefused() throws {
        let app = launch()
        try signIn(app, as: "ANA")
        openManage(app, "policies")
        tap(app, "policies.break.add")
        let name = el(app, "policies.breakSheet.name")
        XCTAssertTrue(name.waitForExistence(timeout: 10))
        name.tap(); name.typeText("Lunch")
        tap(app, "policies.breakSheet.save")
        XCTAssertTrue(el(app, "policies.breakSheet.problem").waitForExistence(timeout: 15), "Said plainly in the sheet")
    }

    func test3EditAPolicysFullDay() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "ANA")
        openManage(app, "policies")
        tap(app, "policies.policy.VACATION")
        let stepper = el(app, "policies.policySheet.fullDay")
        XCTAssertTrue(stepper.waitForExistence(timeout: 10))
        XCTAssertTrue(el(app, "policies.policySheet.readOnly").exists, "Earn rate and carryover are shown, read only")
        el(app, "policies.policySheet.fullDay.fewer").tap() // 8 h → 7.75 h
        try audit(app, "policies-policy-sheet", into: found)
        tap(app, "policies.policySheet.save")
        XCTAssertTrue(el(app, "policies.outcome").waitForExistence(timeout: 15))
        let sent = writes().first
        XCTAssertEqual(sent?["fullDayMinutes"] as? Int, 465)
        XCTAssertEqual(sent?["expectedRevision"] as? Int, 4)
        XCTAssertNil(sent?["earnedMinutesPer100Hours"], "The phone never sends the earn rate")
        XCTAssertNil(sent?["carryoverCapMinutes"], "or the carryover cap")
        report(found, "policies-policy-audit")
    }

    func test4BreaksOffSpanishLargest() throws {
        let found = Found()
        post("/__p2", ["breaksOff": true])
        let app = launch(Self.spanishLargest)
        try signIn(app, as: "ANA")
        openManage(app, "policies")
        XCTAssertTrue(el(app, "policies.breaks.off").waitForExistence(timeout: 15))
        XCTAssertTrue(el(app, "policies.policy.VACATION").exists, "Time off still shows")
        try audit(app, "policies-breaks-off-es", into: found)
        report(found, "policies-off-audit")
    }
}
