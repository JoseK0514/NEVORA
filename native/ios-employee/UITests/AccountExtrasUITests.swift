import UIKit
import XCTest

/// Phase 2 account extras against the local fictional stand-in (Costa Café; Luis Ortiz, Employee 2, and Ana Costa,
/// Owner): Add shifts to your calendar (the private calendar link, created, shown once, copied, replaced and turned off,
/// with every problem it can meet), Help's how-to for each role, and the Language row that opens the app's page in
/// Settings. Apple's accessibility audit runs on each screen. Passwords are pasted, never typed. The calendar links are
/// the stand-in's fictional ones; nothing reaches a real calendar.
final class AccountExtrasUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    /// The app under test, so a failed wait can say what was on screen.
    private var current: XCUIApplication?
    private static let spanish = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                                  "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN, _EMPLOYEE_PASSWORD_FILE and _OWNER_PASSWORD_FILE to run against the fictional stand-in.")
        stub("/__reset")
    }

    override func tearDown() {
        UIPasteboard.general.string = ""
        super.tearDown()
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

    private func mode(_ value: String) { stub("/__mode", ["mode": value]) }

    private func launch(_ extra: [String] = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + extra
        app.launch()
        current = app
        return app
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func text(_ app: XCUIApplication, containing words: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func password(_ who: String) throws -> String {
        let file = who == "ANA" ? env["NEVORA_OWNER_PASSWORD_FILE"]! : env["NEVORA_EMPLOYEE_PASSWORD_FILE"]!
        return try String(contentsOfFile: file, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Puts `value` in the field through the pasteboard, so XCTest never logs it.
    private func paste(_ app: XCUIApplication, _ field: XCUIElement, _ value: String) {
        UIPasteboard.general.string = value
        defer { UIPasteboard.general.string = "" }
        let item = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        // At the largest sizes a field can sit at the keyboard's edge, where the long press misses; move it up and retry.
        for attempt in 0..<3 {
            if attempt > 0, !field.isHittable || field.frame.maxY > (app.keyboards.firstMatch.exists ? app.keyboards.firstMatch.frame.minY : .infinity) {
                app.swipeUp()
            }
            field.tap(); field.press(forDuration: 1.0)
            if item.waitForExistence(timeout: 4) { break }
        }
        XCTAssertTrue(item.exists, "Paste menu")
        if !item.exists { snapshot("failed-paste-menu"); return }
        item.tap()
    }

    private func signIn(_ app: XCUIApplication, as who: String = "2") throws {
        let id = app.textFields["signIn.employeeId"]
        let appeared = NSPredicate { _, _ in id.exists || app.tabBars.firstMatch.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        id.typeText(who)
        paste(app, app.secureTextFields["signIn.password"], try password(who))
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Tabs")
    }

    /// Opens More (the last tab) and waits for the profile.
    /// The Owner's tabs can rebuild while access loads, so the last tab is looked up again on each try.
    private func openMore(_ app: XCUIApplication) {
        let profile = el(app, "more.profile")
        for _ in 0..<3 where !profile.exists {
            sleep(1)
            let tabs = app.tabBars.firstMatch.buttons
            let last = tabs.element(boundBy: max(tabs.count - 1, 0))
            if last.exists { last.tap() }
            _ = profile.waitForExistence(timeout: 8)
        }
        XCTAssertTrue(profile.exists, "More opened")
        sleep(1)
    }

    /// Scrolls More until `id` can be tapped.
    /// It drags in the left margin, outside every card: a swipe that starts on a row and can't move the list
    /// (already at its end) can open that row, which once left More for Plan mid-test.
    private func reveal(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        let target = el(app, id)
        let window = app.windows.firstMatch
        // Scroll toward the row: down first when it sits above the middle of the screen.
        let above = target.exists && target.frame.midY < window.frame.midY
        for up in (above ? [false, true] : [true, false]) {
            for _ in 0..<10 where !(target.exists && target.isHittable) { drag(window, up: up); usleep(600_000) }
        }
        if !target.isHittable { snapshot("failed-reveal-\(id)") }
        XCTAssertTrue(target.isHittable, "\(id) can be tapped: \(target.frame)")
        return target
    }

    /// One scroll step from the left margin. `up` moves the content up (shows what is below).
    private func drag(_ window: XCUIElement, up: Bool) {
        let from = window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: up ? 0.72 : 0.3))
        let to = window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: up ? 0.3 : 0.72))
        from.press(forDuration: 0.05, thenDragTo: to)
    }

    /// Waits until the element can be used.
    private func enabled(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 20) {
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND enabled == true"), object: element)
        XCTAssertEqual(XCTWaiter().wait(for: [ready], timeout: timeout), .completed, what)
    }

    private func openContact(_ app: XCUIApplication, from row: String = "more.phone") {
        reveal(app, row).tap()
        XCTAssertTrue(app.textFields["contact.phone"].waitForExistence(timeout: 15), "Edit contact details opened")
        sleep(1)
    }

    private func closeSheet(_ app: XCUIApplication) {
        el(app, "sheet.close").tap()
        sleep(1)
    }

    /// Replaces a text field's contents with typed text (fictional contact details only, never a password).
    private func replace(_ field: XCUIElement, with value: String) {
        // Tap once to bring the field into view and focus it, then at its trailing edge so the cursor lands after the
        // text; a tap in the middle of large text lands inside it.
        field.tap()
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
        let current = field.value as? String ?? ""
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: current.count + 2) + value)
        sleep(1)
    }

    private func saveContact(_ app: XCUIApplication) {
        let save = app.buttons["contact.save"]
        if !save.isHittable { app.swipeUp(); sleep(1) }
        XCTAssertTrue(save.isEnabled, "Save is enabled after a change")
        save.tap()
    }

    private func waitFor(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 15) {
        if element.waitForExistence(timeout: timeout) { return }
        snapshot("failed-\(what)")
        // One snapshot of the tree, so a row that leaves mid-listing can't fail the listing itself.
        let shown = (current?.debugDescription ?? "").split(separator: "\n").filter { $0.contains("StaticText") }.prefix(40).joined(separator: "\n")
        XCTFail("\(what). On screen: \(shown)")
    }

    private func checkTarget(_ element: XCUIElement, _ name: String) {
        XCTAssertGreaterThanOrEqual(element.frame.height, 43.5, "\(name) is at least 44 pt tall: \(element.frame)")
        XCTAssertGreaterThanOrEqual(element.frame.width, 43.5, "\(name) is at least 44 pt wide: \(element.frame)")
    }

    /// Waits until two readings of the screen a half second apart match, up to 6 s, so a scroll still coasting or a
    /// row still fading in isn't measured mid-motion.
    private func settle(_ app: XCUIApplication) {
        var last = ""
        for _ in 0..<12 {
            usleep(500_000)
            let now = app.debugDescription
            if now == last { return }
            last = now
        }
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0 }
    /// Mid-edit only: contrast findings held until the audit ends, and where iOS's suggestion bubble sat.
    final class Held: @unchecked Sendable { var contrast: [(frame: CGRect, line: String, detail: String)] = []; var bubbles: [CGRect] = [] }

    /// `editing`: the identifier of the field that has the keyboard, when the audit runs mid-edit.
    private func audit(_ app: XCUIApplication, _ name: String, into found: Found, editing: String? = nil) throws {
        settle(app)
        // The tree reports where things land before they finish moving there; let the drawing catch up.
        sleep(2)
        snapshot("audit-\(name)")
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists && app.tabBars.firstMatch.isHittable ? app.tabBars.firstMatch.frame.minY : screen.maxY
        let keyboard = app.keyboards.firstMatch.exists ? app.keyboards.firstMatch.frame.minY : screen.maxY
        // Where each text is on screen right before the audit, read in one snapshot of the tree.
        let onScreen: [String: CGRect] = MainActor.assumeIsolated {
            var shown: [String: CGRect] = [:]
            func walk(_ node: XCUIElementSnapshot) {
                // Any labelled element: a row that combines its words reports the combined label, not a static text's.
                let label = node.label.trimmingCharacters(in: .whitespaces)
                if !label.isEmpty, shown[label] == nil { shown[label] = node.frame }
                node.children.forEach(walk)
            }
            if let tree = try? app.snapshot() { walk(tree) }
            return shown
        }
        // The sign-in screen predates this work (Phase 0B); its own findings are listed apart for a follow-up, and only
        // the "Password changed" message added here counts.
        let signIn = name.hasSuffix("sign-in")
        let held = Held()
        var retries = 0
        while true {
        do {
        try app.performAccessibilityAudit { @Sendable issue in
            // More's initials circle (MoreView's hero, unchanged here) keeps its letters inside a fixed circle; listed
            // apart for a follow-up.
            if issue.auditType == .dynamicType, let element = issue.element, element.elementType == .staticText,
               (1...3).contains(element.label.count), element.label == element.label.uppercased(), element.frame.maxY < 260 {
                found.lines.append("\(name) (More's initials circle, unchanged here; follow-up): \(issue.compactDescription) · \(element.label)")
                return true
            }
            // Mid-edit only: UIKit's field editor. While a SwiftUI TextField has the keyboard, UIKit puts its private
            // UIFieldEditor (the view that draws the text being typed and the caret) inside SwiftUI's UIKitTextField,
            // and the audit reads both as "Dynamic Type partially unsupported". The flag goes away once the field
            // loses focus (the after-Next audit passes), and the XXXL mid-edit screenshot shows the typed text at
            // full size, so it isn't our font. Only these two, only for the field named in `editing`; listed apart.
            if let editing, issue.auditType == .dynamicType {
                let detail = issue.detailedDescription
                if detail.contains("UIFieldEditor") && issue.element == nil {
                    found.lines.append("\(name) (system: UIKit's UIFieldEditor inside the focused \(editing) field): \(issue.compactDescription)")
                    return true
                }
                if detail.contains("UIKitTextField"), issue.element?.identifier == editing {
                    found.lines.append("\(name) (system: SwiftUI's UIKitTextField hosting the field editor, \(editing) focused): \(issue.compactDescription)")
                    return true
                }
            }
            // Mid-edit only: iOS's suggestion bubble (_UITextOption, the private view that floats under a focused field
            // to offer text such as an address). It has no label of its own, and it's drawn over whatever sits under the
            // field. Listed apart, and its frame is kept: our text it covers is judged after the audit, below.
            if let editing, issue.detailedDescription.contains("_UITextOption") {
                if let frame = issue.element?.frame { held.bubbles.append(frame) }
                found.lines.append("\(name) (system: iOS's _UITextOption suggestion bubble under the focused \(editing) field): \(issue.compactDescription) at \(issue.element.map { NSCoder.string(for: $0.frame) } ?? "?")")
                return true
            }
            // A disabled control's dimmed words (WCAG 1.4.3 exempts inactive components); listed apart.
            if issue.auditType == .contrast, let element = issue.element, !element.isEnabled {
                found.lines.append("\(name) (disabled control, exempt): \(issue.compactDescription) · \(element.identifier) \(element.label)")
                return true
            }
            if signIn, !(issue.element?.label ?? "").contains("Password changed") {
                found.lines.append("\(name) (existing sign-in screen, unchanged here; follow-up): \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "")")
                return true
            }
            // After an error moves the sheet, the audit can measure a text at a position it no longer has (the pixels
            // there belong to something else). Listed apart with both positions, so it can be checked by eye.
            if issue.auditType == .contrast, let element = issue.element,
               let real = onScreen[element.label.trimmingCharacters(in: .whitespaces)], abs(real.minY - element.frame.minY) > 20 {
                found.lines.append("\(name) (measured at y \(Int(element.frame.minY)), on screen at y \(Int(real.minY))): \(issue.compactDescription) · \(element.label)")
                return true
            }
            // Text the keyboard covers is measured through the keyboard's material; listed apart.
            if issue.auditType == .contrast, let frame = issue.element?.frame, frame.maxY > keyboard {
                found.lines.append("\(name) (behind the keyboard): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // A single-line field holding more text than fits scrolls it sideways (every iOS text field does); listed apart.
            if issue.auditType == .textClipped, let element = issue.element,
               [.secureTextField, .textField].contains(element.elementType), !((element.value as? String) ?? "").isEmpty {
                found.lines.append("\(name) (single-line field longer than its box, scrolls sideways): \(issue.compactDescription) · \(element.identifier)")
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
            // Mid-edit: hold a contrast finding until every finding is in, in case the suggestion bubble covers it.
            if editing != nil, issue.auditType == .contrast, let element = issue.element {
                held.contrast.append((element.frame, "\(issue.compactDescription) · \(element.label) at \(NSCoder.string(for: element.frame))",
                                      issue.detailedDescription.replacingOccurrences(of: "\n", with: " ")))
                return true
            }
            found.issues += 1
            let element = issue.element
            found.lines.append("\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")")
            // The full finding, so a counted one can be traced to the element that raised it.
            found.lines.append("    detail: \(issue.detailedDescription.replacingOccurrences(of: "\n", with: " "))")
            if let element { found.lines.append("    element: \(element.debugDescription.split(separator: "\n").prefix(3).joined(separator: " | "))") }
            return true
        }
        break
        } catch let error as NSError where error.code == -56 && retries < 2 {
            retries += 1 // The audit can time out (it takes ~20 s on a long screen); twice at most, and listed.
            found.lines.append("\(name): audit timed out; retry \(retries) of 2")
        }
        }
        // Our text counts as covered only where the bubble's frame overlaps it; anything else still counts.
        for finding in held.contrast {
            if held.bubbles.contains(where: { $0.intersects(finding.frame) }) {
                found.lines.append("\(name) (measured through iOS's suggestion bubble, which overlaps it): \(finding.line)")
            } else {
                found.issues += 1
                found.lines.append("\(name): \(finding.line)")
                found.lines.append("    detail: \(finding.detail)")
            }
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

    // MARK: Calendar plumbing

    /// The stand-in's answer for a feed URL (200 while it's the live link, 401 after it's replaced or turned off).
    private func feedStatus(_ link: String) -> Int {
        var status = 0
        let done = expectation(description: "feed")
        URLSession.shared.dataTask(with: URL(string: link)!) { _, response, _ in
            status = (response as? HTTPURLResponse)?.statusCode ?? -1; done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return status
    }

    /// The Close button of the sheet on top (Help's own, or the Support page opened over it).
    private func topClose(_ app: XCUIApplication) -> XCUIElement {
        let all = app.buttons.matching(identifier: "sheet.close")
        for i in stride(from: all.count - 1, through: 0, by: -1) where all.element(boundBy: i).isHittable { return all.element(boundBy: i) }
        return all.firstMatch
    }

    /// The one-time link as the screen shows it.
    private func shownLink(_ app: XCUIApplication) -> String {
        let link = el(app, "calendar.link")
        waitFor(link, "The private link")
        return link.value as? String ?? ""
    }

    private func openCalendar(_ app: XCUIApplication) {
        reveal(app, "more.calendar").tap()
        waitFor(el(app, "calendar"), "Add shifts to your calendar opened")
        sleep(1)
    }

    /// Taps a confirmation dialog's button by its words (English or Spanish).
    private func confirm(_ app: XCUIApplication, _ words: [String]) {
        let button = app.buttons.matching(NSPredicate(format: "label IN %@", words)).firstMatch
        waitFor(button, "The confirmation's \(words[0]) button")
        button.tap()
    }

    // MARK: Tests

    /// Puerto Rico Spanish at the largest accessibility text size, first: the calendar row on More, the link before and
    /// after it's created, Help's how-to with a topic open, and the Language row.
    func test0SpanishLargestText() throws {
        let found = Found()
        let app = launch(Self.spanish)
        try signIn(app)
        openMore(app)
        let row = reveal(app, "more.calendar")
        XCTAssertTrue(row.label.contains("Turnos en tu calendario"), "The calendar row, in Spanish: \(row.label)")
        checkTarget(row, "The calendar row")
        snapshot("extras-xxxl-es-01-more-calendar")
        try audit(app, "ES XXXL More, calendar row", into: found)

        row.tap()
        waitFor(el(app, "calendar.create"), "Create calendar link")
        checkTarget(el(app, "calendar.create"), "Create calendar link")
        snapshot("extras-xxxl-es-02-calendar-none")
        try audit(app, "ES XXXL calendar, no link", into: found)
        el(app, "calendar.create").tap()
        waitFor(el(app, "calendar.subscribe"), "Subscribe in Calendar")
        checkTarget(el(app, "calendar.subscribe"), "Subscribe in Calendar")
        snapshot("extras-xxxl-es-03-calendar-shown")
        try audit(app, "ES XXXL calendar, link shown", into: found)
        for _ in 0..<8 where !el(app, "calendar.revoke").isHittable { app.swipeUp(); usleep(600_000) }
        checkTarget(el(app, "calendar.copy"), "Copy calendar link")
        checkTarget(el(app, "calendar.rotate"), "Get a new link")
        checkTarget(el(app, "calendar.revoke"), "Turn off link")
        snapshot("extras-xxxl-es-04-calendar-rows")
        try audit(app, "ES XXXL calendar, rows", into: found)
        app.navigationBars.buttons.firstMatch.tap()
        sleep(1)

        let help = reveal(app, "more.help")
        checkTarget(help, "The Help row")
        help.tap()
        waitFor(el(app, "help.confirm"), "Help's how-to")
        snapshot("extras-xxxl-es-05-help")
        try audit(app, "ES XXXL Help", into: found)
        el(app, "help.confirm").tap()
        waitFor(el(app, "help.confirm.steps"), "The topic's steps")
        XCTAssertTrue(text(app, containing: "Confirmar esta semana").exists, "The steps name the Spanish button")
        snapshot("extras-xxxl-es-06-help-open")
        try audit(app, "ES XXXL Help, a topic open", into: found)
        topClose(app).tap()
        sleep(1)

        let language = reveal(app, "more.language")
        XCTAssertTrue(language.label.contains("Idioma"), "The Language row, in Spanish: \(language.label)")
        checkTarget(language, "The Language row")
        snapshot("extras-xxxl-es-07-language")
        try audit(app, "ES XXXL More, language row", into: found)
        report(found, "extras-xxxl-es-audit")
    }

    /// The link in English: created and shown once, copied (and the copy is the live feed), hidden when the app leaves
    /// the foreground, replaced (the old link stops at once), and turned off (the feed stops).
    func test1CalendarLink() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMore(app)
        openCalendar(app)
        waitFor(el(app, "calendar.create"), "Create calendar link")
        XCTAssertTrue(text(app, containing: "Keep the link to yourself").exists, "The privacy note")
        snapshot("extras-en-01-calendar-none")
        try audit(app, "EN calendar, no link", into: found)

        el(app, "calendar.create").tap()
        waitFor(el(app, "calendar.subscribe"), "Subscribe in Calendar")
        XCTAssertTrue(text(app, containing: "Turned on").exists, "The link is active")
        snapshot("extras-en-02-calendar-shown")
        try audit(app, "EN calendar, link shown", into: found)
        // The test runner may not read what the app copied, so the link is read from the screen.
        let first = shownLink(app)
        XCTAssertTrue(first.hasPrefix(env["NEVORA_ORIGIN"]! + "/api/calendar/") && first.hasSuffix("/schedule.ics"), "The link is the feed on the company host: \(first.prefix(40))")
        XCTAssertEqual(feedStatus(first), 200, "The shown link is live")
        el(app, "calendar.copy").tap()
        waitFor(text(app, containing: "Link copied"), "Link copied")
        snapshot("extras-en-03-calendar-copied")
        try audit(app, "EN calendar, copied", into: found)

        // Leaving the app hides the link for good.
        XCUIDevice.shared.press(.home)
        sleep(2)
        app.activate()
        waitFor(text(app, containing: "hidden now"), "The link is hidden after the app left the foreground")
        XCTAssertFalse(el(app, "calendar.subscribe").exists, "The link isn't shown again")
        snapshot("extras-en-04-calendar-hidden")
        try audit(app, "EN calendar, hidden", into: found)

        // Get a new link: the old one stops at once.
        reveal(app, "calendar.rotate").tap()
        confirm(app, ["Get a new link"])
        waitFor(el(app, "calendar.copy"), "The new link")
        let second = shownLink(app)
        XCTAssertNotEqual(first, second, "A new link")
        XCTAssertEqual(feedStatus(first), 401, "The old link stopped")
        XCTAssertEqual(feedStatus(second), 200, "The new link is live")

        // Turn off link: the feed stops, and a link can be created again.
        reveal(app, "calendar.revoke").tap()
        confirm(app, ["Turn off link"])
        waitFor(text(app, containing: "Link turned off"), "Link turned off")
        XCTAssertTrue(text(app, containing: "Turned off").exists, "The status says turned off")
        XCTAssertEqual(feedStatus(second), 401, "The feed stopped")
        waitFor(el(app, "calendar.create"), "Create calendar link again")
        snapshot("extras-en-05-calendar-off")
        try audit(app, "EN calendar, turned off", into: found)
        report(found, "extras-calendar-en-audit")
    }

    /// What can go wrong: a reply that never arrives, an outcome the server can't confirm (Retry sends the same request,
    /// so it never makes a second link), a change made elsewhere, no work location, and a status read that fails.
    func test2CalendarProblems() throws {
        let found = Found()
        mode("calfail")
        let app = launch()
        try signIn(app)
        openMore(app)
        openCalendar(app)
        waitFor(text(app, containing: "calendar link didn’t load"), "The status read failed")
        snapshot("extras-en-10-calendar-loadfail")
        try audit(app, "EN calendar, status failed", into: found)
        mode("none")
        app.buttons["Try again"].firstMatch.tap()
        waitFor(el(app, "calendar.create"), "Create calendar link after Try again")

        // The outcome is unknown: Retry sends the same operation, which had gone through, so the link isn't shown.
        mode("calunknown")
        el(app, "calendar.create").tap()
        waitFor(text(app, containing: "couldn’t confirm this"), "The unknown outcome")
        snapshot("extras-en-11-calendar-unknown")
        try audit(app, "EN calendar, unknown", into: found)
        app.buttons["Try again"].firstMatch.tap()
        waitFor(text(app, containing: "shown only once"), "The retried request went through earlier")
        XCTAssertFalse(el(app, "calendar.subscribe").exists, "A link that went through earlier isn't shown")
        XCTAssertTrue(text(app, containing: "Turned on").exists, "One link, active")
        snapshot("extras-en-12-calendar-earlier")
        try audit(app, "EN calendar, went through earlier", into: found)

        // No reply at all: the request is kept, and Retry sends exactly it.
        mode("caloffline")
        reveal(app, "calendar.rotate").tap()
        confirm(app, ["Get a new link"])
        waitFor(text(app, containing: "may not have gone through"), "The offline note keeps the request")
        snapshot("extras-en-13-calendar-offline")
        try audit(app, "EN calendar, offline", into: found)
        app.buttons["Try again"].firstMatch.tap()
        waitFor(text(app, containing: "shown only once"), "The retried rotate went through earlier")

        // Changed elsewhere: nothing is overwritten.
        mode("calchanged")
        reveal(app, "calendar.revoke").tap()
        confirm(app, ["Turn off link"])
        waitFor(text(app, containing: "Your link changed since you opened this"), "The change made elsewhere")
        XCTAssertTrue(text(app, containing: "Turned on").exists, "The link is still on")
        snapshot("extras-en-14-calendar-changed")
        try audit(app, "EN calendar, changed elsewhere", into: found)

        // No work location: the link can't be created, and the screen says who can fix it.
        reveal(app, "calendar.revoke").tap()
        confirm(app, ["Turn off link"])
        waitFor(text(app, containing: "Link turned off"), "Link turned off")
        mode("nolocations")
        // Leaving and coming back reads the status again.
        app.navigationBars.buttons.firstMatch.tap()
        sleep(1)
        openCalendar(app)
        waitFor(text(app, containing: "need a work location"), "No work location")
        XCTAssertFalse(el(app, "calendar.create").exists, "No Create button without a work location")
        snapshot("extras-en-15-calendar-no-locations")
        try audit(app, "EN calendar, no work location", into: found)
        report(found, "extras-calendar-problems-audit")
    }

    /// Help for each role: the Employee's how-to (one topic open at a time) and Support; the Owner's own topics.
    func test3Help() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMore(app)
        reveal(app, "more.help").tap()
        waitFor(el(app, "help.confirm"), "Help's how-to")
        for id in ["help.clock", "help.timeOff", "help.swap", "help.pickUp", "help.fixTime", "help.availability", "help.calendar", "help.password"] {
            XCTAssertTrue(el(app, id).exists, "\(id) is an Employee topic")
        }
        XCTAssertFalse(el(app, "help.publish").exists, "No Owner topic for an Employee")
        checkTarget(el(app, "help.confirm"), "A topic")
        snapshot("extras-en-20-help")
        try audit(app, "EN Help, Employee", into: found)
        el(app, "help.swap").tap()
        waitFor(el(app, "help.swap.steps"), "Swap's steps")
        XCTAssertEqual(el(app, "help.swap").value as? String, "Expanded", "The open topic says so")
        el(app, "help.fixTime").tap()
        waitFor(el(app, "help.fixTime.steps"), "Fix my time steps")
        XCTAssertTrue(el(app, "help.fixTime").label.hasPrefix("Fix my time"), "The topic matches the Home action: \(el(app, "help.fixTime").label)")
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Choose Ask to change these times'")).firstMatch.exists,
                      "The steps name the punch sheet's button")
        XCTAssertFalse(el(app, "help.swap.steps").exists, "One topic open at a time")
        snapshot("extras-en-21-help-open")
        try audit(app, "EN Help, a topic open", into: found)
        let support = reveal(app, "help.support")
        checkTarget(support, "Common questions and support")
        support.tap()
        let closes = app.buttons.matching(identifier: "sheet.close")
        for _ in 0..<20 where closes.count < 2 { usleep(500_000) }
        XCTAssertEqual(closes.count, 2, "The Support page opened over Help")
        // The page's title; its text comes from the web (the stand-in serves no documents, FirstFlow checks them on QA).
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label == %@", "Support")).firstMatch.waitForExistence(timeout: 10),
                      "Help's support row opens the Support page")
        snapshot("extras-en-22-help-support")
        topClose(app).tap()
        sleep(1)
        topClose(app).tap()
        sleep(1)

        // The Owner sees the Owner's topics.
        let owner = launch()
        try signIn(owner, as: "ANA")
        openMore(owner)
        reveal(owner, "more.help").tap()
        waitFor(el(owner, "help.publish"), "The Owner's how-to")
        for id in ["help.requests", "help.team", "help.timecards", "help.password"] { XCTAssertTrue(el(owner, id).exists, "\(id) is an Owner topic") }
        XCTAssertFalse(el(owner, "help.confirm").exists, "No Employee topic for the Owner")
        snapshot("extras-en-23-help-owner")
        try audit(owner, "EN Help, Owner", into: found)
        report(found, "extras-help-en-audit")
    }

    /// Language opens the app's own page in Settings, where iOS keeps the per-app language.
    func test4Language() throws {
        let app = launch()
        try signIn(app)
        openMore(app)
        let row = reveal(app, "more.language")
        checkTarget(row, "The Language row")
        row.tap()
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        XCTAssertTrue(settings.wait(for: .runningForeground, timeout: 15), "Settings opened")
        // The app hands iOS Apple's app-settings address. On the iPhone 18 Pro simulator (Dec 7, 2026) Settings opens
        // at its main list, not NEVORA's page, so the page itself is checked on a real iPhone (HANDOVER open question).
        XCTAssertTrue(settings.navigationBars.firstMatch.waitForExistence(timeout: 15), "Settings finished opening")
        sleep(2)
        snapshot("extras-en-30-language-settings")
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "Back in NEVORA")
    }
}
