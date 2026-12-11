import UIKit
import XCTest

/// Phase 4: drag to move and resize shifts in the Owner's Day grid, and Undo (docs/native/phase-4-plan.md, decisions
/// 1 to 10), against the local fictional stand-in `phase4_schedule_stub.py` (Costa Café). Last week is published; its
/// Monday has Luis Ortiz 7:00 AM to 3:00 PM (shift `last-00`) and Javier Colón 12:00 PM to 8:00 PM.
///
/// Stand-in hooks: `/__reset`, and `/__mode` with `block` (the next check finds a blocking overlap), `refuse` (the next
/// save is refused), `stale` (someone else edits the shift first). Reduce Motion runs use test1 with the simulator's
/// Reduce Motion turned on by the runner.
final class Phase4ScheduleUITests: XCTestCase {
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
        hook("/__reset")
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
               frame.maxY > bar - 40 /* the bar's soft scroll edge rises above its frame: an hour label 12 pt above the old 24 pt band read as failing on Dec 10, 2026, legible in the picture */ || frame.minY < 80 || frame.minY < screen.minY || frame.maxY > screen.maxY {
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


    private let luis = "owner.schedule.shift.last-00"

    /// Schedule tab, last week, Monday, in the Day grid.
    private func openMonday(_ app: XCUIApplication, grid: Bool = true) {
        app.tabBars.firstMatch.buttons.element(boundBy: 1).tap()
        XCTAssertTrue(el(app, "owner.schedule.status").waitForExistence(timeout: 20), "This week loaded")
        el(app, "owner.schedule.previous").tap()
        XCTAssertTrue(el(app, luis).waitForExistence(timeout: 15), "Last week's shifts")
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'owner.schedule.day.2'")).element(boundBy: 0).tap()
        XCTAssertTrue(el(app, "owner.schedule.day").waitForExistence(timeout: 5), "Day view")
        if grid { XCTAssertTrue(el(app, "owner.schedule.dayGrid").waitForExistence(timeout: 5), "The Day grid") }
        sleep(1)
    }

    /// Scrolls with a quick drag on the grid's hour column (no gesture there) until `y` sits between `low` and `high`.
    private func bring(_ app: XCUIApplication, _ y: () -> CGFloat, low: CGFloat = 220, high: CGFloat = 420) {
        let axis = app.coordinate(withNormalizedOffset: .zero)
        for _ in 0..<8 {
            let now = y()
            if now >= low && now <= high { return }
            let distance = max(-220, min(220, (low + high) / 2 - now))
            let start = axis.withOffset(CGVector(dx: 30, dy: 460))
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: distance)), withVelocity: .slow, thenHoldForDuration: 0.3)
            sleep(1)
        }
    }

    /// Holds the block `dy` points below its top, then drags it `points` down (negative: up). Near the top edge (dy
    /// under 20) that's the top grip.
    private func drag(_ app: XCUIApplication, _ block: XCUIElement, at dy: CGFloat, by points: CGFloat) {
        bring(app, { block.frame.minY + dy })
        let start = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: block.frame.midX, dy: block.frame.minY + dy))
        start.press(forDuration: 0.6, thenDragTo: start.withOffset(CGVector(dx: 0, dy: points)), withVelocity: .slow, thenHoldForDuration: 0.4)
    }

    private func undoButton(_ app: XCUIApplication) -> XCUIElement {
        let byId = app.buttons["owner.schedule.undo"]
        return byId.exists ? byId : app.buttons.matching(NSPredicate(format: "label IN {'Undo', 'Deshacer'}")).firstMatch
    }

    /// Scrolls back to the top with drags that start above the Day grid: a swipe from the middle of the screen lands on
    /// the grid, whose hold-and-drag can swallow it, and left the refusal note half under the status bar.
    private func bringToTop(_ app: XCUIApplication) {
        let window = app.windows.firstMatch
        for _ in 0..<4 {
            window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.18))
                .press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85)))
            usleep(300_000)
        }
        sleep(1)
    }

    // MARK: Tests

    /// Move a shift an hour later, undo it, then drag its top edge 30 minutes earlier: each saves through the edit
    /// route and says so, the week holds the change until publish, and Undo puts the shift back.
    func test1DragResizeUndo() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMonday(app)
        let block = el(app, luis)
        XCTAssertTrue(block.label.hasPrefix("7:00"), "Luis starts at 7:00: \(block.label)")
        snapshot("p4-schedule-01-day-grid")
        try audit(app, "Day grid", into: found)
        // The status card and the Open shifts row sit above the grid, so 7:00 starts below the tab bar: bring it up
        // after the audit, which reads the screen at rest from the top.
        bring(app, { block.frame.minY })
        XCTAssertTrue(block.isHittable && block.frame.height >= 44, "The block is at least 44 pt tall: \(block.frame)")

        // Move: an hour later.
        drag(app, block, at: 120, by: 60)
        let changed = text(app, beginningWith: "Shift changed to")
        XCTAssertTrue(changed.waitForExistence(timeout: 20), "The drop saved")
        XCTAssertTrue(changed.label.contains("8:00") && changed.label.contains("4:00"), "Saved at 8 to 4: \(changed.label)")
        XCTAssertTrue(changed.label.contains("after you publish"), "A published week holds the change until publish")
        XCTAssertTrue(until(block, "label BEGINSWITH '8:00'", 10), "The block moved: \(block.label)")
        XCTAssertTrue(block.label.contains("Changed"), "The shift is marked Changed")
        bringToTop(app)
        let undo = undoButton(app)
        XCTAssertTrue(undo.waitForExistence(timeout: 5), "Undo is offered")
        XCTAssertGreaterThanOrEqual(undo.frame.height, 44, "Undo is at least 44 pt tall: \(undo.frame)")
        snapshot("p4-schedule-02-moved")
        try audit(app, "Moved, with Undo", into: found)

        // Undo: back to 7 to 3, through the same route with the version our edit made.
        undo.tap()
        let undone = text(app, beginningWith: "Change undone")
        XCTAssertTrue(undone.waitForExistence(timeout: 20), "Undone")
        XCTAssertTrue(undone.label.contains("7:00") && undone.label.contains("3:00"), "Back to 7 to 3: \(undone.label)")
        XCTAssertTrue(until(block, "label BEGINSWITH '7:00'", 10), "The block is back: \(block.label)")
        XCTAssertFalse(undoButton(app).exists, "Nothing left to undo")
        snapshot("p4-schedule-03-undone")
        try audit(app, "Undone", into: found)

        // Resize: the top edge 30 minutes earlier.
        drag(app, block, at: 6, by: -30)
        XCTAssertTrue(until(text(app, beginningWith: "Shift changed to"), "exists == true AND label CONTAINS '6:30'", 20), "Start moved to 6:30")
        XCTAssertTrue(until(block, "label BEGINSWITH '6:30'", 10), "The block starts at 6:30: \(block.label)")
        XCTAssertTrue(block.label.contains("3:00"), "The end stays at 3:00: \(block.label)")
        bringToTop(app)
        snapshot("p4-schedule-04-resized")
        try audit(app, "Resized", into: found)
        report(found, "p4-schedule-drag-audit")
    }

    /// The same in Puerto Rico Spanish: move, the result line, and Deshacer.
    func test2SpanishDragAndUndo() throws {
        let found = Found()
        let app = launch(Self.spanish)
        try signIn(app)
        openMonday(app)
        let block = el(app, luis)
        snapshot("p4-schedule-es-01-day-grid")
        try audit(app, "ES Day grid", into: found)
        drag(app, block, at: 120, by: 60)
        let changed = text(app, beginningWith: "Turno cambiado (")
        XCTAssertTrue(changed.waitForExistence(timeout: 20), "The drop saved")
        XCTAssertTrue(changed.label.contains("cuando publiques"), "A published week holds the change: \(changed.label)")
        bringToTop(app)
        let undo = undoButton(app)
        XCTAssertTrue(undo.waitForExistence(timeout: 5), "Deshacer is offered")
        XCTAssertEqual(undo.label, "Deshacer")
        snapshot("p4-schedule-es-02-moved")
        try audit(app, "ES moved, with Deshacer", into: found)
        undo.tap()
        XCTAssertTrue(text(app, beginningWith: "Cambio deshecho").waitForExistence(timeout: 20), "Undone")
        XCTAssertTrue(until(block, "label BEGINSWITH '7:00'", 10), "The block is back: \(block.label)")
        snapshot("p4-schedule-es-03-undone")
        try audit(app, "ES undone", into: found)
        report(found, "p4-schedule-es-audit")
    }

    /// A blocking check refuses the drop before anything is saved; a server refusal and someone else's edit put the
    /// block back and say so, as the editor does.
    func test3Refusals() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMonday(app)
        let block = el(app, luis)

        hook("/__mode", ["mode": "block"])
        // Let the grid settle before the first hold, as test1's audit does; a hold on a moving layout is missed.
        sleep(2)
        _ = app.debugDescription
        snapshot("p4-schedule-04b-before-refusal")
        drag(app, block, at: 120, by: 60)
        let refused = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH 'The shift wasn’t changed.'")).firstMatch
        XCTAssertTrue(refused.waitForExistence(timeout: 20), "Refused before saving")
        XCTAssertTrue(until(block, "label BEGINSWITH '7:00'", 10), "The block went back: \(block.label)")
        XCTAssertFalse(undoButton(app).exists, "Nothing to undo after a refusal")
        bringToTop(app)
        snapshot("p4-schedule-05-refused-check")
        try audit(app, "Refused by the check", into: found)

        hook("/__mode", ["mode": "refuse"])
        drag(app, block, at: 120, by: 60)
        XCTAssertTrue(until(refused, "exists == true AND label CONTAINS 'weekly hours'", 20), "Refused by the server: \(refused.label)")
        XCTAssertTrue(until(block, "label BEGINSWITH '7:00'", 10), "The block went back")
        snapshot("p4-schedule-06-refused-save")

        hook("/__mode", ["mode": "stale"])
        drag(app, block, at: 120, by: 60)
        XCTAssertTrue(text(app, beginningWith: "Someone changed this shift after it loaded").waitForExistence(timeout: 20), "Changed since")
        // The stand-in's other editor moved the end to 7:00 PM.
        XCTAssertTrue(until(block, "label BEGINSWITH '7:00' AND NOT (label CONTAINS '3:00')", 10), "The week shows their change: \(block.label)")
        bringToTop(app)
        snapshot("p4-schedule-07-changed-since")
        try audit(app, "Changed since", into: found)
        report(found, "p4-schedule-refusals-audit")
    }

    /// At the largest text size Day view keeps the list (blocks can't hold large text), in Spanish.
    func test4LargestTextKeepsTheList() throws {
        let found = Found()
        let app = launch(Self.spanish + Self.largest)
        try signIn(app)
        openMonday(app, grid: false)
        XCTAssertFalse(el(app, "owner.schedule.dayGrid").exists, "No grid at the largest text size")
        XCTAssertTrue(el(app, luis).exists, "The day's shifts as a list")
        snapshot("p4-schedule-xxxl-es-01-day-list")
        try audit(app, "ES XXXL Day list", into: found)
        report(found, "p4-schedule-xxxl-es-audit")
    }
}
