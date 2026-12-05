import UIKit
import XCTest

/// Owner Requests against a local fictional stand-in: the list, each swipe, the decision sheet opened by a swipe, the
/// confirmation, and the decline step. Apple's accessibility audit runs on every state (clipped text, hit regions,
/// contrast, Dynamic Type) in English, then again in Puerto Rico Spanish at the largest accessibility text size. Nothing
/// is decided, so the fixture stays as it was.
///
/// Expected fixture: two time-off requests waiting, `to-1` (a full day) and `to-2` (a partial day).
final class OwnerRequestsUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against a fictional backend.")
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func signInAsOwner(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"], home = el(app, "owner.team")
        wait(for: [expectation(for: NSPredicate { _, _ in id.exists || home.exists }, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap(); id.typeText("ANA")
        // Pasted, not typed, so the password never reaches the test log.
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
        defer { UIPasteboard.general.string = "" }
        let field = app.secureTextFields["signIn.password"]
        field.tap(); field.press(forDuration: 1.0)
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        XCTAssertTrue(paste.waitForExistence(timeout: 5), "Paste menu")
        paste.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(home.waitForExistence(timeout: 30), "Owner Home")
    }

    final class Found: @unchecked Sendable { var lines: [String] = [] }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(2) // Let sheets, dialogs and the keyboard finish arriving, so contrast is read from the settled screen.
        try app.performAccessibilityAudit { @Sendable issue in
            let f = issue.element?.frame ?? .zero
            found.lines.append("\(name): \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "") · y \(Int(f.minY))–\(Int(f.maxY))")
            return true
        }
        found.lines.append("\(name): audited")
    }

    private func report(_ found: Found, _ name: String) {
        let attachment = XCTAttachment(string: found.lines.joined(separator: "\n"))
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        print("AUDIT-BEGIN \(name)\n" + found.lines.joined(separator: "\n") + "\nAUDIT-END")
    }

    /// At the largest text a row can start under the tab bar. Scrolls by dragging the header, which isn't a row, so the
    /// scroll itself can't open a request.
    private func bringIntoView(_ app: XCUIApplication, _ row: XCUIElement) {
        let origin = app.coordinate(withNormalizedOffset: .zero), h = app.frame.height
        var tries = 0
        while row.frame.minY + 60 > h - 130 && tries < 4 {
            origin.withOffset(CGVector(dx: app.frame.midX, dy: h * 0.3))
                .press(forDuration: 0.01, thenDragTo: origin.withOffset(CGVector(dx: app.frame.midX, dy: h * 0.12)), withVelocity: .slow, thenHoldForDuration: 0.3)
            sleep(1); tries += 1
        }
    }

    /// Swipes a row near its top edge, where the action's label sits, and returns the point of the revealed action.
    /// The row's own frame moves with the swipe, so everything is measured before it.
    private func swipe(_ app: XCUIApplication, _ row: XCUIElement, left: Bool) -> XCUICoordinate {
        bringIntoView(app, row)
        let f = row.frame, y = f.minY + min(44, f.height / 2), origin = app.coordinate(withNormalizedOffset: .zero)
        let start = origin.withOffset(CGVector(dx: left ? f.maxX - 40 : f.minX + 40, dy: y))
        let end = origin.withOffset(CGVector(dx: left ? f.maxX - 200 : f.minX + 200, dy: y))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.05)
        sleep(1)
        return origin.withOffset(CGVector(dx: left ? f.maxX - 24 : f.minX + 24, dy: y))
    }

    /// Every state, audited and photographed. `tag` names the screenshots.
    private func walk(_ app: XCUIApplication, tag: String, found: Found) throws {
        try signInAsOwner(app)
        app.tabBars.buttons.element(boundBy: 1).tap()
        let partial = el(app, "owner.request.t-to-2"), full = el(app, "owner.request.t-to-1")
        XCTAssertTrue(partial.waitForExistence(timeout: 20), "Requests list")
        sleep(1)
        snapshot("\(tag)-01-list")
        try audit(app, "\(tag) list", into: found)

        // Swipe left on the partial day: Decline is revealed.
        _ = swipe(app, partial, left: true)
        snapshot("\(tag)-02-swiped-decline")
        try audit(app, "\(tag) swiped to decline", into: found)
        // A tap on the row while it's open closes it and opens nothing.
        let f = partial.frame
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.minX + 40, dy: f.minY + min(44, f.height / 2))).tap()
        sleep(1)
        XCTAssertFalse(el(app, "owner.decision.approve").exists, "Tapping an open row only closes it")
        snapshot("\(tag)-03-closed-again")

        // Decline from the swipe: the sheet opens on the note step.
        swipe(app, partial, left: true).tap()
        XCTAssertTrue(el(app, "owner.decision.note").waitForExistence(timeout: 10), "Decline opens the note step")
        sleep(1)
        snapshot("\(tag)-04-decline-note")
        try audit(app, "\(tag) decline note", into: found)
        el(app, "sheet.close").tap()
        sleep(1)

        // Swipe right on the full day: Approve is revealed, then the confirmation.
        let approve = swipe(app, full, left: false)
        snapshot("\(tag)-05-swiped-approve")
        try audit(app, "\(tag) swiped to approve", into: found)
        approve.tap()
        XCTAssertTrue(el(app, "owner.decision.approve").waitForExistence(timeout: 10), "Approve opens the request")
        let question = app.staticTexts.matching(NSPredicate(format: "label IN {'Approve this request?', '¿Aprobar esta solicitud?'}")).firstMatch
        XCTAssertTrue(question.waitForExistence(timeout: 5), "The confirmation asks before approving")
        sleep(1)
        snapshot("\(tag)-06-approve-confirm")
        try audit(app, "\(tag) approve confirmation", into: found)
        // Leave without deciding: Cancel where the dialog shows one, otherwise a tap outside it.
        let cancel = app.buttons.matching(NSPredicate(format: "label IN {'Not now', 'Ahora no'}")).firstMatch
        // At default sizes iOS shows a pop-up whose cancel button is hidden: a tap outside it, inside the sheet, closes it.
        if tag.contains("xxxl") { XCTAssertTrue(cancel.isHittable, "At the largest text the confirmation shows its way out") }
        if cancel.isHittable { cancel.tap() } else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85)).tap() }
        sleep(1)
        snapshot("\(tag)-07-sheet-after-cancel")
        try audit(app, "\(tag) decision sheet", into: found)
        el(app, "sheet.close").tap()
        sleep(1)
        XCTAssertTrue(partial.exists && full.exists, "Nothing was decided")
    }

    func test1English() throws {
        let found = Found()
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        try walk(app, tag: "en", found: found)
        report(found, "owner-requests-audit-en")
    }

    func test2LargestTextSpanish() throws {
        let found = Found()
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                               "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        app.launch()
        try walk(app, tag: "es-xxxl", found: found)
        report(found, "owner-requests-audit-es-xxxl")
    }
}
