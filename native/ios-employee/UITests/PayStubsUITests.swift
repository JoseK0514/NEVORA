import XCTest

/// My pay (Dec 10, 2026) against `scripts/ui-checks/native-pay-stubs-stub.py` (fictional stubs and a generated PDF):
///   python3 -I scripts/ui-checks/native-pay-stubs-stub.py 48732
/// with TEST_RUNNER_NEVORA_ORIGIN=http://127.0.0.1:48732 and TEST_RUNNER_NEVORA_OWNER_PASSWORD_FILE pointing at a
/// fictional password. Time switches to Pay, a stub opens in the viewer and closes; empty and turned off say so.
final class PayStubsUITests: StubbedFeatureUITestCase {
    static let first = "11111111-1111-4111-8111-111111111111"

    private func openPay(_ app: XCUIApplication) {
        tab(app, 2)
        tap(app, "time.section.pay", "Time → Pay")
    }

    func test1OpenAndCloseAStub() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "LUIS")
        openPay(app)
        let row = el(app, "pay.stub.\(Self.first)")
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        XCTAssertTrue(row.label.contains("Payday"), row.label)
        try audit(app, "pay-list", into: found)
        row.tap()
        XCTAssertTrue(el(app, "pay.viewer.pdf").waitForExistence(timeout: 15), "The PDF opens in the app")
        XCTAssertEqual(get("/__p2/pay")["fetched"] as? [String], [Self.first])
        XCTAssertFalse(app.buttons["Share"].exists, "No share button by default")
        try audit(app, "pay-viewer", into: found)
        tap(app, "pay.viewer.close")
        XCTAssertTrue(row.waitForExistence(timeout: 10), "Back on the list")
        tap(app, "time.section.hours")
        XCTAssertFalse(el(app, "pay.list").exists)
        report(found, "pay-audit")
    }

    func test2EmptySpanishLargest() throws {
        let found = Found()
        post("/__p2", ["empty": true])
        let app = launch(Self.spanishLargest)
        try signIn(app, as: "LUIS")
        openPay(app)
        XCTAssertTrue(el(app, "pay.empty").waitForExistence(timeout: 15))
        try audit(app, "pay-empty-es", into: found)
        report(found, "pay-empty-audit")
    }

    func test3NoSwitchWhileOff() throws {
        post("/__p2", ["off": true])
        let app = launch()
        try signIn(app, as: "LUIS")
        tab(app, 2)
        sleep(3)
        XCTAssertFalse(el(app, "time.section.pay").exists, "Time looks as before while pay stubs are off")
    }
}
