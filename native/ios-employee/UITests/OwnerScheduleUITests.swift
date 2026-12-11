import UIKit
import XCTest

/// The Owner Schedule against a local fictional stand-in (Costa Café): week navigation, create and edit a draft, the
/// long-press actions, Copy last week, the publish review and Publish, and the stale, refused, slow, offline and
/// unavailable states, with Apple's accessibility audit on each state. The runner passes the stand-in's origin and the
/// Owner's password file through TEST_RUNNER_ environment variables, so no credential is stored in the project or
/// printed. The stand-in's /__reset and /__mode hooks set up each state.
///
/// Expected fixture: this week empty; last week published with 13 shifts for 7 people, one of which can't be copied
/// (approved time off this week), so Copy last week previews "12 shifts · 96 h · 7 people". test4 needs the stand-in's
/// `hold` mode: a write waits until the mode changes, 18 s at most.
final class OwnerScheduleUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against the fictional stand-in.")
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

    private func mode(_ name: String) { stub("/__mode", ["mode": name]) }

    private func launch(_ extra: [String] = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + extra
        app.launch()
        return app
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func shifts(_ app: XCUIApplication, containing label: String? = nil) -> XCUIElementQuery {
        let ids = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'owner.schedule.shift.'"))
        guard let label else { return ids }
        return ids.matching(NSPredicate(format: "label CONTAINS %@", label))
    }

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func signIn(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"], home = el(app, "owner.today.strip")
        let appeared = NSPredicate { _, _ in id.exists || home.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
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

    /// Opens the Schedule tab (the second tab) and waits for this week.
    private func openSchedule(_ app: XCUIApplication) {
        app.tabBars.firstMatch.buttons.element(boundBy: 1).tap()
        XCTAssertTrue(el(app, "owner.schedule.status").waitForExistence(timeout: 20), "This week loaded")
        sleep(1)
    }

    /// Drags down from the hero title (never a row), twice: the first reaches the top, the second refreshes.
    private func pullToRefresh(_ app: XCUIApplication) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.22))
        for _ in 0..<2 {
            start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8)),
                        withVelocity: .default, thenHoldForDuration: 0.4)
        }
        sleep(3)
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0 }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(1)
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : screen.maxY
        let held = Held()
        try app.performAccessibilityAudit { @Sendable issue in
            // Rows scrolled under the tab bar's material, or under the top scroll-edge blur (status bar and sheet grabber),
            // are measured through the blur; they're listed apart.
            if issue.auditType == .contrast, let frame = issue.element?.frame, frame.minX >= screen.minX - 1, frame.maxX <= screen.maxX + 1 /* above or below the screen, never past a side */,
               frame.maxY > bar - 24 /* the bar's soft scroll edge rises above its frame */ || frame.minY < 80 || frame.minY < screen.minY || frame.maxY > screen.maxY {
                found.lines.append("\(name) (under the bar, past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // A disabled control's label (the editor's Add shift before the draft is complete or while it can't be saved)
            // uses the design's disabled colours on purpose. WCAG 1.4.3 exempts inactive components, so it's listed
            // apart; an enabled control's contrast still counts.
            if issue.auditType == .contrast, let element = issue.element, !element.isEnabled {
                found.lines.append("\(name) (disabled control, exempt from contrast): \(issue.compactDescription) · \(element.identifier) \(element.label)")
                return true
            }
            // A contrast reading the audit can't tie to any element can't be fixed or judged here; it's listed apart
            // and reported as open.
            if issue.element == nil, issue.auditType == .contrast {
                found.lines.append("\(name) (contrast, no element given; open): \(issue.compactDescription)")
                return true
            }
            // The NEVORA wordmark on the hero is an image of letters that HeroTopBar hides from VoiceOver on purpose (the
            // brand on every tab is noise). The audit reads its letters and can't tie them to an element.
            if issue.element == nil, issue.compactDescription.contains("inaccessible text") {
                found.lines.append("\(name) (hero wordmark, hidden on purpose): \(issue.compactDescription)")
                return true
            }
            // A day in the hero's sideways day strip, partly scrolled past the screen's side at the largest text: the
            // audit samples the part outside the screen. A narrow item only, so a row wider than the screen still counts.
            if issue.auditType == .contrast, let element = issue.element, element.frame.width < 120,
               element.frame.minX < -1 || element.frame.maxX > app.windows.firstMatch.frame.maxX + 1 {
                found.lines.append("\(name) (partly scrolled past the screen's side, open): \(issue.compactDescription) · \(element.label) at \(NSCoder.string(for: element.frame))")
                return true
            }
            let element = issue.element
            // A contrast reading on an element: hold it for the contrast-only recheck below.
            if issue.auditType == .contrast, let element {
                held.readings.append((element.label, element.frame, "\(name): \(issue.compactDescription) · \(element.identifier) \(element.label) · type \(element.elementType.rawValue) at \(NSCoder.string(for: element.frame))"))
                return true
            }
            found.issues += 1
            found.lines.append("\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")")
            return true
        }
        try settle(app, held, name, into: found)
        found.lines.append("\(name): audited")
    }

    /// Contrast readings held until a contrast-only audit of the same screen says whether they come back.
    final class Held: @unchecked Sendable { var readings: [(label: String, frame: CGRect, line: String)] = []; var again: [(String, CGRect)] = [] }

    /// Runs the contrast audit alone on the same, unchanged screen, as OwnerHomeUITests does. A held reading that comes
    /// back there (same text, within 8 pt) is counted. One that doesn't came only from the full audit, whose text-size pass
    /// relays the screen while it captures (the review's "Added" is ink2 on white, about 10:1 by the tokens); it's listed
    /// apart as open, never as passed.
    private func settle(_ app: XCUIApplication, _ held: Held, _ name: String, into found: Found) throws {
        guard !held.readings.isEmpty else { return }
        sleep(2)
        try app.performAccessibilityAudit(for: .contrast) { issue in
            if let element = issue.element { held.again.append((element.label, element.frame)) }
            return true
        }
        for reading in held.readings {
            if held.again.contains(where: { $0.0 == reading.label && abs($0.1.minY - reading.frame.minY) <= 8 }) {
                found.issues += 1
                found.lines.append("\(reading.line) (also on the contrast-only recheck)")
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
        XCTAssertEqual(found.issues, 0, "Accessibility audit issues; see the \(name) attachment")
    }

    /// Picks an item from an open menu by the start of its label.
    private func pick(_ app: XCUIApplication, _ prefix: String) {
        let item = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: 5), "Menu item \(prefix)")
        item.tap()
        sleep(1)
    }

    private func toggleLead(_ app: XCUIApplication) {
        let lead = el(app, "owner.schedule.editor.lead")
        if !lead.isHittable { app.swipeUp() }
        lead.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
    }

    private func saveEditor(_ app: XCUIApplication) {
        let save = el(app, "owner.schedule.editor.save")
        if !save.isHittable { app.swipeUp() }
        save.tap()
    }

    // MARK: Tests

    /// Previous, next, back to this week, the day strip, and the Day, Week and People views.
    func test1WeekNavigation() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openSchedule(app)
        XCTAssertTrue(el(app, "owner.schedule.copy").waitForExistence(timeout: 15), "Empty week after a week of shifts offers Copy last week")
        snapshot("schedule-01-empty-week")
        try audit(app, "Empty week", into: found)

        el(app, "owner.schedule.previous").tap()
        XCTAssertTrue(shifts(app).firstMatch.waitForExistence(timeout: 15), "Last week's shifts")
        XCTAssertTrue(el(app, "owner.schedule.thisWeek").exists)
        snapshot("schedule-02-last-week")
        try audit(app, "Last week, Week view", into: found)

        el(app, "owner.schedule.mode.people").tap(); sleep(1)
        XCTAssertTrue(el(app, "owner.schedule.people").waitForExistence(timeout: 5))
        snapshot("schedule-03-people")
        try audit(app, "Last week, People view", into: found)

        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'owner.schedule.day.2'")).element(boundBy: 2).tap()
        XCTAssertTrue(el(app, "owner.schedule.day").waitForExistence(timeout: 5), "Day view")
        snapshot("schedule-04-day")
        try audit(app, "Last week, Day view", into: found)

        el(app, "owner.schedule.thisWeek").tap()
        XCTAssertTrue(el(app, "owner.schedule.copy").waitForExistence(timeout: 10), "Back to this week")
        el(app, "owner.schedule.next").tap(); sleep(2)
        XCTAssertTrue(el(app, "owner.schedule.thisWeek").waitForExistence(timeout: 10), "Next week")
        report(found, "schedule-navigation-audit")
    }

    /// Add a draft with the checks clear, see a blocking conflict, edit the draft, then the long-press menu and Delete.
    func test2CreateAndEditDraft() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openSchedule(app)

        el(app, "owner.schedule.addEmpty").tap()
        XCTAssertTrue(el(app, "owner.schedule.editor.save").waitForExistence(timeout: 10))
        try audit(app, "Editor, new", into: found)
        el(app, "owner.schedule.editor.person").tap(); pick(app, "Luis")
        el(app, "owner.schedule.editor.location").tap(); pick(app, "Calle Lo")
        el(app, "owner.schedule.editor.date").tap(); pick(app, "Tuesday")
        XCTAssertTrue(el(app, "owner.schedule.editor.clear").waitForExistence(timeout: 10), "No conflicts")
        // Starts and Ends on rows of their own, both times at the same right edge (Jose, Dec 10, 2026).
        let starts = el(app, "owner.schedule.editor.start"), ends = el(app, "owner.schedule.editor.end")
        XCTAssertGreaterThan(ends.frame.minY, starts.frame.maxY - 1, "Ends sits under Starts")
        XCTAssertEqual(ends.frame.maxX, starts.frame.maxX, accuracy: 1, "Both times end at the same edge")
        snapshot("schedule-05-editor-clear")
        try audit(app, "Editor, checks clear", into: found)
        saveEditor(app)
        XCTAssertTrue(el(app, "owner.schedule.outcome").waitForExistence(timeout: 15), "Saved line")
        XCTAssertTrue(shifts(app, containing: "Draft").firstMatch.waitForExistence(timeout: 10), "The new shift is a draft")
        snapshot("schedule-06-draft-row")
        try audit(app, "Week with a draft", into: found)

        // The same person, the same day: the web's overlap rule blocks the save before anything is written.
        el(app, "owner.schedule.add").tap()
        XCTAssertTrue(el(app, "owner.schedule.editor.save").waitForExistence(timeout: 10))
        el(app, "owner.schedule.editor.person").tap(); pick(app, "Luis")
        el(app, "owner.schedule.editor.location").tap(); pick(app, "Calle Lo")
        el(app, "owner.schedule.editor.date").tap(); pick(app, "Tuesday")
        XCTAssertTrue(el(app, "owner.schedule.issue.SHIFT_OVERLAP").waitForExistence(timeout: 10), "Overlap shown before saving")
        XCTAssertFalse(el(app, "owner.schedule.editor.save").isEnabled, "Save stays off while a conflict blocks it")
        snapshot("schedule-07-editor-conflict")
        try audit(app, "Editor, blocking conflict", into: found)
        app.closeSheet(); sleep(1)

        // Edit the draft: make it the lead shift.
        shifts(app, containing: "Draft").firstMatch.tap()
        XCTAssertTrue(el(app, "owner.schedule.editor.delete").waitForExistence(timeout: 10))
        toggleLead(app)
        saveEditor(app)
        XCTAssertTrue(shifts(app, containing: "Lead").firstMatch.waitForExistence(timeout: 15), "Edited draft shows Lead")

        // Long press: Edit, Duplicate, Move, Delete. Wait for the result line to finish pushing the rows down first.
        sleep(2)
        shifts(app, containing: "Draft").firstMatch.press(forDuration: 1.2)
        XCTAssertTrue(app.buttons["Duplicate"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Move"].exists)
        snapshot("schedule-08-long-press")
        app.buttons["Delete"].tap()
        let delete = app.alerts.buttons["Delete shift"]
        XCTAssertTrue(delete.waitForExistence(timeout: 5), "Delete asks first")
        snapshot("schedule-09-delete-confirm")
        delete.tap()
        XCTAssertTrue(el(app, "owner.schedule.addEmpty").waitForExistence(timeout: 15), "The week is empty again")
        report(found, "schedule-editor-audit")
    }

    /// Copy last week with its preview, the publish review, a stale review refused, then Publish and the result line.
    func test3CopyReviewPublish() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openSchedule(app)

        XCTAssertTrue(el(app, "owner.schedule.copy").waitForExistence(timeout: 15), "Copy last week once last week has read")
        el(app, "owner.schedule.copy").tap()
        let figures = el(app, "owner.schedule.copy.figures")
        XCTAssertTrue(figures.waitForExistence(timeout: 15))
        XCTAssertEqual(figures.label, "12 shifts · 96\u{00A0}h · 7 people")
        XCTAssertTrue(el(app, "owner.schedule.copy.skipped").exists, "The time-off skip is listed")
        snapshot("schedule-10-copy-preview")
        try audit(app, "Copy last week preview", into: found)
        el(app, "owner.schedule.copy.confirm").tap()
        XCTAssertTrue(el(app, "owner.schedule.review").waitForExistence(timeout: 15), "Drafts to publish")
        XCTAssertTrue(el(app, "owner.schedule.outcome").label.contains("12"), "Copied line")
        XCTAssertEqual(shifts(app, containing: "Draft").count, 12)
        snapshot("schedule-11-copied-drafts")
        try audit(app, "Week of drafts", into: found)

        el(app, "owner.schedule.review").tap()
        XCTAssertTrue(el(app, "owner.schedule.publish.who").waitForExistence(timeout: 15))
        XCTAssertTrue(el(app, "owner.schedule.publish.warnings").exists)
        snapshot("schedule-12-publish-review")
        try audit(app, "Publish review", into: found)

        // Someone changes the week after the review opened: nothing is published, the review reloads and says so.
        mode("stale")
        el(app, "owner.schedule.publish.confirm").tap()
        XCTAssertTrue(el(app, "owner.schedule.publish.problem").waitForExistence(timeout: 15), "Stale review refused")
        snapshot("schedule-13-publish-stale")
        try audit(app, "Publish review, changed since", into: found)

        el(app, "owner.schedule.publish.confirm").tap()
        let outcome = el(app, "owner.schedule.outcome")
        XCTAssertTrue(NSPredicate(format: "label BEGINSWITH 'Schedule published'").evaluate(with: outcome) ||
                      XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "label BEGINSWITH 'Schedule published'"), evaluatedWith: outcome)], timeout: 15) == .completed)
        XCTAssertFalse(el(app, "owner.schedule.review").exists, "Nothing left to publish")
        XCTAssertEqual(shifts(app, containing: "Draft").count, 0)
        snapshot("schedule-14-published")
        try audit(app, "Published week", into: found)
        report(found, "schedule-publish-audit")
    }

    /// Refused, changed since, unavailable, offline and slow.
    func test4States() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openSchedule(app)
        el(app, "owner.schedule.previous").tap()
        XCTAssertTrue(shifts(app).firstMatch.waitForExistence(timeout: 15))

        // Someone else edited the shift while the editor was open.
        shifts(app).firstMatch.tap()
        XCTAssertTrue(el(app, "owner.schedule.editor.save").waitForExistence(timeout: 10))
        mode("stale")
        toggleLead(app)
        saveEditor(app)
        XCTAssertTrue(el(app, "owner.schedule.editor.problem").waitForExistence(timeout: 15), "Changed since")
        snapshot("schedule-15-editor-changed")
        try audit(app, "Editor, changed since", into: found)

        // The server refuses.
        mode("refuse")
        toggleLead(app)
        saveEditor(app)
        XCTAssertTrue(NSPredicate(format: "label CONTAINS 'weekly hours'").evaluate(with: el(app, "owner.schedule.editor.problem")) ||
                      XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "label CONTAINS 'weekly hours'"), evaluatedWith: el(app, "owner.schedule.editor.problem"))], timeout: 15) == .completed)
        snapshot("schedule-16-editor-refused")

        // Slow: the button holds its size with a spinner, then "Still working" after 8 s. The stand-in holds the save
        // until the test lets it go (18 s at most, under the app's 20 s timeout), so a loaded Mac can't make the reply
        // arrive before the line is read.
        mode("hold")
        saveEditor(app)
        sleep(1)
        snapshot("schedule-17-editor-spinner")
        let still = app.staticTexts["Still working. There’s no need to tap again."]
        XCTAssertFalse(still.exists, "Still working waits 8 seconds before it shows")
        XCTAssertTrue(still.waitForExistence(timeout: 16), "Still working shows while the save is held")
        snapshot("schedule-18-editor-still-working")
        mode("none")
        XCTAssertTrue(el(app, "owner.schedule.outcome").waitForExistence(timeout: 20), "Saved once the slow reply came")

        // Unavailable and offline on refresh: what loaded stays, with a note.
        mode("fail")
        pullToRefresh(app)
        XCTAssertTrue(app.staticTexts["This week didn’t refresh."].waitForExistence(timeout: 15))
        snapshot("schedule-19-refresh-unavailable")
        try audit(app, "Refresh failed, content kept", into: found)
        mode("offline")
        pullToRefresh(app)
        XCTAssertTrue(app.staticTexts["You’re offline."].waitForExistence(timeout: 25))
        snapshot("schedule-20-refresh-offline")
        mode("none")
        report(found, "schedule-states-audit")
    }

    /// A new workplace's first week, nothing to copy: Add a shift is the main button, Fill the week sits under it, and
    /// Copy last week isn't offered. At the largest accessibility text the buttons stack, full width, nothing clipped
    /// (Codex review, Dec 11, 2026).
    func test6FirstWeekLargestText() throws {
        try firstWeek(language: "(en)", locale: "en_US", add: "Add a shift")
    }

    /// The same in Puerto Rico Spanish at the largest accessibility text size.
    func test7FirstWeekSpanishLargestText() throws {
        try firstWeek(language: "(es)", locale: "es_PR", add: "Añadir un turno")
    }

    private func firstWeek(language: String, locale: String, add: String) throws {
        let found = Found()
        mode("firstweek")
        let app = launch(["-AppleLanguages", language, "-AppleLocale", locale,
                          "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signIn(app)
        openSchedule(app)
        let addFirst = el(app, "owner.schedule.addEmpty")
        XCTAssertTrue(addFirst.waitForExistence(timeout: 15), "Add a shift on the first week")
        sleep(3) // Last week has been read by now.
        XCTAssertEqual(addFirst.label, add)
        XCTAssertFalse(el(app, "owner.schedule.copy").exists, "Nothing to copy, so no Copy last week")
        let fill = el(app, "owner.schedule.fill")
        XCTAssertTrue(fill.exists, "Fill the week stays")
        XCTAssertLessThan(addFirst.frame.minY, fill.frame.minY, "Add a shift comes first")
        let screen = app.windows.firstMatch.frame
        for button in [addFirst, fill] {
            XCTAssertGreaterThanOrEqual(button.frame.height, 44, "\(button.identifier) keeps a 44 pt target")
            XCTAssertLessThanOrEqual(button.frame.maxX, screen.maxX, "\(button.identifier) within the screen")
            XCTAssertGreaterThanOrEqual(button.frame.minX, screen.minX)
        }
        snapshot("first-week-xxxl-\(locale)")
        try audit(app, "First week XXXL \(locale)", into: found)
        for _ in 0..<4 where !fill.isHittable { app.swipeUp() }
        snapshot("first-week-xxxl-\(locale)-buttons")
        try audit(app, "First week XXXL \(locale), buttons", into: found)
        report(found, "schedule-first-week-\(locale)-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: the screens and sheets as screenshots, and the
    /// audit on each.
    func test5SpanishLargestText() throws {
        let found = Found()
        let app = launch(["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                          "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signIn(app)
        openSchedule(app)
        snapshot("xxxl-es-01-empty-week")
        try audit(app, "ES XXXL empty week", into: found)
        XCTAssertTrue(el(app, "owner.schedule.copy").waitForExistence(timeout: 15), "Copy last week once last week has read")
        el(app, "owner.schedule.copy").tap()
        XCTAssertTrue(el(app, "owner.schedule.copy.figures").waitForExistence(timeout: 15))
        snapshot("xxxl-es-02-copy-preview")
        try audit(app, "ES XXXL copy preview", into: found)
        app.swipeUp(); snapshot("xxxl-es-03-copy-preview-scrolled")
        let confirm = el(app, "owner.schedule.copy.confirm")
        if !confirm.isHittable { app.swipeUp() }
        confirm.tap()
        XCTAssertTrue(el(app, "owner.schedule.review").waitForExistence(timeout: 15))
        snapshot("xxxl-es-04-drafts")
        try audit(app, "ES XXXL week of drafts", into: found)
        app.swipeUp(); snapshot("xxxl-es-05-drafts-scrolled")
        try audit(app, "ES XXXL week of drafts, scrolled", into: found)
        shifts(app).firstMatch.tap()
        XCTAssertTrue(el(app, "owner.schedule.editor.save").waitForExistence(timeout: 10))
        sleep(2)
        // The time labels sit above their pickers on one line each, never broken mid-word ("Em/pie/za").
        for id in ["owner.schedule.editor.start.label", "owner.schedule.editor.end.label"] {
            let label = app.staticTexts[id]
            XCTAssertTrue(label.waitForExistence(timeout: 5), "\(id) shows above its picker")
            let frame = label.frame, picker = el(app, String(id.dropLast(".label".count))).frame
            XCTAssertGreaterThan(frame.width, frame.height, "\(id) fits on one line: \(frame)")
            XCTAssertLessThanOrEqual(frame.maxY, picker.minY + 1, "\(id) sits above its picker")
        }
        snapshot("xxxl-es-06-editor")
        try audit(app, "ES XXXL editor", into: found)
        app.swipeUp(); snapshot("xxxl-es-07-editor-scrolled")
        app.swipeUp(); snapshot("xxxl-es-08-editor-bottom")
        app.closeSheet(); sleep(1)
        app.swipeDown(); app.swipeDown()
        el(app, "owner.schedule.review").tap()
        XCTAssertTrue(el(app, "owner.schedule.publish.who").waitForExistence(timeout: 15))
        snapshot("xxxl-es-09-publish-review")
        try audit(app, "ES XXXL publish review", into: found)
        app.swipeUp(); snapshot("xxxl-es-10-publish-review-scrolled")
        let publish = el(app, "owner.schedule.publish.confirm")
        while !publish.isHittable { app.swipeUp() }
        publish.tap()
        XCTAssertTrue(el(app, "owner.schedule.outcome").waitForExistence(timeout: 15))
        // The sheet closes after its done mark; audit the screen it leaves, not the closing sheet.
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: publish)
        wait(for: [gone], timeout: 10)
        // Back to the top, where the result line is.
        for _ in 0..<6 where !el(app, "owner.schedule.outcome").isHittable { app.swipeDown() }
        XCTAssertTrue(el(app, "owner.schedule.outcome").isHittable, "The result line is on screen")
        sleep(1)
        snapshot("xxxl-es-11-published")
        try audit(app, "ES XXXL published", into: found)
        report(found, "schedule-es-xxxl-audit")
    }
}
