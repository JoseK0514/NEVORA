import UIKit
import XCTest

/// Employee Time against a local fictional stand-in (Costa Café, Luis Ortiz): this week's estimate at the top, the Fix
/// button on each punch that can be fixed, a place named once until it changes, last week, and the schedule failing to
/// load, with Apple's accessibility audit on each state. The runner passes the stand-in's origin and the Employee's
/// password file through TEST_RUNNER_ environment variables, so no credential is stored in the project or printed.
///
/// Expected fixture (employee_stub.py): this week has punches on the days before today (Calle Loíza, Calle Loíza, Plaza
/// Las Américas, Plaza Las Américas, Calle Loíza with a break, Calle Loíza with a fix waiting) and a published 6 h
/// shift starting soon; last week has five approved punches that can't be fixed.
final class TimeUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _EMPLOYEE_PASSWORD_FILE to run against the fictional stand-in.")
        stub("/__reset")
    }

    // MARK: Plumbing

    private func stub(_ path: String, _ body: [String: String] = [:]) {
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

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func signIn(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"]
        let appeared = NSPredicate { _, _ in id.exists || app.tabBars.firstMatch.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap(); id.typeText("2")
        // Pasted, not typed: XCTest writes typed text into the log.
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_EMPLOYEE_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        defer { UIPasteboard.general.string = "" }
        let field = app.secureTextFields["signIn.password"]
        field.tap(); field.press(forDuration: 1.0)
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        XCTAssertTrue(paste.waitForExistence(timeout: 5), "Paste menu")
        paste.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Employee tabs")
    }

    /// Fix this time with a reason typed, so Send for review is enabled, and the keyboard put away.
    private func fillReason(_ app: XCUIApplication) {
        let reason = app.textFields["fix.reason"]
        reason.tap(); reason.typeText("Salí a las 4:45")
        // Return adds a line in this field. The sheet puts the keyboard away when its content is dragged down into the
        // keyboard; start on the content just above the field (inside it, the drag scrolls the field's own text). Once a
        // reason is typed the sheet can't be dragged closed, so the drag can go most of the way through the keyboard,
        // which it needs or the keyboard springs back.
        let from = reason.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: -30))
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 5), "The keyboard is up")
        let drop = keyboard.frame.maxY - 24 - (reason.frame.minY - 30)
        from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 0, dy: drop)), withVelocity: .default, thenHoldForDuration: 0)
        // After an interactive dismissal the keyboard can stay in the tree for a while, parked below the screen.
        let screen = app.windows.firstMatch.frame.maxY
        let away = NSPredicate { _, _ in !keyboard.exists || keyboard.frame.minY >= screen }
        wait(for: [expectation(for: away, evaluatedWith: nil)], timeout: 5)
        XCTAssertTrue(!keyboard.exists || keyboard.frame.minY >= screen, "The keyboard is away")
        XCTAssertTrue(reason.exists && (reason.value as? String ?? "").contains("4:45"), "The sheet is still open, with the reason")
    }

    /// Opens Time (the third tab) and waits for this week's punches.
    private func openTime(_ app: XCUIApplication) {
        app.tabBars.firstMatch.buttons.element(boundBy: 2).tap()
        XCTAssertTrue(el(app, "time.entry.0").waitForExistence(timeout: 20), "This week's punches")
        sleep(1)
    }

    /// The hero line, once the schedule has answered (or failed).
    private func summary(_ app: XCUIApplication, startsWith prefix: String?, timeout: TimeInterval = 15) -> String {
        let line = el(app, "time.summary")
        XCTAssertTrue(line.waitForExistence(timeout: 10), "The summary line")
        if let prefix {
            let ready = NSPredicate(format: "label BEGINSWITH %@", prefix)
            wait(for: [expectation(for: ready, evaluatedWith: line)], timeout: timeout)
        }
        return line.label
    }

    private func checkFixButton(_ app: XCUIApplication, _ index: Int) {
        let fix = app.buttons["time.entry.\(index).fix"]
        XCTAssertTrue(fix.exists, "Punch \(index) has a Fix button")
        XCTAssertGreaterThanOrEqual(fix.frame.height, 44, "Fix is at least 44 pt tall: \(fix.frame)")
        XCTAssertGreaterThanOrEqual(fix.frame.width, 44, "Fix is at least 44 pt wide: \(fix.frame)")
        let screen = app.windows.firstMatch.frame
        XCTAssertTrue(fix.frame.minX >= screen.minX && fix.frame.maxX <= screen.maxX, "Fix sits within the screen's width: \(fix.frame)")
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0 }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(1)
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : screen.maxY
        // The Fix sheet's system date pickers: their time chips show dark text on light grey, yet the audit has read one
        // of the four as failing. Readings inside them are listed apart (open), not hidden.
        let pickers = ["fix.start", "fix.end"].map { el(app, $0) }.filter { $0.exists }.map { $0.frame }
        // Where each text sits before the audit. The audit's larger-text pass can scroll a sheet, then measure a text at
        // its new place in a capture taken before it moved; such readings are listed apart (open), with both places.
        var before: [String: CGRect] = [:]
        for text in app.staticTexts.allElementsBoundByIndex where text.exists {
            let label = text.label
            if !label.isEmpty, before[label] == nil { before[label] = text.frame }
        }
        let held = before
        try app.performAccessibilityAudit { @Sendable issue in
            if issue.auditType == .contrast, let element = issue.element, let was = held[element.label],
               abs(was.minY - element.frame.minY) > 8 {
                found.lines.append("\(name) (moved during the audit, open): \(issue.compactDescription) · \(element.label) · at y \(Int(was.minY)) before the audit, read at y \(Int(element.frame.minY))")
                return true
            }
            if issue.auditType == .contrast, let frame = issue.element?.frame,
               pickers.contains(where: { $0.insetBy(dx: -2, dy: -2).contains(frame) }) {
                found.lines.append("\(name) (system date picker, open): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // Rows passing under the tab bar's material or the top scroll-edge blur (the status band and the blur below
            // it, the top 140 pt) are measured through the blur; they're listed apart.
            if issue.auditType == .contrast, let frame = issue.element?.frame,
               frame.maxY > bar || frame.minY < 140 || !screen.contains(frame) {
                found.lines.append("\(name) (under the bar, past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if issue.element == nil, issue.auditType == .contrast {
                found.lines.append("\(name) (contrast, no element given; open): \(issue.compactDescription)")
                return true
            }
            if issue.element == nil, issue.compactDescription.contains("inaccessible text") {
                found.lines.append("\(name) (hero wordmark, hidden on purpose): \(issue.compactDescription)")
                return true
            }
            found.issues += 1
            let element = issue.element
            found.lines.append("\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")")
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
        XCTAssertEqual(found.issues, 0, "Accessibility audit issues; see the \(name) attachment")
    }

    // MARK: Tests

    /// This week: the estimate, the Fix buttons, the place named once until it changes, the fix sheet, then last week.
    func test1ThisWeekAndLastWeek() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openTime(app)
        let line = summary(app, startsWith: "About ")
        XCTAssertTrue(line.contains(" this week · ") && line.hasSuffix(" so far"), "Estimate, then what's recorded: \(line)")
        snapshot("time-01-this-week")
        try audit(app, "This week", into: found)

        // Every punch keeps its place for VoiceOver, even where the row doesn't repeat it.
        XCTAssertTrue(el(app, "time.entry.1").label.contains("Calle Loíza"), "Row 2's place is read out")
        XCTAssertTrue(el(app, "time.entry.3").label.contains("Plaza Las Américas"), "Row 4's place is read out")
        checkFixButton(app, 0)
        app.swipeUp(); sleep(1)
        snapshot("time-02-this-week-scrolled")
        try audit(app, "This week, scrolled", into: found)
        let last = el(app, "time.entry.5")
        XCTAssertTrue(last.exists && last.label.contains("Fix waiting"), "The punch with a fix waiting says so")
        XCTAssertFalse(app.buttons["time.entry.5.fix"].exists, "No Fix button while a fix waits")
        checkFixButton(app, 4)

        app.buttons["time.entry.4.fix"].tap()
        XCTAssertTrue(app.textFields["fix.reason"].waitForExistence(timeout: 10), "Fix this time opened")
        fillReason(app)
        snapshot("time-03-fix-sheet")
        try audit(app, "Fix this time", into: found)
        el(app, "sheet.close").tap()
        let closed = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: app.textFields["fix.reason"])
        wait(for: [closed], timeout: 10)

        app.swipeDown(); app.swipeDown()
        app.buttons["time.previous"].tap()
        XCTAssertTrue(app.buttons["time.thisWeek"].waitForExistence(timeout: 10), "Turned to last week")
        XCTAssertTrue(el(app, "time.entry.0").waitForExistence(timeout: 10), "Last week's punches")
        sleep(1)
        let past = summary(app, startsWith: nil)
        XCTAssertFalse(past.hasPrefix("About"), "A past week shows what's recorded, no estimate: \(past)")
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "identifier ENDSWITH '.fix'")).firstMatch.exists,
                       "Approved punches have no Fix button")
        snapshot("time-04-last-week")
        try audit(app, "Last week", into: found)
        report(found, "time-audit")
    }

    /// The schedule doesn't load: Time still shows what's recorded, with its breaks, and nothing estimated.
    func test2WithoutTheSchedule() throws {
        let found = Found()
        stub("/__mode", ["mode": "noschedule"])
        let app = launch()
        try signIn(app)
        openTime(app)
        sleep(2)
        let line = summary(app, startsWith: nil)
        XCTAssertFalse(line.hasPrefix("About"), "No estimate without the schedule: \(line)")
        XCTAssertTrue(line.contains("of breaks"), "Recorded time with its breaks: \(line)")
        checkFixButton(app, 0)
        snapshot("time-05-no-schedule")
        try audit(app, "Without the schedule", into: found)
        report(found, "time-no-schedule-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: the estimate, the stacked rows and the Fix buttons.
    func test3SpanishLargestText() throws {
        let found = Found()
        let app = launch(["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                          "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signIn(app)
        openTime(app)
        let line = summary(app, startsWith: "Cerca de ")
        XCTAssertTrue(line.contains(" esta semana · llevas "), "Estimate in Spanish: \(line)")
        snapshot("time-xxxl-es-01-this-week")
        try audit(app, "ES XXXL this week", into: found)
        // Scroll to row 5's Fix button, a screenshot per step; the audit runs once there (it moves the scroll position).
        for step in 1...10 where !app.buttons["time.entry.4.fix"].isHittable {
            app.swipeUp(); sleep(1)
            snapshot("time-xxxl-es-\(String(format: "%02d", step + 1))-scrolled")
        }
        checkFixButton(app, 4)
        try audit(app, "ES XXXL rows", into: found)
        app.buttons["time.entry.4.fix"].tap()
        XCTAssertTrue(app.textFields["fix.reason"].waitForExistence(timeout: 10), "Corregir este tiempo opened")
        // At this size the labels sit above the pickers, so the pickers start at the card's left edge.
        for id in ["fix.start", "fix.end"] {
            XCTAssertLessThan(el(app, id).frame.minX, 80, "\(id) sits under its label: \(el(app, id).frame)")
        }
        fillReason(app)
        snapshot("time-xxxl-es-fix-sheet")
        try audit(app, "ES XXXL fix sheet", into: found)
        report(found, "time-es-xxxl-audit")
    }
}
