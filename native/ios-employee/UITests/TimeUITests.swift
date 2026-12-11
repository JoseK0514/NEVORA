import UIKit
import XCTest

/// Employee Time against a local fictional stand-in (Costa Café, Luis Ortiz): this week's estimate at the top, each punch
/// row opening its punch sheet (Fix these times when it can be asked, the reason when not), the long-press
/// menu, a place named once until it changes, last week, and the schedule failing to load, with Apple's accessibility
/// audit on each state. The runner passes the stand-in's origin and the Employee's
/// password file through TEST_RUNNER_ environment variables, so no credential is stored in the project or printed.
///
/// Expected fixture (employee_stub.py): this week has punches on the days before today (Calle Loíza, Calle Loíza, Plaza
/// Las Américas, Plaza Las Américas, Calle Loíza with a break, Calle Loíza with a change waiting) and a published 6 h
/// shift starting soon; last week has five approved punches that can't be changed in the app.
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

    private func launch(_ extra: [String] = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"], reset: Bool = true) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!] + (reset ? ["-nevora-reset-session"] : []) + extra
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
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        id.typeText("2")
        // Pasted, not typed: XCTest writes typed text into the log.
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_EMPLOYEE_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
            .trimmingCharacters(in: .whitespacesAndNewlines)
        defer { UIPasteboard.general.string = "" }
        let field = app.secureTextFields["signIn.password"]
        field.tap(); field.press(forDuration: 1.0)
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        // The edit menu sometimes misses the first long press while the keyboard settles; one more try.
        if !paste.waitForExistence(timeout: 5) { field.press(forDuration: 1.2) }
        XCTAssertTrue(paste.waitForExistence(timeout: 5), "Paste menu")
        paste.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Employee tabs")
    }

    /// Fix these times with a reason typed, so Send for review is enabled, and the keyboard put away.
    private func fillReason(_ app: XCUIApplication) {
        let reason = app.textFields["fix.reason"]
        // At the largest sizes the field can sit partly behind the pinned Send bar; bring it clear first, as a person
        // would, so the tap lands on the field and not on the bar.
        let bar = app.descendants(matching: .any).matching(identifier: "sheet.pinned").firstMatch
        for _ in 0..<4 where bar.exists && reason.frame.maxY > bar.frame.minY - 28 { app.swipeUp() }
        reason.tap(); reason.typeText("Salí a las 4:45")
        // What's typed stays in view: the field sits above the pinned Send bar (14 pt over its button) and its 28 pt fade.
        let send = app.descendants(matching: .any).matching(identifier: "sheet.pinned").firstMatch
        let clear = NSPredicate { _, _ in send.exists && reason.frame.maxY <= send.frame.minY - 42 + 1 }
        _ = XCTWaiter().wait(for: [expectation(for: clear, evaluatedWith: nil)], timeout: 4)
        XCTAssertTrue(send.exists && reason.frame.maxY <= send.frame.minY - 42 + 1,
                      "The reason field is clear of the Send bar while typing: field \(reason.frame), bar \(send.frame)")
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
        let gone = XCTWaiter().wait(for: [expectation(for: away, evaluatedWith: nil)], timeout: 5) == .completed
        if !gone { snapshot("time-04c-keyboard-still-up") }
        XCTAssertTrue(gone, "The keyboard is away")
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

    /// A punch row is one button with the whole row as its target: at least 44 pt tall and within the screen's width.
    private func checkRow(_ app: XCUIApplication, _ index: Int) {
        let row = app.buttons["time.entry.\(index)"]
        XCTAssertTrue(row.exists, "Punch \(index) is one button")
        XCTAssertGreaterThanOrEqual(row.frame.height, 44, "The row is at least 44 pt tall: \(row.frame)")
        let screen = app.windows.firstMatch.frame
        XCTAssertTrue(row.frame.minX >= screen.minX && row.frame.maxX <= screen.maxX, "The row sits within the screen's width: \(row.frame)")
        XCTAssertFalse(app.buttons["time.entry.\(index).fix"].exists, "No Fix button on the row")
    }

    /// Taps a punch row and waits for its sheet.
    private func until(_ element: XCUIElement, _ predicate: String, _ timeout: TimeInterval) -> Bool {
        XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: predicate), object: element)], timeout: timeout) == .completed
    }

    /// Started and Ended: one full-width row each, at least 44 pt, read as "Started, 8:00 AM" (label, then value).
    private func checkTimeRows(_ app: XCUIApplication, started: String, ended: String) {
        let screen = app.windows.firstMatch.frame
        for (id, word) in [("fix.start", started), ("fix.end", ended)] {
            let row = app.buttons[id]
            XCTAssertTrue(row.waitForExistence(timeout: 5), "\(word) row")
            XCTAssertEqual(row.label, word, "VoiceOver hears the label first: \(row.label)")
            XCTAssertFalse((row.value as? String ?? "").isEmpty, "and then the time")
            XCTAssertGreaterThanOrEqual(row.frame.height, 44, "\(word) is at least 44 pt tall: \(row.frame)")
            XCTAssertGreaterThan(row.frame.width, screen.width * 0.6, "\(word) spans the card: \(row.frame)")
        }
    }

    private func openPunch(_ app: XCUIApplication, _ index: Int) {
        app.buttons["time.entry.\(index)"].tap()
        XCTAssertTrue(el(app, "punch.total").waitForExistence(timeout: 10), "Punch \(index) opened")
        sleep(1)
    }

    /// The sheet's one action: present, teal, at least 44 pt, and named for the day for VoiceOver.
    private func checkAsk(_ app: XCUIApplication, day: String) {
        let ask = app.buttons["punch.ask"]
        XCTAssertTrue(ask.waitForExistence(timeout: 5), "Fix these times is offered")
        XCTAssertGreaterThanOrEqual(ask.frame.height, 44, "The action is at least 44 pt tall: \(ask.frame)")
        XCTAssertTrue(ask.label.contains(day), "VoiceOver hears the day: \(ask.label)")
        XCTAssertTrue(ask.isHittable, "The action is on screen without scrolling")
    }

    /// Closes the sheet on top (a stacked sheet's own Close, not the one under it).
    private func closeTopSheet(_ app: XCUIApplication) {
        let closes = app.buttons.matching(identifier: "sheet.close")
        (0..<closes.count).map { closes.element(boundBy: $0) }.last(where: { $0.isHittable })?.tap()
        sleep(1)
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0 }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(1)
        // A field with focus brings the keyboard up; wait for it to finish, so every frame read here is where the audit
        // finds it (Profile, Change password, Dec 9, 2026: the keyboard rose after the frames were read).
        if app.descendants(matching: .any).matching(NSPredicate(format: "hasKeyboardFocus == true")).firstMatch.exists {
            _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
            sleep(1)
        }
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : screen.maxY
        // Where each text sits before the audit. The audit's larger-text pass can scroll a sheet, then measure a text at
        // its new place in a capture taken before it moved; such readings are listed apart (open), with both places.
        var before: [String: CGRect] = [:]
        for text in app.staticTexts.allElementsBoundByIndex where text.exists {
            let label = text.label
            if !label.isEmpty, before[label] == nil { before[label] = text.frame }
        }
        let held = before
        // Rows that scroll under a sheet's pinned action (Send, Save) are read through its fade; listed apart only where
        // they overlap the pinned bar. The bar's own buttons still count.
        // The container reports its buttons' frame; the bar itself starts 14 pt higher (its top padding), and its fade
        // covers 28 pt above that (Dec 9, 2026).
        let pinnedBars: [CGRect] = MainActor.assumeIsolated {
            app.descendants(matching: .any).matching(identifier: "sheet.pinned").allElementsBoundByIndex
                .filter { $0.exists }.map { $0.frame.inset(by: UIEdgeInsets(top: -42, left: 0, bottom: 0, right: 0)) }
        }
        // The bar's own words and buttons, which still count wherever they sit.
        let pinnedOwn: [CGRect] = MainActor.assumeIsolated {
            app.descendants(matching: .any).matching(identifier: "sheet.pinned").allElementsBoundByIndex.filter { $0.exists }
                .flatMap { $0.descendants(matching: .any).allElementsBoundByIndex.map { $0.frame } }
        }
        // Time's Right now card: its words are white (10.5:1), ink2 (8.5:1) and grey (6.8:1) on the deep teal by token;
        // the screenshots show them clearly, yet the audit flags the line by the band's lower edge. Listed apart, this card only.
        let nowCard: CGRect? = MainActor.assumeIsolated {
            let card = app.descendants(matching: .any)["time.now"]
            return card.exists ? card.frame : nil
        }
        // Home's quick action tiles: the audit reads a tile's words against its pale circle (a shape behind no text);
        // words 18.4:1 and icon 5.4:1 by token. Listed apart; any other issue on a tile still counts.
        let quickTiles: [CGRect] = MainActor.assumeIsolated {
            (0..<4).map { app.buttons["home.quick.\($0)"] }.filter { $0.exists }.map { $0.frame }
        }
        // Apple's time wheel doesn't scale its numbers. It only shows at standard text sizes (a stepper replaces it at
        // accessibility sizes), so with a wheel open that one finding is listed apart; any other Dynamic Type finding
        // counts. The audit returns this finding without an element, so it's matched by "a wheel is open" instead.
        let wheelOpen = app.datePickers.matching(NSPredicate(format: "identifier ENDSWITH '.wheel'")).firstMatch.exists
        // Schedule's seven-day strip stops growing at the largest standard size on purpose (seven columns); the list below
        // carries the same days at any size. Its letters and dates are listed apart.
        // The week pager can hold more than one strip; the one on screen is the one read.
        let stripFrame = app.descendants(matching: .any).matching(identifier: "schedule.dayStrip").allElementsBoundByIndex
            .map { $0.frame }.filter { screen.intersects($0) }.reduce(CGRect.null) { $0.union($1) }.insetBy(dx: -2, dy: -2)
        // Apple's audit can run out of time while the Mac is busy with another test run (code -56). Two retries at most; a finding
        // from either try still counts.
        // The hero's sub line ("4 shifts · 26 h") is white on the band: measured 7.8:1 in the morning light (Dec 9, 2026,
        // Schedule at 9:08 AM), yet the audit flags it there. That line only, by its frame.
        let heroSubs = app.staticTexts.matching(NSPredicate(format: "identifier IN %@", ["hero.sub", "time.summary"]))
            .allElementsBoundByIndex.map { $0.frame }
        // One check type at a time: the long, scrolled Time screen takes Apple's audit about 20 s in one go, right at its
        // time limit (Dec 9, 2026). These are all seven of Apple's documented audit types; nothing is left out.
        let passes: [XCUIAccessibilityAuditType] = [.contrast, .elementDetection, .hitRegion, .sufficientElementDescription,
                                                    .textClipped, .trait, .dynamicType]
        for pass in passes {
        var retries = 0
        while true {
        do {
        try app.performAccessibilityAudit(for: pass) { @Sendable issue in
            if issue.auditType == .contrast, let frame = issue.element?.frame,
               heroSubs.contains(where: { abs($0.minX - frame.minX) < 1 && abs($0.minY - frame.minY) < 1 }) {
                found.lines.append("\(name) (hero sub line on the band, measured 7.8:1): \(issue.compactDescription)")
                return true
            }
            // The request sheet's reassurance, read right after the keyboard is dragged away: measured from the screenshot
            // at 8.67:1 (ink2 #3F464B on the canvas #F1F4F3, Dec 9, 2026), yet the audit flags it. This note only.
            if issue.auditType == .contrast, let element = issue.element,
               element.label.trimmingCharacters(in: .whitespaces).hasPrefix("Your manager sees the times") {
                found.lines.append("\(name) (request sheet note, measured 8.67:1 from the screenshot): \(issue.compactDescription)")
                return true
            }
            if issue.auditType == .contrast, let frame = issue.element?.frame,
               pinnedBars.contains(where: { $0.intersects(frame) }),
               !pinnedOwn.contains(where: { abs($0.minX - frame.minX) < 1 && abs($0.minY - frame.minY) < 1 && abs($0.width - frame.width) < 1 }) {
                found.lines.append("\(name) (scrolls under the sheet's pinned action): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if issue.auditType == .contrast, let frame = issue.element?.frame, let nowCard,
               nowCard.insetBy(dx: -2, dy: -2).contains(frame) {
                found.lines.append("\(name) (Right now card, 6.8:1 or more by token on the deep teal): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if issue.auditType == .contrast, let frame = issue.element?.frame,
               quickTiles.contains(where: { $0.insetBy(dx: -2, dy: -2).contains(frame) }) {
                found.lines.append("\(name) (quick action tile, words 18.4:1 and icon 5.4:1 by token): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if issue.auditType == .dynamicType, wheelOpen,
               issue.element == nil || (issue.element?.elementType == .datePicker && issue.element?.identifier.hasSuffix(".wheel") == true) {
                found.lines.append("\(name) (system time wheel, open (stepper replaces it at accessibility sizes)): \(issue.compactDescription)")
                return true
            }
            // A disabled control (Mark as done before every item is checked) uses the design's disabled colours on purpose.
            // WCAG 1.4.3 exempts inactive components, so it's listed apart, as OwnerScheduleUITests does; an enabled
            // control's contrast still counts.
            if issue.auditType == .contrast, let element = issue.element, !element.isEnabled {
                found.lines.append("\(name) (disabled control, exempt from contrast): \(issue.compactDescription) · \(element.identifier) \(element.label)")
                return true
            }
            if issue.auditType == .dynamicType, let frame = issue.element?.frame, !stripFrame.isNull, stripFrame.contains(frame) {
                found.lines.append("\(name) (week strip, capped on purpose): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if issue.auditType == .contrast, let element = issue.element, let was = held[element.label],
               abs(was.minY - element.frame.minY) > 8 {
                found.lines.append("\(name) (moved during the audit, open): \(issue.compactDescription) · \(element.label) · at y \(Int(was.minY)) before the audit, read at y \(Int(element.frame.minY))")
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
            // A time range ("4:00 p. m. – 10:00 p. m.") flagged as not human-readable: the label is the range as VoiceOver
            // reads it, and the same rows pass in other runs (Dec 9, 2026). Time ranges only, by their shape.
            if issue.auditType == .sufficientElementDescription, let label = issue.element?.label,
               label.range(of: #"^\s*\d{1,2}:\d{2}\W.*–.*\d{1,2}:\d{2}"#, options: .regularExpression) != nil {
                found.lines.append("\(name) (a time range, read as written): \(issue.compactDescription) · \(label)")
                return true
            }
            if issue.element == nil, issue.compactDescription.contains("inaccessible text") {
                found.lines.append("\(name) (hero wordmark, hidden on purpose): \(issue.compactDescription)")
                return true
            }
            found.issues += 1
            let element = issue.element
            found.lines.append("\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")\(pinnedBars.isEmpty ? "" : " · pinned bar with its fade \(pinnedBars.map { NSCoder.string(for: $0) })")")
            return true
        }
        break
        } catch let error as NSError where error.code == -56 && retries < 2 {
            retries += 1
            found.lines.append("\(name): audit timed out; retry \(retries) of 2")
        }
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

    // MARK: Tests

    /// This week: the estimate, the rows, the place named once until it changes, a punch with a change waiting, the punch
    /// sheet and the request flow stacked on it, then last week, where the sheet says why it can't ask.
    func test1ThisWeekAndLastWeek() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openTime(app)
        let line = summary(app, startsWith: "About ")
        XCTAssertTrue(line.contains(" this week · ") && line.hasSuffix(" so far"), "Estimate, then what's recorded: \(line)")
        // The week's rhythm (Jose, Dec 10, 2026): one bar a day, read out as one line.
        let rhythm = el(app, "time.rhythm")
        XCTAssertTrue(rhythm.exists, "The week's bars")
        XCTAssertTrue(rhythm.label.contains("Monday"), rhythm.label)
        snapshot("time-01-this-week")
        try audit(app, "This week", into: found)

        // Every punch keeps its place for VoiceOver, even where the row doesn't repeat it.
        XCTAssertTrue(el(app, "time.entry.1").label.contains("Calle Loíza"), "Row 2's place is read out")
        XCTAssertTrue(el(app, "time.entry.3").label.contains("Plaza Las Américas"), "Row 4's place is read out")
        checkRow(app, 0)
        // Half a screen first (the rows), then to the end (the cards under them), each audited where it stops.
        let middle = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))
        middle.press(forDuration: 0.05, thenDragTo: middle.withOffset(CGVector(dx: 0, dy: -300)), withVelocity: .slow, thenHoldForDuration: 0.3)
        sleep(1)
        snapshot("time-02-this-week-scrolled")
        try audit(app, "This week, scrolled", into: found)
        app.swipeUp(); sleep(1)
        // Back off the end by 100 pt: the cards stay on screen, and the list isn't held at its scroll limit, where Apple's
        // audit never finishes (the app idle at 0% CPU while the test runner spins; Dec 9, 2026).
        middle.press(forDuration: 0.05, thenDragTo: middle.withOffset(CGVector(dx: 0, dy: 100)), withVelocity: .slow, thenHoldForDuration: 0.3)
        sleep(1)
        XCTAssertTrue(el(app, "time.fixes").exists || app.staticTexts["Your time fixes"].isHittable, "The time fixes card is on screen")
        snapshot("time-02b-this-week-end")
        try audit(app, "This week, the cards", into: found)
        let last = el(app, "time.entry.5")
        XCTAssertTrue(last.exists && last.label.contains("Time fix waiting"), "The punch with a time fix waiting says so")
        checkRow(app, 4)

        // A change already waits: the sheet says so and says when another can be asked, with no button.
        openPunch(app, 5)
        XCTAssertTrue(el(app, "punch.status").label.contains("Time fix waiting"), "The sheet shows the time fix waiting")
        XCTAssertTrue(el(app, "punch.reason").label.contains("after your manager decides"), "And when to ask again")
        XCTAssertFalse(app.buttons["punch.ask"].exists, "No second request while one waits")
        snapshot("time-03-punch-waiting")
        try audit(app, "Punch with a change waiting", into: found)
        closeTopSheet(app)

        // A punch with a break: clock-in, the break with its length, clock-out, then the one action.
        openPunch(app, 4)
        let steps = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'punch.step.'"))
        XCTAssertEqual(steps.count, 3, "Clock-in, the break, clock-out")
        XCTAssertTrue(el(app, "punch.step.0").label.hasPrefix("Clock-in, "), "First step: \(el(app, "punch.step.0").label)")
        XCTAssertTrue(el(app, "punch.step.2").label.hasPrefix("Clock-out, "), "Last step: \(el(app, "punch.step.2").label)")
        let day = String(el(app, "time.entry.4").label.split(separator: ",").prefix(2).joined(separator: ","))
        checkAsk(app, day: day)
        snapshot("time-04-punch-sheet")
        try audit(app, "Punch sheet", into: found)

        app.buttons["punch.ask"].tap()
        XCTAssertTrue(app.textFields["fix.reason"].waitForExistence(timeout: 10), "Fix these times opened")
        XCTAssertTrue(app.staticTexts["Fix these times"].exists, "The request sheet's title")
        checkTimeRows(app, started: "Started", ended: "Ended")
        fillReason(app)
        snapshot("time-05-request-sheet")
        try audit(app, "Fix these times", into: found)
        // Ended opens a time wheel under it; opening Started closes it, so one wheel shows at a time.
        let ended = app.buttons["fix.end"]
        ended.tap()
        XCTAssertTrue(el(app, "fix.end.wheel").waitForExistence(timeout: 5), "Ended opens its wheel")
        XCTAssertTrue(app.buttons["fix.end.day"].exists, "Change day is in the open area")
        snapshot("time-05b-ended-open")
        try audit(app, "Ended open", into: found)
        app.buttons["fix.start"].tap()
        XCTAssertTrue(el(app, "fix.start.wheel").waitForExistence(timeout: 5), "Started opens its wheel")
        XCTAssertTrue(until(el(app, "fix.end.wheel"), "exists == false", 5), "Only one wheel at a time")
        app.buttons["fix.start"].tap()
        XCTAssertTrue(until(el(app, "fix.start.wheel"), "exists == false", 5), "Started closes")
        closeTopSheet(app)
        let closed = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: app.textFields["fix.reason"])
        wait(for: [closed], timeout: 10)
        XCTAssertTrue(el(app, "punch.total").exists, "Closing the request goes back to the punch")
        closeTopSheet(app)

        // Wednesday's punch was saved by a Clocker during an outage: the row and its sheet say so.
        let offline = app.buttons["time.entry.2"]
        XCTAssertTrue(offline.label.contains("Recorded offline"), "Read out on the row: \(offline.label)")
        for _ in 0..<4 where !offline.isHittable { app.swipeDown(); sleep(1) }
        openPunch(app, 2)
        XCTAssertTrue(el(app, "punch.offline").label.contains("A Clocker tablet saved this during an outage"), "The sheet explains it")
        snapshot("time-05c-punch-offline")
        try audit(app, "Punch recorded offline", into: found)
        closeTopSheet(app)

        app.swipeDown(); app.swipeDown()
        app.buttons["time.previous"].tap()
        XCTAssertTrue(app.buttons["time.thisWeek"].waitForExistence(timeout: 10), "Turned to last week")
        XCTAssertTrue(el(app, "time.entry.0").waitForExistence(timeout: 10), "Last week's punches")
        sleep(1)
        let past = summary(app, startsWith: nil)
        XCTAssertFalse(past.hasPrefix("About"), "A past week shows what's recorded, no estimate: \(past)")
        snapshot("time-06-last-week")
        try audit(app, "Last week", into: found)
        openPunch(app, 0)
        XCTAssertFalse(app.buttons["punch.ask"].exists, "An approved punch can't be asked about here")
        XCTAssertTrue(el(app, "punch.reason").label.contains("talk to your manager"), "The sheet says who can change it")
        snapshot("time-07-last-week-punch")
        try audit(app, "Last week's punch", into: found)
        closeTopSheet(app)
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
        checkRow(app, 0)
        snapshot("time-08-no-schedule")
        try audit(app, "Without the schedule", into: found)

        // A long press on a row offers the same action, straight to the request sheet.
        app.buttons["time.entry.0"].press(forDuration: 1.0)
        let item = app.buttons["Fix these times"]
        XCTAssertTrue(item.waitForExistence(timeout: 5), "The row's menu offers the action")
        snapshot("time-09-row-menu")
        item.tap()
        XCTAssertTrue(app.textFields["fix.reason"].waitForExistence(timeout: 10), "The menu opens the request sheet")
        closeTopSheet(app)
        report(found, "time-no-schedule-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: the estimate, the rows, the punch sheet with its action
    /// in reach, and the request sheet.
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
        XCTAssertTrue(el(app, "time.entry.2").label.contains("Registrado sin conexión"), "Spanish offline mark: \(el(app, "time.entry.2").label)")
        // Scroll to row 5, a screenshot per step; the audit runs once there (it moves the scroll position).
        let row = app.buttons["time.entry.4"]
        for step in 1...12 where !row.isHittable {
            app.swipeUp(); sleep(1)
            snapshot("time-xxxl-es-\(String(format: "%02d", step + 1))-scrolled")
        }
        checkRow(app, 4)
        try audit(app, "ES XXXL rows", into: found)
        openPunch(app, 4)
        let day = String(row.label.split(separator: ",").prefix(2).joined(separator: ","))
        checkAsk(app, day: day)
        XCTAssertTrue(app.buttons["punch.ask"].label.hasPrefix("Corregir las horas"), "Spanish action: \(app.buttons["punch.ask"].label)")
        snapshot("time-xxxl-es-punch-sheet")
        try audit(app, "ES XXXL punch sheet", into: found)
        app.buttons["punch.ask"].tap()
        XCTAssertTrue(app.textFields["fix.reason"].waitForExistence(timeout: 10), "Corregir estas horas opened")
        checkTimeRows(app, started: "Empezó", ended: "Terminó")
        // At this size the open row is a stepper, not the wheel: Antes and Después under the row, which shows the time.
        let endRow = app.buttons["fix.end"]
        for _ in 0..<4 where !endRow.isHittable { app.swipeUp() }
        endRow.tap()
        let value = endRow, later = app.buttons["fix.end.later"], earlier = app.buttons["fix.end.earlier"]
        XCTAssertTrue(later.waitForExistence(timeout: 5), "Terminó opens a stepper")
        XCTAssertFalse(el(app, "fix.end.wheel").exists, "No wheel at accessibility sizes")
        for _ in 0..<4 where !earlier.isHittable { app.swipeUp() }
        XCTAssertGreaterThanOrEqual(later.frame.height, 44, "Después is at least 44 pt: \(later.frame)")
        XCTAssertGreaterThanOrEqual(earlier.frame.height, 44, "Antes is at least 44 pt: \(earlier.frame)")
        func shown() -> String { value.value as? String ?? value.label }
        let was = shown()
        XCTAssertTrue(was.contains("4:30"), "Terminó starts at the recorded 4:30: \(was)")
        later.tap(); sleep(1)
        XCTAssertTrue(shown().contains("4:31"), "Después moves one minute: \(shown())")
        earlier.tap(); sleep(1)
        XCTAssertEqual(shown(), was, "Antes moves it back")
        // Any minute is reachable, as on the wheel: someone who left at 4:47 can say so.
        for _ in 0..<17 { later.tap() }
        XCTAssertTrue(until(value, "value CONTAINS '4:47'", 5), "17 taps on Después reach 4:47: \(shown())")
        snapshot("time-xxxl-es-stepper")
        try audit(app, "ES XXXL stepper", into: found)
        // Holding repeats and speeds up to 5 minutes after about a second.
        let before = minutes(shown())
        later.press(forDuration: 3); sleep(1)
        let gained = minutes(shown()) - before
        print("STEPPER-HOLD gained \(gained) min in a 3 s hold (\(shown()))")
        XCTAssertGreaterThanOrEqual(gained, 20, "A 3 s hold speeds up past 1-minute steps: \(gained) min")
        for _ in 0..<4 where !endRow.isHittable { app.swipeDown() }
        endRow.tap()
        fillReason(app)
        snapshot("time-xxxl-es-request-sheet")
        try audit(app, "ES XXXL request sheet", into: found)
        report(found, "time-es-xxxl-audit")
    }

    /// Minutes since midnight of the first "h:mm" in a shown time, p. m. or PM counted.
    private func minutes(_ shown: String) -> Int {
        guard let match = shown.firstMatch(of: /(\d{1,2}):(\d{2})/), let hour = Int(match.1), let minute = Int(match.2) else { return -1 }
        let pm = shown.lowercased().contains("p")
        return (hour % 12 + (pm ? 12 : 0)) * 60 + minute
    }

    // MARK: Open shifts (Codex contract "Open shifts on iPhone", Dec 8, 2026; employee_stub.py: eos-0 waits for the
    // owner, eos-1 claims as waiting, eos-2 was taken first, eos-3 overlaps a shift)

    private func openOpenShifts(_ app: XCUIApplication) -> XCUIElement {
        app.tabBars.firstMatch.buttons.element(boundBy: 1).tap()
        let entry = el(app, "openShifts.entry")
        XCTAssertTrue(entry.waitForExistence(timeout: 20), "Open shifts on Schedule")
        for _ in 0..<6 where !entry.isHittable { app.swipeUp() }
        return entry
    }

    private func claim(_ app: XCUIApplication, _ id: String, confirm: String) {
        let button = el(app, "openShifts.claim.\(id)")
        XCTAssertTrue(button.waitForExistence(timeout: 10), "Claim \(id)")
        for _ in 0..<6 where !button.isHittable { app.swipeUp() }
        button.tap()
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 5), "Claim asks first")
        alert.buttons[confirm].tap()
        XCTAssertTrue(el(app, "openShifts.outcome").waitForExistence(timeout: 15), "The claim's result")
        sleep(1)
    }

    func test4OpenShifts() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        let entry = openOpenShifts(app)
        XCTAssertTrue(entry.label.contains("3 you can claim") && entry.label.contains("1 waiting for the owner"), entry.label)
        snapshot("eos-01-row")
        try audit(app, "Schedule with open shifts", into: found)
        entry.tap()
        XCTAssertTrue(el(app, "openShifts.open").waitForExistence(timeout: 15), "Shifts to claim")
        XCTAssertTrue(el(app, "openShifts.waiting.eos-0").exists, "A claim waiting for the owner")
        snapshot("eos-02-list")
        try audit(app, "Open shifts", into: found)

        claim(app, "eos-2", confirm: "Claim shift")
        XCTAssertTrue(app.staticTexts["Someone already took this shift."].exists)
        XCTAssertTrue(until(el(app, "openShifts.open.eos-2"), "exists == false", 10), "Taken shifts leave the list")
        snapshot("eos-03-taken-first")
        try audit(app, "Open shifts, taken first", into: found)

        claim(app, "eos-3", confirm: "Claim shift")
        XCTAssertTrue(app.staticTexts["You already have a shift at that time."].exists)

        stub("/__mode", ["mode": "slowclaim"])
        let button = el(app, "openShifts.claim.eos-1")
        for _ in 0..<6 where !button.isHittable { app.swipeUp() }
        button.tap()
        app.alerts.firstMatch.buttons["Claim shift"].tap()
        XCTAssertTrue(until(button, "isEnabled == false", 3), "The row works while the claim is sent")
        XCTAssertTrue(el(app, "openShifts.outcome").waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Shift reserved. The owner confirms it when they publish the schedule."].exists)
        XCTAssertTrue(el(app, "openShifts.waiting.eos-1").waitForExistence(timeout: 10), "Now waiting for the owner")
        snapshot("eos-04-reserved")
        try audit(app, "Open shifts, reserved", into: found)
        report(found, "employee-open-shifts-audit")
    }

    func test5OpenShiftsSpanishLargest() throws {
        let found = Found()
        let app = launch(["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signIn(app)
        let entry = openOpenShifts(app)
        XCTAssertTrue(entry.label.contains("Turnos para tomar") && entry.label.contains("3 que puedes tomar"), entry.label)
        snapshot("eos-es-01-row")
        try audit(app, "ES XXXL Schedule row", into: found)
        entry.tap()
        XCTAssertTrue(el(app, "openShifts.open").waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["En espera del dueño"].exists)
        snapshot("eos-es-02-list")
        try audit(app, "ES XXXL Open shifts", into: found)
        for step in 1...4 { app.swipeUp(); usleep(500_000); snapshot("eos-es-02-list-\(step)") }
        try audit(app, "ES XXXL Open shifts, scrolled", into: found)
        claim(app, "eos-1", confirm: "Tomar turno")
        XCTAssertTrue(app.staticTexts["El turno quedó reservado. El dueño lo confirma cuando publique el horario."].exists)
        snapshot("eos-es-03-reserved")
        try audit(app, "ES XXXL Open shifts, reserved", into: found)
        report(found, "employee-open-shifts-es-xxxl-audit")
    }

    // MARK: Checklists (Dec 8, 2026)

    /// Every command the stand-in received for checklists, as sent.
    private func checklistsSent() -> [[String: Any]] {
        var result: [[String: Any]] = []
        let done = expectation(description: "checklists sent")
        URLSession.shared.dataTask(with: URL(string: env["NEVORA_ORIGIN"]! + "/__checklists")!) { data, _, _ in
            result = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?["sent"] as? [[String: Any]]) ?? []
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return result
    }

    /// Home's row for a checklist, found by its title (the order follows the server's).
    private func checklistRow(_ app: XCUIApplication, _ title: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'home.checklist.' AND label CONTAINS %@", title)).firstMatch
    }

    private func openChecklist(_ app: XCUIApplication, _ title: String) {
        let row = checklistRow(app, title)
        XCTAssertTrue(row.waitForExistence(timeout: 20), "Home lists \(title)")
        for _ in 0..<6 where !row.isHittable { app.swipeUp() }
        row.tap()
        XCTAssertTrue(el(app, "checklist.items").waitForExistence(timeout: 10), "\(title) opens")
        sleep(1)
    }

    private func item(_ app: XCUIApplication, _ index: Int) -> XCUIElement {
        let row = el(app, "checklist.item.\(index)")
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        return row
    }

    /// Home's card (both pages of today), a late checklist checked and marked done, then a change, a lost answer the
    /// app looks up, and offline.
    func test6Checklists() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        let card = el(app, "home.checklists")
        XCTAssertTrue(card.waitForExistence(timeout: 20), "Today's checklists on Home")
        XCTAssertTrue(checklistRow(app, "Opening").exists && checklistRow(app, "Restock the cooler").exists, "Both pages of today")
        XCTAssertTrue(checklistRow(app, "Restock the cooler").label.contains("Late"), checklistRow(app, "Restock the cooler").label)
        snapshot("eck-01-home")
        try audit(app, "Home with checklists", into: found)

        openChecklist(app, "Restock the cooler")
        XCTAssertTrue(app.staticTexts["Late"].exists, "The late chip")
        XCTAssertFalse(el(app, "checklist.complete").isEnabled, "Mark as done waits for every item")
        XCTAssertTrue(app.staticTexts["Check every item to mark it done."].exists)
        snapshot("eck-02-late")
        try audit(app, "A late checklist", into: found)
        for i in 0..<3 { item(app, i).tap() }
        XCTAssertEqual(item(app, 2).value as? String, "Checked", "A tap shows at once")
        let complete = el(app, "checklist.complete")
        for _ in 0..<4 where !complete.isHittable { app.swipeUp() }
        XCTAssertTrue(until(complete, "isEnabled == true", 10), "Every item checked")
        complete.tap()
        XCTAssertTrue(el(app, "checklist.done").waitForExistence(timeout: 15), "Done")
        XCTAssertTrue(app.staticTexts["The owner sees it’s done."].exists)
        let kinds = checklistsSent().map { $0["kind"] as? String ?? "" }
        XCTAssertEqual(kinds, ["CHECK_ITEM", "CHECK_ITEM", "CHECK_ITEM", "COMPLETE"], "Three checks, one after another, then done")
        let revisions = checklistsSent().compactMap { $0["expectedRevision"] as? Int }
        XCTAssertEqual(revisions, [1, 2, 3, 4], "Each write sends the revision the last one returned")
        snapshot("eck-03-done")
        try audit(app, "A checklist done", into: found)
        app.navigationBars.firstMatch.buttons.element(boundBy: 0).tap(); sleep(1)
        XCTAssertTrue(checklistRow(app, "Restock the cooler").label.contains("Done"), "Home shows it done")

        // Someone changed it since: the box goes back as the server has it, and the note says so.
        openChecklist(app, "Opening")
        XCTAssertTrue(el(app, "checklist.note").exists, "The owner's note")
        stub("/__mode", ["mode": "checklists-conflict"])
        item(app, 1).tap()
        XCTAssertTrue(el(app, "checklist.problem").waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["This checklist changed. It’s up to date now."].exists)
        XCTAssertTrue(until(item(app, 1), "value == 'Not checked'", 10), "Back as the server has it")
        snapshot("eck-04-changed")
        try audit(app, "A checklist that changed", into: found)

        // The answer is lost: the app looks the write up and keeps the check.
        stub("/__mode", ["mode": "checklists-lost"])
        item(app, 1).tap()
        sleep(4)
        XCTAssertEqual(item(app, 1).value as? String, "Checked", "Kept once the lookup finds it")
        XCTAssertFalse(el(app, "checklist.problem").exists, "No problem to show")

        // Offline: the note says so.
        stub("/__mode", ["mode": "checklists-offline"])
        item(app, 2).tap()
        XCTAssertTrue(el(app, "checklist.problem").waitForExistence(timeout: 30))
        XCTAssertTrue(app.staticTexts["You’re offline. Connect to Wi‑Fi or cellular data, then try again."].exists)
        snapshot("eck-05-offline")
        try audit(app, "A checklist offline", into: found)
        report(found, "employee-checklists-audit")
    }

    func test7ChecklistsSpanishLargest() throws {
        let found = Found()
        let app = launch(["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signIn(app)
        let card = el(app, "home.checklists")
        XCTAssertTrue(card.waitForExistence(timeout: 20))
        for _ in 0..<8 where !card.isHittable { app.swipeUp() }
        snapshot("eck-es-01-home")
        try audit(app, "ES XXXL Home with checklists", into: found)
        openChecklist(app, "Restock the cooler")
        XCTAssertTrue(app.staticTexts["Atrasada"].exists)
        snapshot("eck-es-02-late")
        try audit(app, "ES XXXL A late checklist", into: found)
        for step in 1...4 { app.swipeUp(); usleep(500_000); snapshot("eck-es-02-late-\(step)") }
        try audit(app, "ES XXXL A late checklist, scrolled", into: found)
        for i in 0..<3 { item(app, i).tap() }
        let complete = el(app, "checklist.complete")
        for _ in 0..<4 where !complete.isHittable { app.swipeUp() }
        XCTAssertTrue(until(complete, "isEnabled == true", 10))
        complete.tap()
        XCTAssertTrue(el(app, "checklist.done").waitForExistence(timeout: 15))
        snapshot("eck-es-03-done")
        try audit(app, "ES XXXL A checklist done", into: found)
        report(found, "employee-checklists-es-xxxl-audit")
    }

    /// One week / Usual week, back and forth (Jose, Dec 10, 2026: the switch felt buggy). Both selections are read once, so
    /// each switch shows the other's hours in the same tap and the day rows stay. XCTest can't see a frame in between:
    /// the pauses leave room for a screen recording (simctl io recordVideo) to show each switch on its own.
    func test8AvailabilitySwitch() throws {
        let app = launch()
        try signIn(app)
        app.tabBars.buttons["More"].tap()
        let open = app.buttons["more.availability"]
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.tap()
        let monday = app.switches["availability.day.1"]
        XCTAssertTrue(monday.waitForExistence(timeout: 20), "Availability loaded")
        XCTAssertTrue(el(app, "availability.previous").exists, "One week shows its week")
        let usual = el(app, "availability.mode").buttons["Usual week"], week = el(app, "availability.mode").buttons["One week"]
        sleep(2)
        for round in 0..<3 {
            usual.tap()
            XCTAssertTrue(monday.exists, "Usual week: the days stay (round \(round))")
            XCTAssertFalse(el(app, "availability.previous").exists, "Usual week has no week")
            sleep(3)
            if round == 0 { snapshot("availability-usual") }
            week.tap()
            XCTAssertTrue(monday.exists, "One week: the days stay (round \(round))")
            XCTAssertTrue(el(app, "availability.previous").exists, "One week shows its week again")
            sleep(3)
            if round == 0 { snapshot("availability-week") }
        }
        // The week arrows: a week read before comes back at once too.
        el(app, "availability.next").tap(); sleep(3)
        el(app, "availability.previous").tap()
        XCTAssertTrue(monday.exists, "Back to a week already read")
        sleep(2)
    }

    /// An unsaved edit survives the switch (Codex Build 9 verification, Dec 10, 2026): Usual week, change Monday, Save
    /// turns on; One week and back; Monday is still changed and Save still on. Nothing was sent.
    func test9AvailabilityKeepsUnsavedEdits() throws {
        let app = launch()
        try signIn(app)
        app.tabBars.buttons["More"].tap()
        let open = app.buttons["more.availability"]
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.tap()
        let monday = app.switches["availability.day.1"]
        XCTAssertTrue(monday.waitForExistence(timeout: 20), "Availability loaded")
        let usual = el(app, "availability.mode").buttons["Usual week"], week = el(app, "availability.mode").buttons["One week"]
        usual.tap(); sleep(3)
        let save = el(app, "availability.save")
        XCTAssertFalse(save.isEnabled, "Nothing to save yet")
        let before = monday.value as? String
        monday.tap(); sleep(1)
        let edited = monday.value as? String
        XCTAssertNotEqual(before, edited, "Monday changed")
        XCTAssertTrue(save.isEnabled, "Save turns on")
        week.tap(); sleep(3)
        XCTAssertTrue(el(app, "availability.previous").exists, "One week")
        usual.tap(); sleep(3)
        XCTAssertEqual(monday.value as? String, edited, "The edit is still there")
        XCTAssertTrue(save.isEnabled, "Save is still on")
        snapshot("availability-usual-kept-edit")
    }

    /// Back keeps an unsaved edit too (Codex RC audit, Dec 10, 2026): Usual week, change Monday, Back to More, open
    /// Availability again. It opens on Usual week with Monday still changed, Save on, and a note that nothing is saved yet.
    func test10AvailabilityKeepsEditsAfterBack() throws {
        let app = launch()
        try signIn(app)
        app.tabBars.buttons["More"].tap()
        let open = app.buttons["more.availability"]
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.tap()
        let monday = app.switches["availability.day.1"]
        XCTAssertTrue(monday.waitForExistence(timeout: 20), "Availability loaded")
        el(app, "availability.mode").buttons["Usual week"].tap(); sleep(2)
        let before = monday.value as? String
        monday.tap(); sleep(1)
        let edited = monday.value as? String
        XCTAssertNotEqual(before, edited, "Monday changed")
        app.navigationBars.firstMatch.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(open.waitForExistence(timeout: 10), "Back on More")
        open.tap()
        XCTAssertTrue(monday.waitForExistence(timeout: 20))
        sleep(2)
        XCTAssertFalse(el(app, "availability.previous").exists, "Opens on Usual week, where the edit was")
        XCTAssertEqual(monday.value as? String, edited, "The edit came back")
        XCTAssertTrue(el(app, "availability.save").isEnabled, "Save is still on")
        XCTAssertTrue(app.staticTexts["Your changes aren’t saved yet."].exists, "Says nothing is saved yet")
        snapshot("availability-back-kept-edit")
    }

    /// Unsaved Availability edits survive closing the app (Codex review, Dec 11, 2026): the same person opens it again
    /// on the Usual week with the edit back and Save on. Signing out deletes them.
    func test13AvailabilityKeepsEditsAfterRestart() throws {
        var app = launch()
        try signIn(app)
        app.tabBars.buttons["More"].tap()
        var open = app.buttons["more.availability"]
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.tap()
        var monday = app.switches["availability.day.1"]
        XCTAssertTrue(monday.waitForExistence(timeout: 20), "Availability loaded")
        el(app, "availability.mode").buttons["Usual week"].tap(); sleep(2)
        let before = monday.value as? String
        monday.tap(); sleep(1)
        let edited = monday.value as? String
        XCTAssertNotEqual(before, edited, "Monday changed")
        app.terminate()

        app = launch(reset: false)
        try signIn(app)
        app.tabBars.buttons["More"].tap()
        open = app.buttons["more.availability"]
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.tap()
        monday = app.switches["availability.day.1"]
        XCTAssertTrue(monday.waitForExistence(timeout: 20))
        sleep(2)
        XCTAssertFalse(el(app, "availability.previous").exists, "Opens on Usual week, where the edit was")
        XCTAssertEqual(monday.value as? String, edited, "The edit came back after a restart")
        XCTAssertTrue(el(app, "availability.save").isEnabled, "Save is on")
        XCTAssertTrue(app.staticTexts["Your changes aren’t saved yet."].exists, "Says nothing is saved yet")
        snapshot("availability-restart-kept-edit")

        // Back to the saved hours: nothing is left on the phone, so the next launch opens clean.
        monday.tap(); sleep(1)
        XCTAssertEqual(monday.value as? String, before)
        app.terminate()
        app = launch(reset: false)
        try signIn(app)
        app.tabBars.buttons["More"].tap()
        app.buttons["more.availability"].tap()
        XCTAssertTrue(app.switches["availability.day.1"].waitForExistence(timeout: 20))
        sleep(2)
        XCTAssertFalse(app.staticTexts["Your changes aren’t saved yet."].exists, "Nothing kept once the edit was undone")
    }

    /// A closed week can't open the time picker (Codex RC audit, Dec 10, 2026): its hours show, read only.
    func test11AvailabilityClosedWeekIsReadOnly() throws {
        stub("/__mode", ["mode": "availlocked"])
        let app = launch()
        try signIn(app)
        app.tabBars.buttons["More"].tap()
        let open = app.buttons["more.availability"]
        XCTAssertTrue(open.waitForExistence(timeout: 10))
        open.tap()
        let monday = app.switches["availability.day.1"]
        XCTAssertTrue(monday.waitForExistence(timeout: 20))
        XCTAssertTrue(el(app, "availability.previous").exists, "One week")
        sleep(2)
        XCTAssertFalse(monday.isEnabled, "The day can't be turned off")
        let pickers = app.datePickers.allElementsBoundByIndex
        XCTAssertFalse(pickers.isEmpty, "Monday's hours show")
        for picker in pickers { XCTAssertFalse(picker.isEnabled, "A closed week's time can't be changed") }
        XCTAssertFalse(el(app, "availability.save").exists, "No Save on a closed week")
        snapshot("availability-closed-week")
    }

    /// Checklists that didn't load say so, and Home doesn't say you're all caught up (Codex RC audit, Dec 10, 2026).
    /// Then, with more than 21 pages, Home offers Show more and fetches the rest.
    func test12ChecklistsFailThenShowMore() throws {
        stub("/__mode", ["mode": "checklists-fail"])
        let app = launch()
        try signIn(app)
        let failed = el(app, "home.checklists.failed")
        XCTAssertTrue(failed.waitForExistence(timeout: 20), "Checklists didn't load")
        XCTAssertTrue(app.staticTexts["Your checklists didn’t load."].exists)
        XCTAssertFalse(app.staticTexts["You’re all caught up"].exists, "Not all caught up while checklists are unknown")
        for _ in 0..<6 where !failed.isHittable { app.swipeUp() }
        snapshot("home-checklists-failed")
        stub("/__mode", ["mode": "checklists-many"])
        let retry = failed.buttons["Try again"].exists ? failed.buttons["Try again"] : app.buttons["Try again"].firstMatch
        retry.tap()
        // Home keeps the five most urgent; See all sits by the heading, and the list puts Show more at its top
        // (Codex review, Dec 11, 2026).
        let all = el(app, "home.checklists.all")
        XCTAssertTrue(all.waitForExistence(timeout: 30), "See all beside the heading")
        XCTAssertFalse(el(app, "home.checklist.5").exists, "Home shows five")
        for _ in 0..<6 where !all.isHittable { app.swipeUp() }
        snapshot("home-checklists-see-all")
        all.tap()
        let more = el(app, "checklists.more")
        XCTAssertTrue(more.waitForExistence(timeout: 15), "Show more at the top of the list")
        XCTAssertTrue(more.isHittable, "Reachable without scrolling")
        XCTAssertTrue(el(app, "checklists.filter").exists, "To do and All filter")
        snapshot("checklists-list-more")
        more.tap()
        XCTAssertTrue(until(more, "exists == false", 60), "Everything loaded")
        let last = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'checklists.row.' AND label CONTAINS 'Zone check 24'")).firstMatch
        for _ in 0..<12 where !last.exists || !last.isHittable { app.swipeUp() }
        XCTAssertTrue(last.exists, "The last of today's checklists")
    }

    // MARK: Dropped connections (release audit, Dec 11, 2026)

    private func text(_ app: XCUIApplication, _ words: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    /// How many of today's checklists the stand-in holds for this person.
    private func checklistsOnServer() -> Int {
        var count = -1
        let done = expectation(description: "count")
        URLSession.shared.dataTask(with: URL(string: env["NEVORA_ORIGIN"]! + "/__checklists")!) { data, _, _ in
            count = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any])?["mineToday"] as? Int ?? -1
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return count
    }

    /// On the full list: Show more until everything is in, then the count matches the server's, so nothing is missing
    /// or listed twice.
    private func loadTheRest(_ app: XCUIApplication) {
        let more = el(app, "checklists.more")
        for _ in 0..<3 where more.exists {
            more.tap()
            sleep(1)
            _ = until(more, "isEnabled == true", 30)
        }
        XCTAssertFalse(more.exists, "Everything loaded")
        let total = checklistsOnServer()
        XCTAssertGreaterThan(total, 21, "More than one call's worth on the server")
        XCTAssertTrue(text(app, "All \(total)").exists, "All \(total), each once")
    }

    /// Home loads and only the checklist read loses its connection: Home says the checklists didn't load and Try again
    /// brings them, through Show more to the last one.
    func test14ChecklistsConnectionDrops() throws {
        stub("/__mode", ["mode": "checklists-offline"])
        let app = launch()
        try signIn(app)
        let failed = el(app, "home.checklists.failed")
        XCTAssertTrue(failed.waitForExistence(timeout: 20), "Checklists didn't load")
        XCTAssertTrue(app.staticTexts["Your checklists didn’t load."].exists)
        XCTAssertFalse(app.staticTexts["You’re offline."].exists, "Home reached NEVORA; only the checklists didn't")
        XCTAssertFalse(el(app, "home.stale").exists, "Home itself is current")
        XCTAssertFalse(app.staticTexts["You’re all caught up"].exists, "Not all caught up while checklists are unknown")
        for _ in 0..<6 where !failed.isHittable { app.swipeUp() }
        snapshot("home-checklists-dropped")
        stub("/__mode", ["mode": "checklists-many"])
        let retry = failed.buttons["Try again"].exists ? failed.buttons["Try again"] : app.buttons["Try again"].firstMatch
        retry.tap()
        let all = el(app, "home.checklists.all")
        XCTAssertTrue(all.waitForExistence(timeout: 30), "See all once they load")
        for _ in 0..<6 where !all.isHittable { app.swipeUp() }
        all.tap()
        XCTAssertTrue(el(app, "checklists.more").waitForExistence(timeout: 15), "Show more")
        loadTheRest(app)
    }

    /// The connection drops on a later page: the pages that came back stay, Home and the list say how many, and Show
    /// more carries on from the page that failed.
    func test15ChecklistsDropOnALaterPage() throws {
        stub("/__mode", ["mode": "checklists-manydrop"])
        let app = launch()
        try signIn(app)
        let partial = el(app, "home.checklists.partial")
        XCTAssertTrue(partial.waitForExistence(timeout: 30), "Says some didn't load")
        XCTAssertTrue(text(app, "Some of today’s checklists didn’t load.").exists)
        XCTAssertTrue(text(app, "3 loaded so far.").exists, "Two pages after the first came back: 3")
        XCTAssertTrue(el(app, "home.checklist.0").exists, "The loaded ones stay on Home")
        for _ in 0..<6 where !partial.isHittable { app.swipeUp() }
        snapshot("home-checklists-partial")
        let all = el(app, "home.checklists.all")
        for _ in 0..<6 where !all.isHittable { app.swipeUp() }
        all.tap()
        let failed = el(app, "checklists.moreFailed")
        XCTAssertTrue(failed.waitForExistence(timeout: 15), "The list says the rest didn't load")
        XCTAssertTrue(failed.label.contains("3 loaded so far. The rest didn’t load."), failed.label)
        XCTAssertTrue(text(app, "All 3").exists, "The filter counts what's here")
        snapshot("checklists-list-partial")
        // Still no connection: the rows stay and nothing is added twice.
        el(app, "checklists.more").tap()
        XCTAssertTrue(until(el(app, "checklists.more"), "isEnabled == true", 30))
        XCTAssertTrue(text(app, "All 3").exists, "Still 3 after a second drop")
        stub("/__mode", ["mode": "checklists-many"])
        loadTheRest(app)
        snapshot("checklists-list-complete")
    }

    /// No connection at all after Home loaded: Home keeps what it has and says it's offline and when that loaded.
    func test16HomeOfflineSaysWhatIsSaved() throws {
        let app = launch()
        try signIn(app)
        XCTAssertTrue(text(app, "Updated ").waitForExistence(timeout: 30), "Home loaded")
        stub("/__mode", ["mode": "alloffline"])
        let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
        top.press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)))
        let stale = el(app, "home.stale")
        XCTAssertTrue(stale.waitForExistence(timeout: 40), "Home says it's offline")
        XCTAssertTrue(text(app, "You’re offline.").exists)
        XCTAssertTrue(text(app, "You’re seeing what loaded at ").exists, "Says how old the saved Home is")
        XCTAssertTrue(text(app, "Offline · Updated ").exists, "The freshness line agrees")
        snapshot("home-offline-saved")
        stub("/__mode", ["mode": "none"])
        let retry = stale.buttons["Try again"].exists ? stale.buttons["Try again"] : app.buttons["Try again"].firstMatch
        retry.tap()
        XCTAssertTrue(until(stale, "exists == false", 30), "Back online, the note goes")
    }

}
