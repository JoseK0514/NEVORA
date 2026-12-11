import UIKit
import XCTest

/// Phase 4: invite by QR code from the Owner's Team screen (docs/native/phase-4-plan.md, decision 11), against the local
/// fictional stand-in `phase4_team_stub.py` (Costa Café; point the app at the company port). Rosa Vega (11) can be
/// invited. Hook on the company port: `/__qr` with `{"mode": "off"}` answers as the server will while its flag is off.
///
/// The invitation link is a secret. Nothing is captured while the code can be on screen: no screenshot, no audit, and
/// no assertion that could fail (a failure keeps a screenshot). The test reads what it needs, sends NEVORA to the
/// background (which drops the code), and only then asserts. The stand-in writes each proof it issues to the leak-scan
/// file; the runner counts it in every log and attachment.
final class Phase4InviteCodeUITests: XCTestCase {
    // Plumbing kept per suite, like the other UI suites: sign in as the fictional Owner against a local
    // stand-in, attach screenshots, and run Apple's accessibility audit by the project's rules.
    //
    // Audit rules: a disabled control's contrast is exempt (WCAG 1.4.3 inactive components) and listed apart; a contrast
    // reading on an element counts only if a contrast-only recheck of the same screen confirms it; a screen whose full
    // audit times out twice is audited without text size and reported as NOT AUDITED, never as passed. Elements under the
    // tab bar, past the top scroll edge or off screen are listed apart. The runner passes the stand-in's origin and the
    // Owner's password file through TEST_RUNNER_ variables; the password is pasted, never typed or printed.

    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against the fictional stand-in.")
    }

    private static let english = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    private static let spanish = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR"]
    private static let largest = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    /// POSTs a test hook to the stand-in.
    private func hook(_ path: String, _ body: [String: String] = [:]) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + path)!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume()
        wait(for: [done], timeout: 10)
    }

    private func launch(_ extra: [String] = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + extra
        app.launch()
        return app
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func text(_ app: XCUIApplication, beginningWith prefix: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
    }

    private func until(_ element: XCUIElement, _ format: String, _ timeout: TimeInterval) -> Bool {
        XCTWaiter.wait(for: [expectation(for: NSPredicate(format: format), evaluatedWith: element)], timeout: timeout) == .completed
    }

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func signIn(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"], home = el(app, "owner.today.strip")
        wait(for: [expectation(for: NSPredicate { _, _ in id.exists || home.exists }, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        id.typeText("ANA")
        // Pasted, not typed: XCTest writes typed text into the log.
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
            .trimmingCharacters(in: .whitespacesAndNewlines)
        defer { UIPasteboard.general.string = "" }
        let field = app.secureTextFields["signIn.password"]
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        // The menu can miss a press while the keyboard settles: press again, as the Employee suites do.
        for attempt in 0..<3 {
            if attempt > 0 { app.swipeUp() }
            field.tap(); field.press(forDuration: 1.0)
            if paste.waitForExistence(timeout: 4) { break }
        }
        XCTAssertTrue(paste.exists, "Paste menu")
        paste.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Owner tabs")
    }

    // MARK: Audit

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0; var notAudited = 0 }
    final class Held: @unchecked Sendable { var readings: [(label: String, frame: CGRect, line: String)] = []; var again: [(String, CGRect)] = [] }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        // Let motion settle and read the screen afresh, so the audit doesn't measure text where it was before.
        sleep(2)
        _ = app.debugDescription
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : screen.maxY
        let held = Held()
        let handler: @Sendable (XCUIAccessibilityAuditIssue) -> Bool = { issue in
            if issue.auditType == .contrast, let frame = issue.element?.frame, frame.minX >= screen.minX - 1, frame.maxX <= screen.maxX + 1 /* above or below the screen, never past a side */,
               frame.maxY > bar || frame.minY < 80 || frame.minY < screen.minY || frame.maxY > screen.maxY {
                found.lines.append("\(name) (under the bar, past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if issue.auditType == .contrast, let element = issue.element, !element.isEnabled {
                found.lines.append("\(name) (disabled control, exempt from contrast): \(issue.compactDescription) · \(element.identifier) \(element.label)")
                return true
            }
            if issue.element == nil, issue.auditType == .contrast {
                found.lines.append("\(name) (contrast, no element given; open): \(issue.compactDescription)")
                return true
            }
            // The NEVORA wordmark is an image of letters hidden from VoiceOver on purpose.
            if issue.element == nil, issue.compactDescription.contains("inaccessible text") {
                found.lines.append("\(name) (hero wordmark, hidden on purpose): \(issue.compactDescription)")
                return true
            }
            if issue.auditType == .textClipped, issue.element?.elementType == .textField {
                found.lines.append("\(name) (one-line field scrolls its text): \(issue.compactDescription) · \(issue.element?.identifier ?? "")")
                return true
            }
            let element = issue.element
            if issue.auditType == .contrast, let element {
                held.readings.append((element.label, element.frame, "\(name): \(issue.compactDescription) · \(element.identifier) \(element.label) · at \(NSCoder.string(for: element.frame))"))
                return true
            }
            found.issues += 1
            found.lines.append("COUNTED \(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")")
            return true
        }
        // The audit sometimes runs out of time (code -56). Try once more; then audit every type except text size and
        // say so: that screen is NOT AUDITED for text size and isn't counted as passed.
        do {
            try app.performAccessibilityAudit(handler)
        } catch let error as NSError where error.code == -56 {
            sleep(2)
            do {
                try app.performAccessibilityAudit(handler)
            } catch let again as NSError where again.code == -56 {
                try app.performAccessibilityAudit(for: .all.subtracting(.dynamicType), handler)
                found.lines.append("\(name): NOT AUDITED for text size (full audit timed out twice; open). Other audit types: audited")
                found.notAudited += 1
                try recheck(app, held, name, into: found)
                return
            }
        }
        try recheck(app, held, name, into: found)
        found.lines.append("\(name): audited")
    }

    /// A contrast reading counts only when a contrast-only audit of the same, unchanged screen reports it again (same
    /// text, within 8 pt). One that doesn't come back is listed apart as open, never as passed.
    private func recheck(_ app: XCUIApplication, _ held: Held, _ name: String, into found: Found) throws {
        guard !held.readings.isEmpty else { return }
        sleep(2)
        try app.performAccessibilityAudit(for: .contrast) { issue in
            if let element = issue.element { held.again.append((element.label, element.frame)) }
            return true
        }
        for reading in held.readings {
            if held.again.contains(where: { $0.0 == reading.label && abs($0.1.minY - reading.frame.minY) <= 8 }) {
                found.issues += 1
                found.lines.append("COUNTED \(reading.line) (also on the contrast-only recheck)")
            } else {
                found.lines.append("\(name) (contrast from the full audit only, not on the recheck; open): \(reading.line)")
            }
        }
    }

    private func report(_ found: Found, _ name: String) {
        let attachment = XCTAttachment(string: found.lines.joined(separator: "\n"))
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        print("AUDIT-BEGIN \(name)\n" + found.lines.joined(separator: "\n") + "\nAUDIT-END")
        if found.notAudited > 0 { print("NOT AUDITED for text size: \(found.notAudited) screen(s) in \(name)") }
        XCTAssertEqual(found.issues, 0, "Accessibility audit issues; see the \(name) attachment")
    }

    private func openRosa(_ app: XCUIApplication) {
        app.tabBars.firstMatch.buttons.element(boundBy: 3).tap()
        let rosa = el(app, "team.person.11")
        XCTAssertTrue(rosa.waitForExistence(timeout: 20), "Rosa in the roster")
        for _ in 0..<4 where !rosa.isHittable { app.swipeUp() }
        rosa.tap()
        XCTAssertTrue(el(app, "person.details").waitForExistence(timeout: 20), "Rosa's page")
        sleep(1)
    }

    private func openSheet(_ app: XCUIApplication) {
        let button = el(app, "person.inviteCode")
        for _ in 0..<4 where !button.isHittable { app.swipeUp() }
        XCTAssertTrue(button.isHittable, "Show a QR code is offered")
        XCTAssertGreaterThanOrEqual(button.frame.height, 44, "Show a QR code is at least 44 pt tall: \(button.frame)")
        button.tap()
        XCTAssertTrue(el(app, "invite.code.show").waitForExistence(timeout: 10), "The QR sheet")
        sleep(1)
    }

    /// The intro, then the code with its expiry and no way to share or copy it (Jose's limits); leaving NEVORA drops it.
    func test1ShowAndLeave() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openRosa(app)
        openSheet(app)
        snapshot("p4-qr-01-intro")
        try audit(app, "QR intro", into: found)

        el(app, "invite.code.show").tap()
        // From here the code can be on screen: read, leave, then assert.
        let image = el(app, "invite.code.image")
        let shown = image.waitForExistence(timeout: 20)
        let imageLabel = shown ? image.label : ""
        let expiry = el(app, "invite.code.expiry")
        let expiryLabel = expiry.exists ? expiry.label : ""
        let noShare = !el(app, "invite.code.share").exists && !app.buttons["Share link"].exists && !app.buttons["Share"].exists
        let noCopy = !el(app, "invite.code.copy").exists && !app.buttons["Copy link"].exists && !app.buttons["Copy"].exists
        let done = el(app, "invite.code.done")
        let doneTall = done.exists && done.frame.height >= 44
        XCUIDevice.shared.press(.home)
        sleep(2)
        app.activate()
        let back = el(app, "invite.code.show").waitForExistence(timeout: 10)
        let gone = !el(app, "invite.code.image").exists && !el(app, "invite.code").exists
        if !gone { XCUIDevice.shared.press(.home) }
        XCTAssertTrue(gone, "The code is gone after NEVORA was in the background")
        XCTAssertTrue(shown, "The code shows")
        XCTAssertEqual(imageLabel, "QR code to set up Rosa’s account", "The code is described, never read out")
        XCTAssertTrue(expiryLabel.hasPrefix("Works once, until"), "The expiry shows: \(expiryLabel)")
        XCTAssertTrue(noShare && noCopy, "No Share and no Copy: the code stays on the Owner's screen")
        XCTAssertTrue(doneTall, "Done is at least 44 pt tall")
        XCTAssertTrue(back, "The sheet is back at its start, ready to show a new code")

        // The code is gone: the sheet can be captured and audited again.
        snapshot("p4-qr-02-after-leaving")
        try audit(app, "QR sheet after leaving", into: found)
        app.closeSheet()
        XCTAssertTrue(el(app, "person.details").waitForExistence(timeout: 10), "Back on Rosa's page")
        report(found, "p4-qr-audit")
    }

    /// When the company can't send account email (so no activation notice), the sheet says so and points to email.
    func test2NotAvailable() throws {
        hook("/__qr", ["mode": "off"])
        let found = Found()
        let app = launch()
        try signIn(app)
        openRosa(app)
        openSheet(app)
        el(app, "invite.code.show").tap()
        let problem = el(app, "invite.code.problem")
        XCTAssertTrue(problem.waitForExistence(timeout: 20), "The sheet explains")
        XCTAssertTrue(app.staticTexts["Invite by QR code isn’t available right now. Send the invitation by email."].exists)
        XCTAssertFalse(el(app, "invite.code.image").exists, "No code")
        snapshot("p4-qr-03-not-available")
        try audit(app, "QR not available", into: found)
        report(found, "p4-qr-off-audit")
    }

    /// Puerto Rico Spanish at the largest text size: the intro, then the code (read, never captured).
    func test3SpanishLargestText() throws {
        let found = Found()
        let app = launch(Self.spanish + Self.largest)
        try signIn(app)
        openRosa(app)
        let button = el(app, "person.inviteCode")
        for _ in 0..<6 where !button.isHittable { app.swipeUp() }
        let label = button.label
        snapshot("p4-qr-xxxl-es-01-person")
        try audit(app, "ES XXXL person", into: found)
        XCTAssertTrue(["Mostrar código QR en su lugar", "Mostrar código QR"].contains(label), "Spanish label: \(label)")
        openSheet(app)
        snapshot("p4-qr-xxxl-es-02-intro")
        try audit(app, "ES XXXL QR intro", into: found)
        app.swipeUp(); sleep(1)
        snapshot("p4-qr-xxxl-es-03-intro-scrolled")
        let show = el(app, "invite.code.show")
        for _ in 0..<4 where !show.isHittable { app.swipeUp() }
        show.tap()
        // From here the code can be on screen: read, leave, then assert.
        let image = el(app, "invite.code.image")
        let shown = image.waitForExistence(timeout: 20)
        let imageLabel = shown ? image.label : ""
        let expiry = el(app, "invite.code.expiry")
        let expiryLabel = expiry.exists ? expiry.label : ""
        XCUIDevice.shared.press(.home)
        sleep(2)
        app.activate()
        let gone = el(app, "invite.code.show").waitForExistence(timeout: 10) && !el(app, "invite.code.image").exists
        if !gone { XCUIDevice.shared.press(.home) }
        XCTAssertTrue(gone, "The code is gone after NEVORA was in the background")
        XCTAssertTrue(shown, "The code shows")
        XCTAssertEqual(imageLabel, "Código QR para crear la cuenta de Rosa")
        XCTAssertTrue(expiryLabel.hasPrefix("Funciona una vez (hasta la"), "The expiry in Spanish: \(expiryLabel)")
        report(found, "p4-qr-xxxl-es-audit")
    }
}
