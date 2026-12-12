import XCTest

/// Team updates (Dec 10, 2026) against `scripts/ui-checks/native-team-updates-stub.py`:
///   python3 -I scripts/ui-checks/native-team-updates-stub.py 48731
/// with TEST_RUNNER_NEVORA_ORIGIN=http://127.0.0.1:48731 and TEST_RUNNER_NEVORA_OWNER_PASSWORD_FILE pointing at a
/// fictional password. The Employee taps Got it; the Owner sees who confirmed, then writes and sends one to everyone;
/// with updates turned off both say so. Apple's accessibility audit runs on each state.
final class TeamUpdatesUITests: StubbedFeatureUITestCase {
    private func commands() -> [[String: Any]] { get("/__p2/updates")["commands"] as? [[String: Any]] ?? [] }

    func test1EmployeeGotIt() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "LUIS")
        tab(app, 4)
        tap(app, "more.updates", "More → Team updates")
        let asking = el(app, "updates.item.u-ask")
        XCTAssertTrue(asking.waitForExistence(timeout: 15), "The update that asks comes first")
        XCTAssertTrue(el(app, "updates.item.u-old").exists)
        XCTAssertFalse(el(app, "updates.gotIt.u-old").exists, "An update that asks nothing has no Got it")
        try audit(app, "updates-employee-waiting", into: found)
        // Seeing the update that asks nothing reads it, as Mark as read does on the web (Jose, Dec 10, 2026: opened
        // updates stayed unread). The one that asks for Got it stays waiting.
        let reads = { self.commands().filter { $0["kind"] as? String == "MARK_READ" } }
        for _ in 0..<20 where reads().isEmpty { usleep(250_000) }
        XCTAssertEqual(reads().count, 1, "One read receipt, for the update that asks nothing")
        let ref = reads().first?["ref"] as? [String: Any]
        XCTAssertEqual(ref?["kind"] as? String, "COMMUNICATION")
        XCTAssertEqual(ref?["id"] as? String, "u-old")
        XCTAssertEqual(ref?["version"] as? String, "rev-u-old")
        tap(app, "updates.gotIt.u-ask")
        XCTAssertTrue(el(app, "updates.confirmed.u-ask").waitForExistence(timeout: 15), "Confirmed after Got it")
        let sent = commands().filter { $0["kind"] as? String != "MARK_READ" }
        XCTAssertEqual(sent.count, 1, "One Got it, sent once")
        XCTAssertEqual(sent.first?["kind"] as? String, "ACKNOWLEDGE")
        XCTAssertEqual(sent.first?["communicationId"] as? String, "u-ask")
        XCTAssertEqual(sent.first?["expectedRevisionId"] as? String, "rev-u-ask")
        try audit(app, "updates-employee-confirmed", into: found)
        // Opened again, nothing is sent twice: the server now says it was read.
        app.buttons["sheet.close"].firstMatch.tap()
        sleep(2)
        tap(app, "more.updates", "More → Team updates again")
        XCTAssertTrue(el(app, "updates.item.u-old").waitForExistence(timeout: 15))
        sleep(2)
        XCTAssertEqual(reads().count, 1, "Read once, not again")
        report(found, "updates-employee-audit")
    }

    func test2OwnerSeesWhoConfirmedAndSendsOne() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "ANA")
        openManage(app, "updates")
        tap(app, "updates.sent.u-sent")
        XCTAssertTrue(el(app, "updates.detail.people").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, containing: "1 of 2 confirmed").exists)
        XCTAssertTrue(el(app, "updates.detail.waiting.7").exists, "Sofía hasn't confirmed")
        XCTAssertTrue(el(app, "updates.detail.confirmed.6").exists, "Luis confirmed")
        try audit(app, "updates-owner-detail", into: found)
        app.navigationBars.buttons.element(boundBy: 0).tap()

        tap(app, "updates.write")
        let title = el(app, "updates.sheet.title")
        XCTAssertTrue(title.waitForExistence(timeout: 15))
        title.tap(); title.typeText("Inventory on Sunday")
        let body = el(app, "updates.sheet.body")
        // While the title is typed, the Message field's first line sits above Send and its fade, ready to tap
        // (iPhone SE, release audit, Dec 12, 2026).
        if let top = pinnedTop(app) {
            XCTAssertLessThanOrEqual(body.frame.minY + 44, top - 28 + 0.5, "Message clear of Send: \(body.frame) bar \(top)")
        }
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "updates-compose-keyboard"; shot.lifetime = .keepAlways; add(shot)
        body.tap(); body.typeText("Please come in at 7 AM to count stock.")
        usleep(700_000) // The form's 0.25 s scroll to the Message field settles before the audit reads contrast.
        try audit(app, "updates-owner-compose", into: found)
        tap(app, "updates.sheet.send")
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10))
        XCTAssertTrue(alert.staticTexts["It goes to 12 people."].exists, "The preview's count, before anything is sent")
        XCTAssertTrue(commands().isEmpty, "Nothing is sent before the Owner confirms")
        alert.buttons["Send update"].tap()
        let outcome = el(app, "updates.outcome")
        XCTAssertTrue(outcome.waitForExistence(timeout: 15))
        XCTAssertTrue(outcome.label.contains("Update sent to 12 people."), outcome.label)
        let sent = commands()
        XCTAssertEqual(sent.count, 1)
        XCTAssertEqual(sent.first?["kind"] as? String, "PUBLISH")
        XCTAssertEqual(sent.first?["audienceFingerprint"] as? String, String(repeating: "c", count: 64))
        let draft = sent.first?["draft"] as? [String: Any]
        XCTAssertEqual((draft?["scope"] as? [String: Any])?["kind"] as? String, "COMPANY")
        XCTAssertEqual(draft?["acknowledgement"] as? String, "REQUIRED")
        try audit(app, "updates-owner-sent", into: found)
        report(found, "updates-owner-audit")
    }

    func test3TurnedOffSpanishLargest() throws {
        let found = Found()
        post("/__p2", ["off": true])
        let app = launch(Self.spanishLargest)
        try signIn(app, as: "ANA")
        openManage(app, "updates")
        XCTAssertTrue(el(app, "updates.off").waitForExistence(timeout: 15), "Turned off, said plainly")
        XCTAssertFalse(el(app, "updates.write").exists, "No way to write while off")
        try audit(app, "updates-owner-off-es", into: found)
        report(found, "updates-off-audit")
    }

    /// Who confirmed, at the largest text in Spanish: both groups' names readable (Codex audit, Dec 10, 2026).
    func test5OwnerDetailSpanishLargest() throws {
        let found = Found()
        let app = launch(Self.spanishLargest)
        try signIn(app, as: "ANA")
        openManage(app, "updates")
        tap(app, "updates.sent.u-sent")
        XCTAssertTrue(el(app, "updates.detail.people").waitForExistence(timeout: 15))
        let waiting = el(app, "updates.detail.waiting.7"), confirmed = el(app, "updates.detail.confirmed.6")
        for _ in 0..<6 where !waiting.isHittable { app.swipeUp() }
        XCTAssertTrue(waiting.isHittable, "Sofía, not yet")
        try audit(app, "updates-owner-detail-es-waiting", into: found)
        for _ in 0..<6 where !confirmed.isHittable { app.swipeUp() }
        XCTAssertTrue(confirmed.isHittable, "Luis, confirmed")
        try audit(app, "updates-owner-detail-es-confirmed", into: found)
        report(found, "updates-owner-largest-audit")
    }

    /// Who confirmed, in dark mode (Codex audit, Dec 10, 2026).
    func test6OwnerDetailDark() throws {
        let found = Found()
        XCUIDevice.shared.appearance = .dark
        defer { XCUIDevice.shared.appearance = .light }
        let app = launch()
        try signIn(app, as: "ANA")
        openManage(app, "updates")
        tap(app, "updates.sent.u-sent")
        XCTAssertTrue(el(app, "updates.detail.people").waitForExistence(timeout: 15))
        XCTAssertTrue(el(app, "updates.detail.waiting.7").exists)
        try audit(app, "updates-owner-detail-dark", into: found)
        report(found, "updates-dark-audit")
    }

    func test4EmployeeRowHiddenWhileOff() throws {
        post("/__p2", ["off": true])
        let app = launch()
        try signIn(app, as: "LUIS")
        tab(app, 4)
        XCTAssertTrue(el(app, "more.availability").waitForExistence(timeout: 15))
        sleep(2)
        XCTAssertFalse(el(app, "more.updates").exists, "More has no Team updates row while they are off")
    }
}
