import XCTest

/// Breaks and time off for the Owner (Dec 10, 2026) against `scripts/ui-checks/native-owner-policies-stub.py`:
///   python3 -I scripts/ui-checks/native-owner-policies-stub.py 48733
/// with TEST_RUNNER_NEVORA_ORIGIN=http://127.0.0.1:48733 and TEST_RUNNER_NEVORA_OWNER_PASSWORD_FILE pointing at a
/// fictional password. Adds a break type, edits a policy's full day (earn rate and carryover stay read only), and
/// shows Breaks turned off.
final class OwnerPoliciesUITests: StubbedFeatureUITestCase {
    private func writes() -> [[String: Any]] { get("/__p2/policies")["writes"] as? [[String: Any]] ?? [] }

    /// − value + keeps its full width: two 56 pt buttons, the gaps and the value ("15 min", "7.75 h"). Squeezed, the value
    /// ran under + while the audit passed (Jose, Dec 10, 2026: the stepper read 166 pt wide).
    private func fullWidth(_ stepper: XCUIElement, _ name: String) {
        XCTAssertTrue(stepper.waitForExistence(timeout: 5), name)
        XCTAssertGreaterThanOrEqual(stepper.frame.width, 180, "\(name) stepper at full width: \(stepper.frame)")
    }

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
        fullWidth(el(app, "policies.breakSheet.minutes"), "Length")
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
        XCTAssertEqual(stepper.value as? String, "7.75\u{00A0}h", "Exact, not a rounded 7.8 h")
        fullWidth(stepper, "Full day")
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

    /// A turned-off break type in dark mode: the row reads "Off" at full contrast (no dimming), and the editor's note
    /// under "Offer on Clocker" is readable (Codex audit, Dec 10, 2026).
    func test5TurnedOffTypeDark() throws {
        let found = Found()
        XCUIDevice.shared.appearance = .dark
        defer { XCUIDevice.shared.appearance = .light }
        let app = launch()
        try signIn(app, as: "ANA")
        openManage(app, "policies")
        let rest = el(app, "policies.break.bt-rest")
        XCTAssertTrue(rest.waitForExistence(timeout: 15))
        XCTAssertTrue(rest.label.contains("Off"), "VoiceOver hears Off with the row: \(rest.label)")
        try audit(app, "policies-list-dark", into: found)
        rest.tap()
        XCTAssertTrue(el(app, "policies.breakSheet.active").waitForExistence(timeout: 10))
        try audit(app, "policies-break-sheet-dark", into: found)
        report(found, "policies-dark-audit")
    }

    /// The same in Spanish at the largest text, light: "Desactivado" on the row and the note in the editor.
    func test6TurnedOffTypeSpanishLargest() throws {
        let found = Found()
        let app = launch(Self.spanishLargest)
        try signIn(app, as: "ANA")
        openManage(app, "policies")
        let rest = el(app, "policies.break.bt-rest")
        XCTAssertTrue(rest.waitForExistence(timeout: 15))
        for _ in 0..<6 where !rest.isHittable { app.swipeUp() }
        XCTAssertTrue(rest.label.contains("Desactivado"), rest.label)
        snapshot("policies-rest-es-largest")
        try audit(app, "policies-list-es-largest", into: found)
        rest.tap()
        let active = el(app, "policies.breakSheet.active")
        XCTAssertTrue(active.waitForExistence(timeout: 10))
        for _ in 0..<6 where !active.isHittable { app.swipeUp() }
        app.swipeUp() // The note under the switch, clear of the pinned Save.
        try audit(app, "policies-break-sheet-es-largest", into: found)
        report(found, "policies-largest-audit")
    }
}
