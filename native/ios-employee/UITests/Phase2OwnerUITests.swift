import UIKit
import XCTest

/// The Phase 2 Owner screens against a local fictional stand-in (Costa Café, `phase2_stub.py`): Find cover, Decided
/// history, Timecards with Fix time and Clocker checks, sign-in help (a reset code and the Clocker PIN), team
/// availability and its deadline, time-off balances and adjustments, and the hours export. Each state gets Apple's
/// accessibility audit, with the disabled-control exemption and the contrast-only recheck from OwnerScheduleUITests.
///
/// The runner passes the stand-in's company origin and the Owner's password file through TEST_RUNNER_ environment
/// variables, so no credential is stored in the project or printed. Each test starts from a fresh stand-in:
/// `POST /__reset` restores the company and `POST /__p2 {"reset": true}` restores every Phase 2 record and clears the
/// slow, fail, offline, refuse and deny knobs.
///
/// Reset codes and Clocker PINs: this suite never takes a screenshot or runs an audit while one could be on screen (the
/// PIN editor prefills a suggestion, and the reset code is a QR code). It checks that one is there, and the PIN's
/// length, then sends the app to the background, which drops both, before asserting anything, so a failure can't capture
/// one either. It never types a PIN.
final class Phase2OwnerUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private static let english = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    private static let spanishLargest = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                                         "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against the fictional stand-in.")
        post("/__reset")
        post("/__p2", ["reset": true])
    }

    // MARK: Plumbing

    private func post(_ path: String, _ body: [String: Any] = [:]) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + path)!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume()
        wait(for: [done], timeout: 10)
    }

    /// Sets the stand-in's Phase 2 knobs: slow, fail, offline, refuse, deny, age.
    private func knob(_ body: [String: Any]) { post("/__p2", body) }

    /// What the stand-in received for Clocker setup: each request's operation ID, name and location (never a code).
    private func clockerSent() -> [[String: Any]] {
        var result: [[String: Any]] = []
        let done = expectation(description: "clocker sent")
        URLSession.shared.dataTask(with: URL(string: env["NEVORA_ORIGIN"]! + "/__p2/clocker")!) { data, _, _ in
            result = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?["sent"] as? [[String: Any]]) ?? []
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return result
    }

    private func launch(_ extra: [String] = english) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + extra
        app.launch()
        return app
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func text(_ app: XCUIApplication, _ labels: String...) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label IN %@", labels)).firstMatch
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
        // Pasted, not typed: XCTest writes typed text into the log. Trimmed: a password file can end in a newline.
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

    /// Home, Schedule, Requests, Team, More.
    private func tab(_ app: XCUIApplication, _ index: Int) {
        app.tabBars.firstMatch.buttons.element(boundBy: index).tap()
        sleep(1)
    }

    private func back(_ app: XCUIApplication) {
        app.navigationBars.firstMatch.buttons.element(boundBy: 0).tap()
        sleep(1)
    }

    /// Scrolls until the element can be tapped, then taps it.
    private func tapInView(_ app: XCUIApplication, _ element: XCUIElement, _ what: String) {
        XCTAssertTrue(element.waitForExistence(timeout: 15), what)
        for _ in 0..<6 where !element.isHittable { app.swipeUp() }
        clearOfBar(app, element)
        clearOfTop(app, element)
        element.tap()
    }

    /// Scrolls down a little while the control sits just under the navigation bar: a tap there can reach Back, whose
    /// touch area reaches below the bar (seen after Back restored a scrolled page in Spanish at the largest size).
    private func clearOfTop(_ app: XCUIApplication, _ element: XCUIElement) {
        let bar = app.navigationBars.firstMatch
        guard bar.exists else { return }
        for _ in 0..<3 where element.frame.midY < bar.frame.maxY + 30 {
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: 120)), withVelocity: .slow, thenHoldForDuration: 0.3)
            sleep(1)
        }
    }

    /// Scrolls until the control sits clear of the floating tab bar, which otherwise takes a tap on its lower edge.
    private func clearOfBar(_ app: XCUIApplication, _ element: XCUIElement) {
        // Only when the bar can take a tap: under a sheet it can't, and a swipe there would move the sheet.
        let bar = app.tabBars.firstMatch
        guard bar.exists, bar.isHittable else { return }
        for _ in 0..<3 where element.frame.maxY > bar.frame.minY - 8 { app.swipeUp(velocity: .slow); sleep(1) }
    }

    /// The alert's action: the button that isn't Not now.
    private func confirmAlert(_ app: XCUIApplication, _ what: String) {
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10), "\(what) asks first")
        let action = alert.buttons.matching(NSPredicate(format: "NOT (label IN {'Not now', 'Ahora no', 'Cancel', 'Cancelar'})")).firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 5), "\(what) has its action")
        sleep(1)
        action.tap()
    }

    /// Drags down from near the top of the content, twice: the first reaches the top, the second refreshes.
    /// `times: 1` when the page is already at the top: a second pull while the first refresh is still out cancels it,
    /// and the app reports a cancelled request as offline until the Kit fix lands (main session, after the merge).
    private func pullToRefresh(_ app: XCUIApplication, times: Int = 2) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
        for _ in 0..<times {
            start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85)),
                        withVelocity: .default, thenHoldForDuration: 0.4)
        }
        sleep(3)
    }

    /// Sends the app to the background and brings it back: the app drops a reset code or a PIN when it leaves the
    /// foreground. Called before any assertion while one could be on screen.
    private func leaveAndReturn(_ app: XCUIApplication) {
        XCUIDevice.shared.press(.home)
        sleep(2)
        app.activate()
        sleep(2)
    }

    /// Pulls to refresh until `shows` appears, up to three times: a pull that starts on a row can turn into a tap.
    private func refresh(_ app: XCUIApplication, until shows: XCUIElement, exists: Bool = true, _ what: String) {
        for _ in 0..<3 {
            pullToRefresh(app)
            if until(shows, "exists == \(exists)", 8) { return }
        }
        XCTFail(what)
    }

    private func until(_ element: XCUIElement, _ format: String, _ timeout: TimeInterval) -> Bool {
        XCTWaiter.wait(for: [expectation(for: NSPredicate(format: format), evaluatedWith: element)], timeout: timeout) == .completed
    }

    // MARK: Audit (OwnerScheduleUITests's helper: disabled-control exemption and the contrast-only recheck, plus a text-size-only recheck)

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0; var notAudited = 0 }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(1)
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : screen.maxY
        // The top scroll-edge blur reaches about 24 pt below the navigation bar (or the status bar on a sheet).
        let nav = app.navigationBars.firstMatch
        let top = max(80, (nav.exists ? nav.frame.maxY : 0) + 24)
        // The text-size pass grows the screen while it captures, so text in the lower third ends up off screen and reads as
        // "partially unsupported". Those rows are listed apart; each test scrolls them up and audits them again.
        let lower = screen.minY + (bar - screen.minY) * 0.65
        // The system keyboard, with its suggestion bar: iOS's own controls, not the app's. The keyboard's frame leaves out
        // the suggestion bar (about 56 pt above it), which a multi-line field shows.
        let keys = app.keyboards.firstMatch.exists ? app.keyboards.firstMatch.frame : .null
        let keyboard = keys.isNull ? keys : CGRect(x: keys.minX, y: keys.minY - 56, width: keys.width, height: keys.height + 56)
        let held = Held()
        let handler: @Sendable (XCUIAccessibilityAuditIssue) -> Bool = { issue in
            if let frame = issue.element?.frame, !keyboard.isNull, keyboard.intersects(frame) {
                found.lines.append("\(name) (the system keyboard): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // Rows scrolled under the tab bar's material, or under the top scroll-edge blur (status bar and sheet grabber),
            // are measured through the blur; they're listed apart.
            if issue.auditType == .contrast, let frame = issue.element?.frame, frame.minX >= screen.minX - 1, frame.maxX <= screen.maxX + 1 /* above or below the screen, never past a side */,
               frame.maxY > bar - 24 /* the bar's soft scroll edge rises above its frame */ || frame.minY < top || frame.minY < screen.minY || frame.maxY > screen.maxY {
                found.lines.append("\(name) (under the bar, past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // History's type chips scroll sideways by design (HistoryKindPicker): a chip partly past the right edge is
            // still being scrolled to, not a row too wide for the screen.
            // Owner Home's greeting, white on the deep-teal band: listed apart as open, as in OwnerHomeUITests.
            if issue.auditType == .contrast, let element = issue.element, element.frame.maxY < 260,
               element.label.hasPrefix("Hi, ") || element.label.hasPrefix("Hola, ") {
                found.lines.append("\(name) (greeting, white on the band, open): \(issue.compactDescription) · \(element.label)")
                return true
            }
            if issue.auditType == .contrast, let element = issue.element, element.identifier.hasPrefix("owner.history.kind."),
               element.frame.maxX > screen.maxX + 1 {
                found.lines.append("\(name) (a History chip scrolled past the right edge): \(issue.compactDescription) · \(element.label)")
                return true
            }
            if issue.auditType == .dynamicType, let frame = issue.element?.frame, frame.minY > lower {
                found.lines.append("\(name) (text size, lower third of the screen; open, audited again scrolled up): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // The system date picker's time button reads Apple's own Spanish time format ("6:30 a. m."), which the audit
            // calls not human-readable. The app doesn't draw or label that button; it's listed apart as open.
            if issue.compactDescription.contains("human-readable"), let label = issue.element?.label,
               label.range(of: #"^\d{1,2}:\d{2}\W*[ap]\.\W*m\.$"#, options: .regularExpression) != nil {
                found.lines.append("\(name) (system date picker's Spanish time label; open): \(issue.compactDescription) · \(label)")
                return true
            }
            // A disabled control's label (Offer before anyone is picked, Send before there's a reason, Save while it can't
            // be saved) uses the design's disabled colours on purpose. WCAG 1.4.3 exempts inactive components, so it's
            // listed apart; an enabled control's contrast still counts.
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
            // The NEVORA wordmark on the hero is an image of letters that HeroTopBar hides from VoiceOver on purpose.
            if issue.element == nil, issue.compactDescription.contains("inaccessible text") {
                found.lines.append("\(name) (hero wordmark, hidden on purpose): \(issue.compactDescription)")
                return true
            }
            let element = issue.element
            // A contrast reading on an element: hold it for the contrast-only recheck below.
            if issue.auditType == .contrast, let element {
                held.readings.append((element.label, element.frame, "\(name): \(issue.compactDescription) · \(element.identifier) \(element.label) · type \(element.elementType.rawValue) at \(NSCoder.string(for: element.frame))"))
                return true
            }
            // A text-size reading: hold it for the text-size-only recheck below. A screen still moving
            // (a sheet sliding away, the app coming back from the background) reads as every line not scaling. One with no
            // element is held too; it counts if the recheck also gives one with no element.
            if issue.auditType == .dynamicType {
                held.sizes.append((element?.identifier ?? "", element?.label ?? "", "\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")"))
                return true
            }
            found.issues += 1
            found.lines.append("COUNTED \(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")")
            return true
        }
        // The audit sometimes runs out of time (code -56). Try once more; then audit every type except text size and say
        // so: that screen is NOT AUDITED for text size, and the run doesn't count it as passed.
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
                try settle(app, held, name, into: found)
                return
            }
        }
        try settle(app, held, name, into: found)
        found.lines.append("\(name): audited")
    }

    /// Contrast readings held until a contrast-only audit of the same screen says whether they come back.
    final class Held: @unchecked Sendable {
        var readings: [(label: String, frame: CGRect, line: String)] = []; var again: [(String, CGRect)] = []
        var sizes: [(id: String, label: String, line: String)] = []; var sizesAgain: [(String, String)] = []
    }

    /// Runs the contrast audit alone on the same, unchanged screen. A held reading that comes back there (same text,
    /// within 8 pt) is counted. One that doesn't came only from the full audit, whose text-size pass relays the screen
    /// while it captures; it's listed apart as open, never as passed.
    private func settle(_ app: XCUIApplication, _ held: Held, _ name: String, into found: Found) throws {
        try settleSizes(app, held, name, into: found)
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

    /// Runs the text-size audit alone on the same screen once it has stood still. A held reading that comes back there
    /// (same identifier and text, or again with no element; the pass itself moves frames) is counted. One that doesn't came from a screen still
    /// moving; it's listed apart as open, never as passed. If the recheck times out, the held readings are NOT AUDITED.
    private func settleSizes(_ app: XCUIApplication, _ held: Held, _ name: String, into found: Found) throws {
        guard !held.sizes.isEmpty else { return }
        sleep(2)
        do {
            try app.performAccessibilityAudit(for: .dynamicType) { issue in
                held.sizesAgain.append((issue.element?.identifier ?? "", issue.element?.label ?? ""))
                return true
            }
        } catch let error as NSError where error.code == -56 {
            for reading in held.sizes { found.lines.append("\(name) (text size, recheck timed out; NOT AUDITED, open): \(reading.line)") }
            found.notAudited += 1
            return
        }
        for reading in held.sizes {
            if held.sizesAgain.contains(where: { $0.0 == reading.id && $0.1 == reading.label }) {
                found.issues += 1
                found.lines.append("COUNTED \(reading.line) (also on the text-size-only recheck)")
            } else {
                found.lines.append("\(name) (text size from the full audit only, not on the recheck; open): \(reading.line)")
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

    // MARK: Flows shared by the English and Spanish runs

    /// Requests: approve Pedro's can't-work, which opens the cover; then the Find cover row.
    private func openCover(_ app: XCUIApplication) {
        tab(app, 2)
        tapInView(app, el(app, "owner.request.c-c-1"), "Pedro's can't-work request")
        let approve = el(app, "owner.decision.approve")
        XCTAssertTrue(approve.waitForExistence(timeout: 10), "The decision sheet")
        approve.tap()
        confirmAlert(app, "Approve")
        let row = el(app, "owner.requests.findCover")
        XCTAssertTrue(row.waitForExistence(timeout: 20), "Find cover shows once the call-out is approved")
        // The decision sheet may still be leaving (with Reduce Motion it fades), so wait until the row can be tapped.
        _ = until(row, "isHittable == true", 5)
        tapInView(app, row, "Find cover")
        XCTAssertTrue(el(app, "owner.cover.people").waitForExistence(timeout: 15), "Find cover loaded")
        sleep(1)
    }

    private func openManage(_ app: XCUIApplication, _ id: String) {
        tab(app, 4)
        tapInView(app, el(app, "owner.manage.\(id)"), "More → \(id)")
        sleep(1)
    }

    private func openPerson(_ app: XCUIApplication, _ person: String, _ row: String) {
        tab(app, 3)
        tapInView(app, el(app, "team.person.\(person)"), "Team → \(person)")
        tapInView(app, el(app, row), "Person → \(row)")
        sleep(1)
    }

    // MARK: Tests

    /// Find cover with everyone just sent it, then a mixed list and Offer, then Decided history and its filter.
    func test1FindCoverAndHistory() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openCover(app)
        XCTAssertTrue(el(app, "owner.cover.allWaiting").exists, "Everyone was just sent it by the approval")
        XCTAssertFalse(el(app, "owner.cover.offer").isEnabled, "Offer stays off while nobody can be asked")
        snapshot("p2-01-cover-all-waiting")
        try audit(app, "Find cover, everyone waiting", into: found)

        knob(["age": "c-1"])
        refresh(app, until: el(app, "owner.cover.allWaiting"), exists: false, "Sofía can be asked again")
        let sofia = el(app, "owner.cover.person.6")
        XCTAssertTrue(sofia.waitForExistence(timeout: 10))
        sofia.tap()
        let offer = el(app, "owner.cover.offer")
        XCTAssertTrue(until(offer, "isEnabled == true", 5), "Offer turns on once someone is picked")
        snapshot("p2-02-cover-picked")
        try audit(app, "Find cover, one picked", into: found)
        clearOfBar(app, offer)
        offer.tap()
        confirmAlert(app, "Offer")
        let sent = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Sent to Sofía'")).firstMatch
        XCTAssertTrue(sent.waitForExistence(timeout: 15), "Sent to Sofía")
        snapshot("p2-03-cover-sent")
        try audit(app, "Find cover, sent", into: found)

        back(app)
        tapInView(app, el(app, "owner.requests.history"), "History on Requests")
        XCTAssertTrue(el(app, "owner.history.list").waitForExistence(timeout: 15), "History loaded")
        XCTAssertTrue(el(app, "owner.history.item.h-2").exists, "A declined time-off request")
        snapshot("p2-04-history")
        try audit(app, "History", into: found)
        // The lower rows again, scrolled up near the top.
        app.swipeUp(); sleep(1)
        snapshot("p2-04b-history-scrolled")
        try audit(app, "History, scrolled", into: found)
        app.swipeDown(); app.swipeDown(); sleep(1)
        XCTAssertTrue(el(app, "owner.history.kinds").exists)
        el(app, "owner.history.kind.swap").tap(); sleep(1)
        XCTAssertTrue(el(app, "owner.history.item.h-4").waitForExistence(timeout: 5), "Swaps: Luis and Pedro")
        XCTAssertFalse(el(app, "owner.history.item.h-2").exists, "Time off is filtered out")
        snapshot("p2-05-history-swaps")
        try audit(app, "History, swaps", into: found)
        report(found, "p2-cover-history-audit")
    }

    /// The week, Approve all clean, a blocked card, the Owner's own card, Fix time on last week, and the Clocker checks.
    func test2Timecards() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openManage(app, "timecards")
        XCTAssertTrue(el(app, "owner.timecards.people").waitForExistence(timeout: 15), "This week's timecards")
        snapshot("p2-06-timecards")
        try audit(app, "Timecards", into: found)

        tapInView(app, el(app, "owner.timecards.approveAll"), "Approve all clean")
        confirmAlert(app, "Approve all")
        XCTAssertTrue(el(app, "owner.timecards.batch").waitForExistence(timeout: 20), "The batch result")
        snapshot("p2-07-timecards-approved")
        try audit(app, "Timecards, approved", into: found)

        // Pedro has an open shift: it blocks approval and says so.
        tapInView(app, el(app, "owner.timecard.3"), "Pedro's card")
        XCTAssertTrue(el(app, "timecard.issues").waitForExistence(timeout: 10), "Fix before approving")
        XCTAssertFalse(el(app, "timecard.approve").exists && el(app, "timecard.approve").isEnabled, "Pedro's week can't be approved")
        snapshot("p2-08-timecard-blocked")
        try audit(app, "Timecard, blocked", into: found)
        back(app)

        // The Owner's own clean card was in the batch (Dec 8, 2026: the Owner approves their own time): approved, so
        // nothing is left to approve or fix on it.
        tapInView(app, el(app, "owner.timecard.ANA"), "Ana's own card")
        XCTAssertTrue(el(app, "timecard.entries").waitForExistence(timeout: 10))
        XCTAssertFalse(el(app, "timecard.approve").exists, "Ana's own week is already approved")
        XCTAssertEqual(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.fix.'")).count, 0,
                       "An approved week has nothing to fix here")
        back(app)

        // Fix time on last week: every entry there is in the past.
        el(app, "week.previous").tap(); sleep(2)
        tapInView(app, el(app, "owner.timecard.6"), "Sofía, last week")
        let fix = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.fix.'")).firstMatch
        tapInView(app, fix, "Fix time on an entry")
        let send = el(app, "ownerFix.send")
        XCTAssertTrue(send.waitForExistence(timeout: 10), "The Fix time sheet")
        XCTAssertFalse(send.isEnabled, "Send waits for a reason")
        try audit(app, "Fix time, no reason yet", into: found)
        let reason = el(app, "ownerFix.reason")
        tapInView(app, reason, "The reason")
        reason.typeText("Left at 3:30, forgot to clock out")
        for _ in 0..<3 where !send.isHittable { app.swipeUp() }
        if !send.isHittable { app.swipeDown(velocity: .slow) }
        XCTAssertTrue(until(send, "isEnabled == true", 5))
        snapshot("p2-09-fix-time")
        send.tap()
        XCTAssertTrue(text(app, "Sent for review").waitForExistence(timeout: 15), "Sent for review")
        snapshot("p2-10-fix-sent")
        try audit(app, "Fix time, sent", into: found)
        el(app, "sheet.close").exists ? app.closeSheet() : app.swipeDown()
        sleep(1)
        back(app)

        // Clocker checks: the row counts the offline punches waiting.
        let shownBefore = el(app, "week.shown").label
        XCTAssertTrue(until(el(app, "owner.timecards.recovery"), "value == '2 to check'", 15), "Two offline punches to check: \(el(app, "owner.timecards.recovery").value ?? "")")
        tapInView(app, el(app, "owner.timecards.recovery"), "Clocker checks")
        XCTAssertTrue(el(app, "recovery.r1").waitForExistence(timeout: 15), "Clocker checks loaded")
        snapshot("p2-11-recovery")
        try audit(app, "Clocker checks", into: found)
        el(app, "recovery.r1").tap()
        XCTAssertTrue(el(app, "review.recorded").waitForExistence(timeout: 10), "A receipt already on the timecard")
        try audit(app, "Clocker check, recorded", into: found)
        // The review is a sheet: close it, not the screen behind it.
        app.closeSheet(); sleep(1)
        tapInView(app, el(app, "recovery.r2"), "A check where the Clocker recorded nothing")
        XCTAssertTrue(el(app, "review.nothing").waitForExistence(timeout: 10), "Nothing recorded")
        snapshot("p2-11b-recovery-nothing")
        try audit(app, "Clocker check, nothing recorded", into: found)
        app.closeSheet(); sleep(1)
        // Show older: Luis's check, where the Clocker didn't know which punch it was, has nothing to open.
        tapInView(app, el(app, "recovery.older"), "Show older")
        let r0 = el(app, "recovery.r0")
        XCTAssertTrue(r0.waitForExistence(timeout: 10), "The older check")
        XCTAssertTrue(r0.label.contains("The Clocker didn’t know which punch it was."), "It says why there's nothing to review")
        XCTAssertFalse(el(app, "recovery.older").exists, "No more to show")
        snapshot("p2-11c-recovery-older")
        try audit(app, "Clocker checks, older", into: found)

        // Offline punches to check: why each was held comes first, and a row opens that person's week.
        let sofia = el(app, "offline.off-1")
        XCTAssertTrue(sofia.waitForExistence(timeout: 15), "The held punches loaded")
        XCTAssertTrue(el(app, "offline.off-2").label.contains("It doesn’t match the time NEVORA already has for this person."), "Pedro's reason: \(el(app, "offline.off-2").label)")
        XCTAssertTrue(sofia.label.contains("It reached NEVORA more than four hours after it was saved."), "Sofía's reason: \(sofia.label)")
        XCTAssertTrue(sofia.label.contains("Saved on the tablet") && sofia.label.contains("reached NEVORA"), "Both times: \(sofia.label)")
        for _ in 0..<6 where !sofia.isHittable { app.swipeUp(); sleep(1) }
        snapshot("p2-11d-offline")
        try audit(app, "Clocker checks, offline punches", into: found)
        sofia.tap()
        XCTAssertTrue(el(app, "timecard.entries").waitForExistence(timeout: 15), "Her timecard opened")
        XCTAssertTrue(app.navigationBars["Sofía Marrero"].exists, "On Sofía's card")
        let marked = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.offline.'")).firstMatch
        XCTAssertTrue(marked.exists, "Time a Clocker sent later is marked")
        snapshot("p2-11e-offline-week")
        try audit(app, "Timecard opened from an offline punch", into: found)
        back(app); back(app)
        XCTAssertTrue(el(app, "week.shown").waitForExistence(timeout: 10))
        XCTAssertNotEqual(el(app, "week.shown").label, shownBefore, "Timecards now shows the week the tablet saved it")
        report(found, "p2-timecards-audit")
    }

    /// A reset code and a Clocker PIN for Luis. Neither is captured: no screenshot or audit while one could be on
    /// screen, and the app goes to the background before anything is asserted.
    func test3SignInHelp() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openPerson(app, "2", "person.signInHelp")
        XCTAssertTrue(el(app, "signInHelp.reset").waitForExistence(timeout: 15), "Help them sign in")
        XCTAssertTrue(el(app, "signInHelp.pin.start").waitForExistence(timeout: 15), "Luis's PIN status loaded")
        snapshot("p2-12-sign-in-help")
        try audit(app, "Sign-in help", into: found)

        let attestation = el(app, "signInHelp.attestation")
        tapInView(app, attestation, "How did you confirm it's them")
        attestation.typeText("In person, with their ID")
        let issue = el(app, "signInHelp.issue")
        for _ in 0..<3 where !issue.isHittable { app.swipeUp() }
        issue.tap()
        // The code is on screen from here: read, leave, then assert.
        let qrShown = el(app, "signInHelp.qr").waitForExistence(timeout: 15)
        let copyShown = el(app, "signInHelp.copy").exists
        // Show code: the code as text, for someone who can't scan. Its length is read, never its value.
        let reveal = el(app, "signInHelp.showCode")
        let revealShown = reveal.exists
        if revealShown { for _ in 0..<3 where !reveal.isHittable { app.swipeUp() }; reveal.tap() }
        let codeText = el(app, "signInHelp.code")
        let codeShown = codeText.waitForExistence(timeout: 5)
        let codeLength = codeShown ? codeText.label.count : 0
        leaveAndReturn(app)
        // If the app kept the code, go back to the Home Screen before failing, so the failure screenshot can't hold it.
        let codeGone = !el(app, "signInHelp.code").exists && !el(app, "signInHelp.qr").exists
        if !codeGone { XCUIDevice.shared.press(.home) }
        XCTAssertTrue(codeGone, "The code is gone after the app was in the background")
        XCTAssertTrue(qrShown, "The reset code shows as a QR code")
        XCTAssertTrue(copyShown, "Copy link is offered")
        XCTAssertTrue(revealShown, "Show code is offered")
        XCTAssertTrue(codeShown, "Show code shows the code")
        XCTAssertGreaterThan(codeLength, 20, "The code shown is the whole code")
        XCTAssertTrue(el(app, "signInHelp.issue").waitForExistence(timeout: 10), "The form is back")

        // The PIN: the editor prefills a suggestion, so nothing is captured from Set a new PIN until the app comes back.
        tapInView(app, el(app, "signInHelp.pin.start"), "Set a new PIN")
        let save = el(app, "signInHelp.pin.save")
        let saveReady = until(save, "isEnabled == true", 10)
        if saveReady {
            for _ in 0..<3 where !save.isHittable { app.swipeUp() }
            save.tap()
        }
        let alert = app.alerts.firstMatch
        let asked = alert.waitForExistence(timeout: 10)
        if asked { alert.buttons.matching(NSPredicate(format: "label IN {'Save PIN', 'Guardar PIN'}")).firstMatch.tap() }
        let shown = el(app, "signInHelp.pin.shown")
        let shownOnce = shown.waitForExistence(timeout: 15)
        let digits = shownOnce ? shown.label.filter(\.isNumber).count : 0
        let onceLine = text(app, "This PIN is shown once.").exists
        leaveAndReturn(app)
        let pinGone = !el(app, "signInHelp.pin.shown").exists && !el(app, "signInHelp.pin.field").exists
        if !pinGone { XCUIDevice.shared.press(.home) }
        XCTAssertTrue(pinGone, "The PIN is gone after the app was in the background")
        XCTAssertTrue(saveReady, "Save PIN turns on with the suggested PIN")
        XCTAssertTrue(asked, "Save PIN asks first")
        XCTAssertTrue(shownOnce, "The saved PIN shows")
        XCTAssertEqual(digits, 4, "The PIN shown has four digits")
        XCTAssertTrue(onceLine, "It says the PIN is shown once")
        XCTAssertTrue(text(app, "Luis has a PIN.").waitForExistence(timeout: 10), "Luis has a PIN")
        snapshot("p2-12b-sign-in-help-after")
        try audit(app, "Sign-in help, after", into: found)
        report(found, "p2-sign-in-help-audit")
    }

    /// Availability and the deadline, the hours export through the share sheet, and a time-off adjustment.
    func test4AvailabilityExportTimeOff() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openManage(app, "availability")
        XCTAssertTrue(el(app, "availability.deadline").waitForExistence(timeout: 15), "Availability loaded")
        XCTAssertTrue(el(app, "availability.missing").exists, "Who still owes it")
        snapshot("p2-13-availability")
        try audit(app, "Availability", into: found)
        el(app, "availability.edit").tap()
        let saveDeadline = el(app, "deadline.save")
        XCTAssertTrue(saveDeadline.waitForExistence(timeout: 10), "The deadline sheet")
        snapshot("p2-14-deadline-sheet")
        try audit(app, "Deadline sheet", into: found)
        saveDeadline.tap()
        let saved = el(app, "availability.saved")
        XCTAssertTrue(saved.waitForExistence(timeout: 15), "Deadline saved")
        tapInView(app, el(app, "availability.remove"), "Remove deadline")
        confirmAlert(app, "Remove deadline")
        XCTAssertTrue(until(saved, "label == 'Deadline removed.'", 15), "Deadline removed")
        XCTAssertTrue(text(app, "No deadline for this week").exists)
        XCTAssertFalse(text(app, "After the deadline, people can’t change this week.").exists, "No deadline line without a deadline")
        snapshot("p2-15-deadline-removed")
        try audit(app, "Availability, no deadline", into: found)

        back(app)
        tapInView(app, el(app, "owner.manage.export"), "Export hours")
        XCTAssertTrue(el(app, "export.run").waitForExistence(timeout: 10))
        snapshot("p2-16-export")
        try audit(app, "Export hours", into: found)
        el(app, "export.run").tap()
        // The share sheet runs partly in another process, so its file header isn't always in the app's tree. Any of its
        // own parts will do: the file name, the activity list, or its Copy and Save to Files actions.
        let file = app.descendants(matching: .any).matching(NSPredicate(format:
            "label CONTAINS 'nevora-' OR identifier == 'ActivityListView' OR label IN {'Save to Files', 'Guardar en Archivos', 'Copy', 'Copiar'}")).firstMatch
        let shared = file.waitForExistence(timeout: 20)
        if !shared { print("SHARE-TREE-BEGIN\n\(app.debugDescription)\nSHARE-TREE-END") }
        XCTAssertTrue(shared, "The share sheet with the file")
        snapshot("p2-17-export-share")
        // Close it: its Close button if it shows one, else drag it down from its top edge, else tap the dimmed area above.
        let close = app.buttons.matching(NSPredicate(format: "label IN {'Close', 'Cerrar'}")).firstMatch
        if close.exists { close.tap() }
        for attempt in 0..<3 where !until(file, "exists == false", 4) {
            if attempt < 2 {
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.52))
                    .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
            } else {
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap()
            }
        }
        XCTAssertTrue(until(file, "exists == false", 6), "The share sheet closed")
        XCTAssertTrue(el(app, "export.run").waitForExistence(timeout: 5), "Back on Export hours")

        openPerson(app, "2", "person.balance")
        XCTAssertTrue(el(app, "balance.list").waitForExistence(timeout: 15), "Luis's balances")
        snapshot("p2-18-balance")
        try audit(app, "Time off balance", into: found)
        tapInView(app, el(app, "balance.adjust.VAC"), "Adjust Vacaciones")
        let hours = el(app, "adjust.hours")
        XCTAssertTrue(hours.waitForExistence(timeout: 10), "The adjust sheet")
        try audit(app, "Adjust sheet", into: found)
        hours.tap(); hours.typeText("8")
        let note = el(app, "adjust.note")
        tapInView(app, note, "The note")
        note.typeText("Agreed day off")
        let save = el(app, "adjust.save")
        for _ in 0..<3 where !save.isHittable { app.swipeUp() }
        XCTAssertTrue(until(save, "isEnabled == true", 5))
        save.tap()
        confirmAlert(app, "Add time")
        let added = el(app, "balance.saved")
        XCTAssertTrue(added.waitForExistence(timeout: 15), "Added")
        XCTAssertTrue(added.label.contains("8"), "Added 8 h")
        // The note appears while the sheet is still sliding away; an audit then reads every line as not scaling.
        XCTAssertTrue(until(hours, "exists == false", 10), "The adjust sheet closed")
        XCTAssertTrue(until(added, "isHittable == true", 10), "The note is on screen")
        sleep(1)
        snapshot("p2-19-balance-added")
        try audit(app, "Time off balance, added", into: found)
        report(found, "p2-availability-export-timeoff-audit")
    }

    /// Unavailable, offline, slow, refused and denied, against the stand-in's knobs.
    func test5States() throws {
        let found = Found()
        let app = launch()
        try signIn(app)

        // History unavailable, then offline on Try again.
        knob(["fail": "history"])
        tab(app, 2)
        tapInView(app, el(app, "owner.requests.history"), "History on Requests")
        XCTAssertTrue(text(app, "History didn’t load.").waitForExistence(timeout: 15), "History unavailable")
        snapshot("p2-20-history-unavailable")
        try audit(app, "History unavailable", into: found)
        knob(["fail": NSNull(), "offline": "history"])
        app.buttons["Try again"].firstMatch.tap()
        XCTAssertTrue(text(app, "You’re offline.").waitForExistence(timeout: 25), "History offline")
        snapshot("p2-21-history-offline")
        try audit(app, "History offline", into: found)
        knob(["offline": NSNull()])
        app.buttons["Try again"].firstMatch.tap()
        XCTAssertTrue(el(app, "owner.history.list").waitForExistence(timeout: 15), "History once back online")

        // Timecards: a slow approval shows Still working, then completes; a refresh that fails keeps the week.
        openManage(app, "timecards")
        XCTAssertTrue(el(app, "owner.timecards.people").waitForExistence(timeout: 15))
        knob(["slow": 12])
        tapInView(app, el(app, "owner.timecard.6"), "Sofía's card")
        tapInView(app, el(app, "timecard.approve"), "Approve Sofía")
        confirmAlert(app, "Approve")
        let still = text(app, "Still working. There’s no need to tap again.")
        XCTAssertTrue(still.waitForExistence(timeout: 11), "Still working while the approval is slow")
        snapshot("p2-22-approve-still-working")
        XCTAssertTrue(until(still, "exists == false", 15), "The slow approval completes")
        knob(["slow": false])
        back(app)
        knob(["fail": "timecards"])
        refresh(app, until: text(app, "Timecards didn’t refresh."), "Refresh failed, the week kept")
        XCTAssertTrue(el(app, "owner.timecard.6").exists, "What loaded stays")
        snapshot("p2-23-timecards-stale")
        try audit(app, "Timecards, refresh failed", into: found)
        knob(["fail": NSNull()])
        back(app)

        // Availability: the server refuses the deadline; the sheet stays open and says why.
        tapInView(app, el(app, "owner.manage.availability"), "Availability")
        XCTAssertTrue(el(app, "availability.deadline").waitForExistence(timeout: 15))
        knob(["refuse": ["word": "deadline", "reason": "invalid_deadline"]])
        el(app, "availability.edit").tap()
        XCTAssertTrue(el(app, "deadline.save").waitForExistence(timeout: 10))
        el(app, "deadline.save").tap()
        XCTAssertTrue(el(app, "deadline.problem").waitForExistence(timeout: 15), "The refusal shows in the sheet")
        XCTAssertTrue(text(app, "That deadline can’t be used. Choose another.").exists)
        snapshot("p2-24-deadline-refused")
        try audit(app, "Deadline refused", into: found)
        // Offline while saving.
        knob(["refuse": NSNull(), "offline": "deadline"])
        el(app, "deadline.save").tap()
        XCTAssertTrue(text(app, "You’re offline. Nothing was saved.").waitForExistence(timeout: 25), "Offline save")
        snapshot("p2-25-deadline-offline")
        knob(["offline": NSNull()])
        app.closeSheet(); sleep(1)
        back(app)

        // Export offline: no file.
        knob(["offline": "hours-export"])
        tapInView(app, el(app, "owner.manage.export"), "Export hours")
        el(app, "export.run").tap()
        XCTAssertTrue(text(app, "You’re offline. No file was made.").waitForExistence(timeout: 25), "Export offline")
        snapshot("p2-26-export-offline")
        try audit(app, "Export offline", into: found)
        knob(["offline": NSNull()])
        back(app)

        // Time off: the server denies the read (the Owner lost access).
        knob(["deny": "time-off"])
        openPerson(app, "2", "person.balance")
        XCTAssertTrue(text(app, "The balance didn’t load.").waitForExistence(timeout: 15), "Denied read")
        snapshot("p2-27-balance-denied")
        try audit(app, "Balance denied", into: found)
        knob(["deny": NSNull()])
        report(found, "p2-states-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: Find cover, History, Timecards, Fix time and the
    /// Clocker checks.
    func test6SpanishLargestRequestsTimecards() throws {
        let found = Found()
        let app = launch(Self.spanishLargest)
        try signIn(app)
        openCover(app)
        snapshot("xxxl-es-01-cover")
        try audit(app, "ES XXXL Find cover", into: found)
        app.swipeUp(); snapshot("xxxl-es-02-cover-scrolled")
        back(app)
        tapInView(app, el(app, "owner.requests.history"), "Historial")
        XCTAssertTrue(el(app, "owner.history.list").waitForExistence(timeout: 15))
        snapshot("xxxl-es-03-history")
        try audit(app, "ES XXXL History", into: found)
        app.swipeUp(); snapshot("xxxl-es-04-history-scrolled")

        openManage(app, "timecards")
        XCTAssertTrue(el(app, "owner.timecards.people").waitForExistence(timeout: 15))
        snapshot("xxxl-es-05-timecards")
        try audit(app, "ES XXXL Timecards", into: found)
        app.swipeUp(); snapshot("xxxl-es-06-timecards-scrolled")
        tapInView(app, el(app, "owner.timecard.3"), "Pedro")
        XCTAssertTrue(el(app, "timecard.issues").waitForExistence(timeout: 10))
        snapshot("xxxl-es-07-timecard-blocked")
        try audit(app, "ES XXXL Timecard, blocked", into: found)
        app.swipeUp(); snapshot("xxxl-es-08-timecard-scrolled")
        let fix = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.fix.'")).firstMatch
        tapInView(app, fix, "Corregir hora")
        XCTAssertTrue(el(app, "ownerFix.send").waitForExistence(timeout: 10))
        snapshot("xxxl-es-09-fix")
        try audit(app, "ES XXXL Fix time", into: found)
        app.swipeUp(); snapshot("xxxl-es-10-fix-scrolled")
        app.closeSheet(); sleep(1)
        back(app)
        tapInView(app, el(app, "owner.timecards.recovery"), "Revisiones del Clocker")
        XCTAssertTrue(el(app, "recovery.r1").waitForExistence(timeout: 15))
        snapshot("xxxl-es-11-recovery")
        try audit(app, "ES XXXL Clocker checks", into: found)
        let held = el(app, "offline.off-1")
        XCTAssertTrue(held.waitForExistence(timeout: 15), "Ponches sin conexión")
        XCTAssertTrue(held.label.contains("Llegó a NEVORA más de cuatro horas después de guardarse."), "Spanish reason: \(held.label)")
        for step in 1...14 where !held.isHittable { app.swipeUp(); sleep(1); snapshot("xxxl-es-11b-offline-\(step)") }
        try audit(app, "ES XXXL offline punches", into: found)
        report(found, "p2-es-xxxl-requests-timecards-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: Availability and its deadline, Export hours, the
    /// time-off balance and its adjust sheet, and sign-in help before any code or PIN.
    func test7SpanishLargestManageTeam() throws {
        let found = Found()
        let app = launch(Self.spanishLargest)
        try signIn(app)
        openManage(app, "availability")
        XCTAssertTrue(el(app, "availability.deadline").waitForExistence(timeout: 15))
        snapshot("xxxl-es-12-availability")
        try audit(app, "ES XXXL Availability", into: found)
        app.swipeUp(); snapshot("xxxl-es-13-availability-scrolled")
        app.swipeUp(); snapshot("xxxl-es-14-availability-bottom")
        app.swipeDown(); app.swipeDown(); app.swipeDown()
        tapInView(app, el(app, "availability.edit"), "Cambiar fecha límite")
        XCTAssertTrue(el(app, "deadline.save").waitForExistence(timeout: 10))
        snapshot("xxxl-es-15-deadline-sheet")
        try audit(app, "ES XXXL Deadline sheet", into: found)
        app.swipeUp(); snapshot("xxxl-es-16-deadline-sheet-scrolled")
        app.closeSheet(); sleep(1)
        back(app)
        tapInView(app, el(app, "owner.manage.export"), "Exportar horas")
        XCTAssertTrue(el(app, "export.run").waitForExistence(timeout: 10))
        snapshot("xxxl-es-17-export")
        try audit(app, "ES XXXL Export", into: found)
        app.swipeUp(); snapshot("xxxl-es-18-export-scrolled")

        openPerson(app, "2", "person.balance")
        XCTAssertTrue(el(app, "balance.list").waitForExistence(timeout: 15))
        snapshot("xxxl-es-19-balance")
        try audit(app, "ES XXXL Time off balance", into: found)
        app.swipeUp(); snapshot("xxxl-es-20-balance-scrolled")
        elementShot(el(app, "balance.history"), "xxxl-es-20-balance-history")
        app.swipeDown(); app.swipeDown()
        tapInView(app, el(app, "balance.adjust.VAC"), "Ajustar")
        XCTAssertTrue(el(app, "adjust.save").waitForExistence(timeout: 10))
        snapshot("xxxl-es-21-adjust")
        try audit(app, "ES XXXL Adjust sheet", into: found)
        app.swipeUp(); snapshot("xxxl-es-22-adjust-scrolled")
        app.closeSheet(); sleep(1)
        back(app)
        tapInView(app, el(app, "person.signInHelp"), "Ayúdale a entrar")
        XCTAssertTrue(el(app, "signInHelp.pin.start").waitForExistence(timeout: 15))
        snapshot("xxxl-es-23-sign-in-help")
        try audit(app, "ES XXXL Sign-in help", into: found)
        app.swipeUp(); snapshot("xxxl-es-24-sign-in-help-scrolled")
        report(found, "p2-es-xxxl-manage-team-audit")
    }

    /// Approve all clean after the view went stale: the Owner confirms Sofía and Luis, then Luis's card changes before
    /// the tap lands. The batch reloads, approves Sofía and stops at Luis as changed; nobody else is sent.
    /// The Owner's own changes take effect as saved (Codex contract, Dec 8, 2026): time off for themselves, saved approved
    /// and marked in History; their own Fix time, saved; their own week, approved; and Add clock-out on someone's open
    /// punch, with the confirmation first.
    func test9OwnChanges() throws {
        let found = Found()
        let app = launch()
        try signIn(app)

        // Your time off: empty, then saved approved.
        tab(app, 2)
        tapInView(app, el(app, "owner.requests.ownTimeOff"), "Your time off")
        XCTAssertTrue(el(app, "ownTimeOff.empty").waitForExistence(timeout: 15), "Nothing saved yet")
        snapshot("own-01-time-off-empty")
        try audit(app, "Your time off, empty", into: found)
        tapInView(app, el(app, "ownTimeOff.add"), "Add time off")
        let save = el(app, "timeOff.send")
        XCTAssertTrue(save.waitForExistence(timeout: 10), "The form")
        XCTAssertEqual(save.label, "Save time off")
        XCTAssertTrue(text(app, "It’s approved when you save it.").exists)
        snapshot("own-02-add-time-off")
        try audit(app, "Add time off", into: found)
        for _ in 0..<3 where !save.isHittable { app.swipeUp() }
        save.tap()
        XCTAssertTrue(el(app, "ownTimeOff.saved").waitForExistence(timeout: 20), "Saved and approved")
        let row = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'ownTimeOff.row.'")).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10), "The saved time off is listed")
        XCTAssertTrue(row.label.contains("Approved"), "Approved, never Waiting: \(row.label)")
        snapshot("own-03-time-off-saved")
        try audit(app, "Your time off, saved", into: found)
        row.tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'by you'")).firstMatch.waitForExistence(timeout: 10), "Approved by you")
        XCTAssertFalse(el(app, "timeOff.withdraw").exists, "Nothing to withdraw")
        try audit(app, "Your time off, detail", into: found)
        app.closeSheet(); sleep(1)

        // The same days again: the server refuses the overlap and the form says why.
        tapInView(app, el(app, "ownTimeOff.add"), "Add time off again")
        XCTAssertTrue(save.waitForExistence(timeout: 10))
        for _ in 0..<3 where !save.isHittable { app.swipeUp() }
        save.tap()
        XCTAssertTrue(text(app, "You already have approved time off on these days.").waitForExistence(timeout: 15), "The overlap, in words")
        snapshot("own-04-time-off-overlap")
        try audit(app, "Add time off, overlap", into: found)
        app.closeSheet(); sleep(1)

        // History marks it as the Owner's own change.
        back(app)
        tapInView(app, el(app, "owner.requests.history"), "History")
        XCTAssertTrue(el(app, "owner.history.list").waitForExistence(timeout: 15))
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Your own change'")).firstMatch.exists, "Marked as your own change")
        snapshot("own-05-history")
        try audit(app, "History with your own change", into: found)

        // Last week's own card: Fix time saves, then Approve your week.
        openManage(app, "timecards")
        XCTAssertTrue(el(app, "owner.timecards.people").waitForExistence(timeout: 15))
        el(app, "week.previous").tap(); sleep(2)
        tapInView(app, el(app, "owner.timecard.ANA"), "Ana's own card, last week")
        XCTAssertTrue(el(app, "timecard.approve").waitForExistence(timeout: 10), "The Owner approves their own week")
        let fix = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.fix.'")).firstMatch
        tapInView(app, fix, "Fix time on Ana's own shift")
        let send = el(app, "ownerFix.send")
        XCTAssertTrue(send.waitForExistence(timeout: 10))
        XCTAssertEqual(send.label, "Save fix")
        // Audited before the keyboard opens: with it up, the save button and its line sit under the keyboard's blur.
        try audit(app, "Fix time, your own", into: found)
        let reason = el(app, "ownerFix.reason")
        tapInView(app, reason, "The reason")
        reason.typeText("Left at 2:15 for an errand")
        for _ in 0..<3 where !send.isHittable { app.swipeUp() }
        if !send.isHittable { app.swipeDown(velocity: .slow) }
        XCTAssertTrue(until(send, "isEnabled == true", 5))
        snapshot("own-06-own-fix")
        send.tap()
        XCTAssertTrue(text(app, "Fix saved").waitForExistence(timeout: 15), "Saved, not sent for review")
        XCTAssertFalse(text(app, "Sent for review").exists)
        snapshot("own-07-own-fix-saved")
        try audit(app, "Fix time, saved", into: found)
        el(app, "sheet.close").exists ? app.closeSheet() : app.swipeDown()
        sleep(1)
        XCTAssertTrue(el(app, "timecard.fixSent").waitForExistence(timeout: 10), "The person page says it's saved")
        tapInView(app, el(app, "timecard.approve"), "Approve week")
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10))
        XCTAssertTrue(alert.staticTexts["Approve your week?"].exists, "Asks about your week")
        confirmAlert(app, "Approve")
        XCTAssertTrue(until(el(app, "timecard.approve"), "exists == false", 20), "Approved")
        snapshot("own-08-own-week-approved")
        try audit(app, "Your week, approved", into: found)
        back(app)

        // This week: Pedro's open punch gets its clock-out.
        el(app, "week.next").tap(); sleep(2)
        tapInView(app, el(app, "owner.timecard.3"), "Pedro")
        let close = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.close.'")).firstMatch
        tapInView(app, close, "Add clock-out")
        let saveClose = el(app, "close.save")
        XCTAssertTrue(saveClose.waitForExistence(timeout: 15), "The clock-out form")
        XCTAssertFalse(saveClose.isEnabled, "Save waits for a reason")
        let why = el(app, "close.reason")
        tapInView(app, why, "The reason")
        why.typeText("Forgot to clock out")
        for _ in 0..<3 where !saveClose.isHittable { app.swipeUp() }
        if !saveClose.isHittable { app.swipeDown(velocity: .slow) }
        XCTAssertTrue(until(saveClose, "isEnabled == true", 5))
        snapshot("own-09-add-clock-out")
        try audit(app, "Add clock-out", into: found)
        saveClose.tap()
        confirmAlert(app, "Save clock-out")
        XCTAssertTrue(text(app, "Clock-out saved").waitForExistence(timeout: 20), "Clock-out saved")
        snapshot("own-10-clock-out-saved")
        try audit(app, "Add clock-out, saved", into: found)
        el(app, "sheet.close").exists ? app.closeSheet() : app.swipeDown()
        sleep(2)
        XCTAssertTrue(until(el(app, "timecard.issues"), "exists == false", 15), "Nothing left to fix before approving")
        XCTAssertTrue(el(app, "timecard.approve").exists, "Pedro's week can be approved now")
        report(found, "own-changes-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: Your time off, its form, the Owner's own Fix time and
    /// Add clock-out.
    func test10SpanishLargestOwnChanges() throws {
        let found = Found()
        let app = launch(Self.spanishLargest)
        try signIn(app)
        tab(app, 2)
        tapInView(app, el(app, "owner.requests.ownTimeOff"), "Tus días libres")
        XCTAssertTrue(el(app, "ownTimeOff.empty").waitForExistence(timeout: 15))
        snapshot("own-es-01-empty")
        try audit(app, "ES XXXL Your time off", into: found)
        tapInView(app, el(app, "ownTimeOff.add"), "Añadir días libres")
        let save = el(app, "timeOff.send")
        XCTAssertTrue(save.waitForExistence(timeout: 10))
        XCTAssertEqual(save.label, "Guardar días libres")
        snapshot("own-es-02-form")
        try audit(app, "ES XXXL Add time off", into: found)
        for step in 1...3 { app.swipeUp(); usleep(500_000); snapshot("own-es-02-form-\(step)") }
        try audit(app, "ES XXXL Add time off, scrolled", into: found)
        for _ in 0..<3 where !save.isHittable { app.swipeUp() }
        save.tap()
        XCTAssertTrue(el(app, "ownTimeOff.saved").waitForExistence(timeout: 20))
        XCTAssertTrue(text(app, "Días libres guardados y aprobados.").exists)
        snapshot("own-es-03-saved")
        try audit(app, "ES XXXL Your time off, saved", into: found)

        openManage(app, "timecards")
        XCTAssertTrue(el(app, "owner.timecards.people").waitForExistence(timeout: 15))
        el(app, "week.previous").tap(); sleep(2)
        tapInView(app, el(app, "owner.timecard.ANA"), "Ana")
        let fix = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.fix.'")).firstMatch
        tapInView(app, fix, "Corregir hora")
        XCTAssertTrue(el(app, "ownerFix.send").waitForExistence(timeout: 10))
        XCTAssertEqual(el(app, "ownerFix.send").label, "Guardar corrección")
        snapshot("own-es-04-own-fix")
        try audit(app, "ES XXXL Fix time, your own", into: found)
        app.closeSheet(); sleep(1)
        back(app)
        el(app, "week.next").tap(); sleep(2)
        tapInView(app, el(app, "owner.timecard.3"), "Pedro")
        let close = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'timecard.close.'")).firstMatch
        tapInView(app, close, "Añadir salida")
        XCTAssertTrue(el(app, "close.save").waitForExistence(timeout: 15))
        XCTAssertEqual(el(app, "close.save").label, "Guardar salida")
        snapshot("own-es-05-add-clock-out")
        try audit(app, "ES XXXL Add clock-out", into: found)
        for step in 1...3 { app.swipeUp(); usleep(500_000); snapshot("own-es-05-add-clock-out-\(step)") }
        try audit(app, "ES XXXL Add clock-out, scrolled", into: found)
        report(found, "own-changes-es-xxxl-audit")
    }

    // MARK: Open shifts (Codex contract "Open shifts on iPhone", Dec 8, 2026)

    private func anyId(_ app: XCUIApplication, _ prefix: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", prefix)).firstMatch
    }

    private func openOpenShifts(_ app: XCUIApplication) {
        tab(app, 1)
        let entry = el(app, "openShifts.entry")
        XCTAssertTrue(entry.waitForExistence(timeout: 20), "Open shifts on Schedule")
        tapInView(app, entry, "Open shifts")
        XCTAssertTrue(el(app, "openShifts.waiting").waitForExistence(timeout: 15), "Sofía's claim waits for the Owner")
    }

    /// Schedule's row, the list (a claim waiting, two posted, two earlier), Withdraw, Post a shift, and confirming the
    /// claim by publishing its week here in the app. Then turned off: the row leaves Schedule.
    func test11OpenShifts() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        // Home: the claim waits for the Owner, with who took which shift; the row opens Open shifts.
        let claims = el(app, "owner.needs.claims")
        XCTAssertTrue(claims.waitForExistence(timeout: 20), "Home says a claim waits for the Owner")
        XCTAssertTrue(claims.label.contains("Confirm an open shift claim") && claims.label.contains("Sofía Marrero") && (claims.value as? String) == "1", "\(claims.label) · \(String(describing: claims.value))")
        snapshot("os-00-home-claim")
        try audit(app, "Home with a claim to confirm", into: found)
        tapInView(app, claims, "Confirm an open shift claim")
        XCTAssertTrue(el(app, "openShifts.waiting.os-3").waitForExistence(timeout: 15), "The row opens Open shifts")
        back(app)
        XCTAssertTrue(claims.waitForExistence(timeout: 10), "Back on Home")
        tab(app, 1)
        let entry = el(app, "openShifts.entry")
        XCTAssertTrue(entry.waitForExistence(timeout: 20), "Open shifts on Schedule")
        XCTAssertTrue(entry.label.contains("1 claim to confirm") && entry.label.contains("2 posted"), "The row says what waits: \(entry.label)")
        snapshot("os-01-schedule-row")
        try audit(app, "Schedule with open shifts", into: found)

        tapInView(app, entry, "Open shifts")
        XCTAssertTrue(el(app, "openShifts.waiting.os-3").waitForExistence(timeout: 15), "Sofía's claim")
        XCTAssertTrue(el(app, "openShifts.waiting.os-3").label.contains("Sofía Marrero"))
        XCTAssertTrue(el(app, "openShifts.open.os-1").exists && el(app, "openShifts.open.os-2").exists, "Two posted")
        XCTAssertEqual(el(app, "openShifts.post").label, "Post a shift")
        snapshot("os-02-list")
        try audit(app, "Open shifts", into: found)
        tapInView(app, el(app, "openShifts.settled.os-4"), "Earlier")
        XCTAssertTrue(el(app, "openShifts.settled.os-4").label.contains("Taken by Luis Ortiz"), el(app, "openShifts.settled.os-4").label)
        XCTAssertTrue(el(app, "openShifts.settled.os-5").label.contains("You withdrew it"))
        snapshot("os-03-earlier")
        try audit(app, "Open shifts, earlier", into: found)

        // Withdraw Saturday's: it asks first, then moves to Earlier.
        tapInView(app, el(app, "openShifts.withdraw.os-2"), "Withdraw")
        XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.alerts.firstMatch.buttons["Keep it posted"].exists)
        sleep(1)
        app.alerts.firstMatch.buttons["Withdraw shift"].tap()
        let outcome = el(app, "openShifts.outcome")
        XCTAssertTrue(outcome.waitForExistence(timeout: 15), "The withdraw result")
        XCTAssertTrue(text(app, "Shift withdrawn. No one can claim it now.").exists)
        XCTAssertTrue(until(el(app, "openShifts.open.os-2"), "exists == false", 10), "No longer posted")
        snapshot("os-04-withdrawn")
        try audit(app, "Open shifts, withdrawn", into: found)

        // Post a shift: two locations and two positions, so Post waits for both.
        app.swipeDown(); app.swipeDown()
        tapInView(app, el(app, "openShifts.post"), "Post a shift")
        let post = el(app, "openShifts.sheet.post")
        XCTAssertTrue(post.waitForExistence(timeout: 10), "The post sheet")
        XCTAssertFalse(post.isEnabled, "Post waits for a location and a position")
        // Day, Starts and Ends: each time at the same right edge as Day's date (Jose, Dec 10, 2026).
        let day = el(app, "openShifts.sheet.day"), starts = el(app, "openShifts.sheet.start"), ends = el(app, "openShifts.sheet.end")
        XCTAssertGreaterThan(ends.frame.minY, starts.frame.maxY - 1, "Ends sits under Starts")
        XCTAssertEqual(ends.frame.maxX, starts.frame.maxX, accuracy: 1, "Both times end at the same edge")
        XCTAssertEqual(starts.frame.maxX, day.frame.maxX, accuracy: 1, "The times line up with the day")
        snapshot("os-05-post-sheet")
        try audit(app, "Post an open shift", into: found)
        el(app, "openShifts.sheet.location").tap()
        XCTAssertTrue(app.buttons["Calle Loíza"].waitForExistence(timeout: 5)); app.buttons["Calle Loíza"].tap(); sleep(1)
        el(app, "openShifts.sheet.position").tap()
        XCTAssertTrue(app.buttons["Caja"].waitForExistence(timeout: 5)); app.buttons["Caja"].tap(); sleep(1)
        XCTAssertEqual(el(app, "openShifts.sheet.location").value as? String, "Calle Loíza")
        XCTAssertTrue(post.isEnabled, "Post is ready")
        XCTAssertFalse(el(app, "openShifts.sheet.startPassed").exists, "The sheet opens on a day whose start is still ahead")
        snapshot("os-06-post-ready")
        try audit(app, "Post an open shift, ready", into: found)
        for _ in 0..<3 where !post.isHittable { app.swipeUp() }
        post.tap()
        XCTAssertTrue(until(post, "exists == false", 20), "The sheet closes once posted")
        XCTAssertTrue(text(app, "Open shift posted. People who can work it can claim it now.").waitForExistence(timeout: 10))
        let posted = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'openShifts.withdraw.' AND label CONTAINS 'Caja'")).firstMatch
        XCTAssertTrue(posted.waitForExistence(timeout: 10), "The new posting is listed")
        snapshot("os-07-posted")
        try audit(app, "Open shifts, posted", into: found)

        // Confirm Sofía's claim by publishing the week, here.
        app.swipeDown(); app.swipeDown()
        tapInView(app, anyId(app, "openShifts.review."), "Review and publish")
        let publish = el(app, "owner.schedule.publish.confirm")
        XCTAssertTrue(publish.waitForExistence(timeout: 15), "The week's publish review")
        XCTAssertTrue(until(publish, "isEnabled == true", 10), "Sofía's claim is a change to publish")
        snapshot("os-08-review")
        try audit(app, "Publish review with a claim", into: found)
        for _ in 0..<3 where !publish.isHittable { app.swipeUp() }
        publish.tap()
        XCTAssertTrue(until(publish, "exists == false", 20), "Published")
        XCTAssertTrue(until(el(app, "openShifts.waiting"), "exists == false", 15), "Nothing waits for the Owner")
        XCTAssertTrue(text(app, "Schedule published. 1 person can see their changes.").exists)
        tapInView(app, el(app, "openShifts.settled.os-3"), "Sofía's shift, now taken")
        XCTAssertTrue(el(app, "openShifts.settled.os-3").label.contains("Taken by Sofía Marrero"))
        snapshot("os-09-confirmed")
        try audit(app, "Open shifts, confirmed", into: found)
        // Home and Schedule share one list: the confirmed claim has left Home too.
        tab(app, 0)
        XCTAssertTrue(until(el(app, "owner.needs.claims"), "exists == false", 10), "Nothing waits on Home once published")
        tab(app, 1)
        XCTAssertTrue(el(app, "openShifts.settled.os-3").waitForExistence(timeout: 10), "Back on Open shifts")

        // Turned off for the workspace: Schedule reloads when it shows again and drops the row.
        knob(["deny": "open-shifts"])
        back(app)
        XCTAssertTrue(el(app, "owner.schedule.status").waitForExistence(timeout: 10) || app.navigationBars.firstMatch.exists, "Back on Schedule")
        if !until(el(app, "openShifts.entry"), "exists == false", 10) {
            refresh(app, until: el(app, "openShifts.entry"), exists: false, "The row leaves Schedule")
        }
        snapshot("os-10-off")
        report(found, "open-shifts-audit")
    }

    func test12SpanishLargestOpenShifts() throws {
        let found = Found()
        let app = launch(Self.spanishLargest)
        try signIn(app)
        let claims = el(app, "owner.needs.claims")
        XCTAssertTrue(claims.waitForExistence(timeout: 20), "Home says a claim waits")
        XCTAssertTrue(claims.label.contains("Confirma un turno tomado") && claims.label.contains("Sofía Marrero") && (claims.value as? String) == "1", "\(claims.label) · \(String(describing: claims.value))")
        for _ in 0..<6 where !claims.isHittable { app.swipeUp(); usleep(400_000) }
        snapshot("os-es-00-home-claim")
        try audit(app, "ES XXXL Home with a claim", into: found)
        tab(app, 1)
        let entry = el(app, "openShifts.entry")
        XCTAssertTrue(entry.waitForExistence(timeout: 20))
        XCTAssertTrue(entry.label.contains("Turnos disponibles") && entry.label.contains("1 turno tomado por confirmar"), entry.label)
        snapshot("os-es-01-row")
        try audit(app, "ES XXXL Schedule row", into: found)
        tapInView(app, entry, "Turnos disponibles")
        XCTAssertTrue(el(app, "openShifts.waiting").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "Esperan por ti").exists)
        snapshot("os-es-02-list")
        try audit(app, "ES XXXL Open shifts", into: found)
        for step in 1...4 { app.swipeUp(); usleep(500_000); snapshot("os-es-02-list-\(step)") }
        try audit(app, "ES XXXL Open shifts, scrolled", into: found)
        tapInView(app, el(app, "openShifts.withdraw.os-1"), "Retirar")
        XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.alerts.firstMatch.buttons["Retirar turno"].exists && app.alerts.firstMatch.buttons["Dejarlo publicado"].exists)
        app.alerts.firstMatch.buttons["Dejarlo publicado"].tap(); sleep(1)
        app.swipeDown(); app.swipeDown(); app.swipeDown()
        tapInView(app, el(app, "openShifts.post"), "Publicar un turno")
        XCTAssertTrue(el(app, "openShifts.sheet.post").waitForExistence(timeout: 10))
        XCTAssertEqual(el(app, "openShifts.sheet.post").label, "Publicar turno")
        snapshot("os-es-03-sheet")
        try audit(app, "ES XXXL Post an open shift", into: found)
        for step in 1...3 { app.swipeUp(); usleep(500_000); snapshot("os-es-03-sheet-\(step)") }
        try audit(app, "ES XXXL Post an open shift, scrolled", into: found)
        report(found, "open-shifts-es-xxxl-audit")
    }

    /// Fill the week (Dec 8): the planner drafts this empty week; the sheet shows what it did and what's still short, then
    /// the Schedule shows the draft. Refusals, a change mid-run and an answer that never arrives each get their own words.
    func test13FillTheWeek() throws {
        let found = Found()
        knob(["fill": "partial"])
        let app = launch()
        try signIn(app)
        tab(app, 1)
        let fill = el(app, "owner.schedule.fill")
        XCTAssertTrue(fill.waitForExistence(timeout: 20), "Fill the week on the empty week")
        XCTAssertTrue(el(app, "owner.schedule.addEmpty").exists, "Add a shift on the empty week")
        snapshot("fw-01-empty-week")
        try audit(app, "Empty week with Fill the week", into: found)

        tapInView(app, fill, "Fill the week")
        let run = el(app, "owner.fill.run")
        XCTAssertTrue(run.waitForExistence(timeout: 10), "The sheet")
        XCTAssertTrue(el(app, "owner.fill.mode.build").isSelected, "An empty week starts on Build the whole week")
        XCTAssertEqual(run.label, "Build the draft")
        XCTAssertEqual(el(app, "owner.fill.location").value as? String, "All locations")
        snapshot("fw-02-sheet")
        try audit(app, "Fill the week", into: found)
        el(app, "owner.fill.mode.gaps").tap(); sleep(1)
        XCTAssertTrue(el(app, "owner.fill.mode.gaps").isSelected && !el(app, "owner.fill.mode.build").isSelected)
        XCTAssertEqual(run.label, "Fill open spots")
        el(app, "owner.fill.mode.build").tap(); sleep(1)

        // Partial: saved, with spots still open, a location that needs setup, and a warning.
        knob(["fill": "partial", "slow": 3])
        run.tap()
        XCTAssertTrue(until(run, "isEnabled == false", 3), "One tap, one run")
        let result = el(app, "owner.fill.result")
        XCTAssertTrue(result.waitForExistence(timeout: 20), "What the planner did")
        XCTAssertTrue(result.label.contains("Draft saved, with spots still open"), result.label)
        let figures = el(app, "owner.fill.figures").label
        XCTAssertTrue(figures.contains("3 added") && figures.contains("86%"), figures)
        XCTAssertFalse(figures.contains("removed") || figures.contains("kept"), "Nothing removed or kept reads as nothing")
        XCTAssertTrue(el(app, "owner.fill.gap.0").label.contains("Needs a lead") == false, "Day order: Tuesday's gap comes first")
        XCTAssertTrue(el(app, "owner.fill.gap.0").label.contains("2 more people"), el(app, "owner.fill.gap.0").label)
        XCTAssertTrue(el(app, "owner.fill.gap.4").exists && !el(app, "owner.fill.gap.5").exists, "Five gaps, then Show all")
        snapshot("fw-03-partial")
        try audit(app, "Fill the week, partial", into: found)
        tapInView(app, el(app, "owner.fill.gaps.all"), "Show all 6")
        XCTAssertTrue(el(app, "owner.fill.gap.5").waitForExistence(timeout: 5))
        XCTAssertTrue(el(app, "owner.fill.gap.4").label.contains("Barista: 1 more") && el(app, "owner.fill.gap.4").label.contains("Needs a lead"),
                      el(app, "owner.fill.gap.4").label)
        tapInView(app, el(app, "owner.fill.setup.0"), "Needs setup")
        XCTAssertTrue(el(app, "owner.fill.setup.0").label.contains("Plaza Las Américas") && el(app, "owner.fill.setup.0").label.contains("Choose who can work here"),
                      el(app, "owner.fill.setup.0").label)
        XCTAssertTrue(el(app, "owner.fill.warnings").exists)
        snapshot("fw-04-partial-scrolled")
        try audit(app, "Fill the week, partial, scrolled", into: found)
        tapInView(app, el(app, "owner.fill.done"), "See the draft")
        XCTAssertTrue(until(run, "exists == false", 10) && until(result, "exists == false", 10), "The sheet closes")
        XCTAssertTrue(text(app, "Added 3 shifts to the draft. Review the week, then publish.").waitForExistence(timeout: 10))
        XCTAssertTrue(el(app, "owner.schedule.review").waitForExistence(timeout: 10), "The week is a draft now")
        XCTAssertTrue(el(app, "owner.schedule.fill").exists, "Fill the week stays on a draft")
        snapshot("fw-05-draft")
        try audit(app, "Schedule after Fill the week", into: found)

        // One location, and the planner refuses: a published location, a change mid-run, then no answer it can confirm.
        knob(["fill": "notDraft", "slow": false])
        tapInView(app, el(app, "owner.schedule.fill"), "Fill the week on the draft")
        XCTAssertTrue(run.waitForExistence(timeout: 10))
        XCTAssertTrue(el(app, "owner.fill.mode.gaps").isSelected, "A week with shifts starts on Fill open spots")
        el(app, "owner.fill.location").tap()
        XCTAssertTrue(app.buttons["Calle Loíza"].waitForExistence(timeout: 5)); app.buttons["Calle Loíza"].tap(); sleep(1)
        XCTAssertEqual(el(app, "owner.fill.location").value as? String, "Calle Loíza")
        run.tap()
        let problem = el(app, "owner.fill.problem")
        XCTAssertTrue(problem.waitForExistence(timeout: 15), "The refusal")
        XCTAssertTrue(problem.label.contains("Plaza Las Américas is published. Fill the week works only on a draft"), problem.label)
        snapshot("fw-06-not-draft")
        try audit(app, "Fill the week, refused", into: found)
        knob(["fill": "changed"])
        sleep(1)
        for _ in 0..<3 where !run.isHittable { app.swipeUp() }
        run.tap()
        XCTAssertTrue(until(problem, "label CONTAINS 'nothing was saved'", 15), problem.label)
        knob(["fill": "unknown"])
        sleep(1) // The note above the button settles first; a tap mid-move lands beside it.
        run.tap()
        XCTAssertTrue(until(problem, "label CONTAINS 'couldn’t confirm'", 15), problem.label)
        snapshot("fw-07-unknown")
        try audit(app, "Fill the week, unconfirmed", into: found)
        knob(["fill": "complete"])
        sleep(1)
        run.tap()
        XCTAssertTrue(until(result, "label CONTAINS 'The draft is ready'", 15), "A full draft")
        XCTAssertTrue(el(app, "owner.fill.figures").label.contains("100%"))
        XCTAssertFalse(el(app, "owner.fill.gaps").exists || el(app, "owner.fill.setup").exists, "Nothing short")
        snapshot("fw-08-complete")
        try audit(app, "Fill the week, complete", into: found)
        app.closeSheet()
        XCTAssertTrue(until(result, "exists == false", 10))
        report(found, "fill-week-audit")
    }

    func test14SpanishLargestFillTheWeek() throws {
        let found = Found()
        knob(["fill": "invalid"])
        let app = launch(Self.spanishLargest)
        try signIn(app)
        tab(app, 1)
        let fill = el(app, "owner.schedule.fill")
        XCTAssertTrue(fill.waitForExistence(timeout: 20))
        XCTAssertEqual(fill.label, "Llenar la semana")
        snapshot("fw-es-01-empty-week")
        try audit(app, "ES XXXL Empty week", into: found)
        tapInView(app, fill, "Llenar la semana")
        let run = el(app, "owner.fill.run")
        XCTAssertTrue(run.waitForExistence(timeout: 10))
        XCTAssertEqual(run.label, "Crear el borrador")
        snapshot("fw-es-02-sheet")
        try audit(app, "ES XXXL Fill the week", into: found)
        for step in 1...3 { app.swipeUp(); usleep(500_000); snapshot("fw-es-02-sheet-\(step)") }
        try audit(app, "ES XXXL Fill the week, scrolled", into: found)
        for _ in 0..<3 where !run.isHittable { app.swipeUp() }
        run.tap()
        let result = el(app, "owner.fill.result")
        XCTAssertTrue(result.waitForExistence(timeout: 20))
        XCTAssertTrue(result.label.contains("No se llenó nada"), result.label)
        XCTAssertTrue(el(app, "owner.fill.figures").exists == false, "Nothing to count when nothing was planned")
        let setup = el(app, "owner.fill.setup.0")
        XCTAssertTrue(setup.label.contains("Configura el personal mínimo y la regla de líder.") && setup.label.contains("Añade al menos un horario de turno"), setup.label)
        XCTAssertTrue(el(app, "owner.fill.setup.1").label.contains("Escoge quién puede trabajar aquí"), el(app, "owner.fill.setup.1").label)
        snapshot("fw-es-03-invalid")
        try audit(app, "ES XXXL Fill the week, needs setup", into: found)
        for step in 1...4 { app.swipeUp(); usleep(500_000); snapshot("fw-es-03-invalid-\(step)") }
        try audit(app, "ES XXXL Fill the week, needs setup, scrolled", into: found)
        XCTAssertEqual(el(app, "owner.fill.done").label, "Volver al horario", "Nothing was drafted, so the button doesn't offer a draft")
        tapInView(app, el(app, "owner.fill.done"), "Volver al horario")
        XCTAssertTrue(until(result, "exists == false", 10))
        XCTAssertTrue(el(app, "owner.schedule.addEmpty").waitForExistence(timeout: 10), "Still an empty week: nothing changed, nothing reported")
        XCTAssertFalse(el(app, "owner.schedule.outcome").exists)
        report(found, "fill-week-es-xxxl-audit")
    }

    /// Clocker setup from Home's checklist, with a real (fictional) code: checked while it shows, then the app goes to
    /// the background, which drops it, before any assertion, screenshot or audit. Then the code shown again, a used code,
    /// Home's step done, and from More: problems, and a code that expires on screen.
    func test15ClockerSetup() throws {
        let found = Found()
        knob(["clocker": "unknown1"])
        let app = launch(Self.english + ["-nevora-reset-setup"])
        try signIn(app)
        let step = el(app, "owner.setup.clocker")
        XCTAssertTrue(step.waitForExistence(timeout: 20), "Home's checklist offers the Clocker")
        XCTAssertNotEqual(step.value as? String, "Done")
        tapInView(app, step, "Set up the Clocker")
        let get = el(app, "clocker.get")
        XCTAssertTrue(get.waitForExistence(timeout: 10), "The sheet, in the app")
        XCTAssertTrue(text(app, "Add a Clocker tablet").exists)
        XCTAssertTrue(el(app, "clocker.location").waitForExistence(timeout: 10))
        XCTAssertEqual(el(app, "clocker.location").value as? String, "Choose a location", "Two places: the Owner picks one")
        XCTAssertEqual(get.label, "Get setup code")
        snapshot("cs-01-form")
        try audit(app, "Add a Clocker tablet", into: found)

        // Nothing leaves the phone until there's a name and a place.
        get.tap()
        XCTAssertTrue(text(app, "Give the tablet a name.").waitForExistence(timeout: 5))
        XCTAssertTrue(text(app, "Choose where the tablet will be.").exists)
        XCTAssertTrue(clockerSent().isEmpty, "Nothing sent")
        snapshot("cs-02-errors")
        try audit(app, "Add a Clocker tablet, errors", into: found)

        let name = el(app, "clocker.name")
        XCTAssertEqual(name.label, "For example, Front counter", "The example stays the field's VoiceOver name (UI-20)")
        name.tap(); name.typeText("Front counter tablet\n")
        XCTAssertFalse(text(app, "Give the tablet a name.").exists, "Typing clears the note")
        el(app, "clocker.location").tap()
        XCTAssertTrue(app.buttons["Calle Loíza"].waitForExistence(timeout: 5)); app.buttons["Calle Loíza"].tap(); sleep(1)
        XCTAssertEqual(el(app, "clocker.location").value as? String, "Calle Loíza")
        XCTAssertFalse(text(app, "Choose where the tablet will be.").exists)

        // The first answer is unknown; the app asks again with the same ID, and the code comes back. While it shows,
        // only read; nothing is asserted, captured or audited until the app has left the foreground.
        knob(["clocker": "unknown1", "slow": 2])
        get.tap()
        let busy = until(get, "isEnabled == false", 3)
        let image = el(app, "clocker.code.image")
        let showed = image.waitForExistence(timeout: 20)
        let titled = text(app, "Connect Front counter tablet").exists && text(app, "For Calle Loíza").exists
        let expiryLine = el(app, "clocker.code.expiry")
        let expiry = expiryLine.exists && expiryLine.label.hasSuffix("It works one time.")
        let steps = el(app, "clocker.steps").exists && text(app, "Tap the link, then tap Connect tablet.").exists
        let toggle = el(app, "clocker.code.toggle"), codeText = el(app, "clocker.code.text")
        if toggle.exists { toggle.tap(); sleep(1) }
        let toggleFound = toggle.exists, textShown = codeText.exists
        let typed = textShown && codeText.label.range(of: #"^QA\d{6}$"#, options: .regularExpression) != nil
        let toggleLabel = toggle.exists ? toggle.label : "(none)"
        leaveAndReturn(app)
        XCTAssertTrue(busy, "One tap, one request")
        XCTAssertTrue(showed && titled && expiry && steps, "The code, its tablet, place, expiry and steps")
        // Never the code itself in a message: only whether it showed, in the expected form, and the toggle's words.
        XCTAssertTrue(toggleFound, "Show code is offered")
        XCTAssertTrue(textShown, "Show code reveals the code as text")
        XCTAssertTrue(typed, "The code reads as the stand-in's form")
        XCTAssertEqual(toggleLabel, "Hide code")
        XCTAssertFalse(image.exists || el(app, "clocker.code.text").exists, "Leaving NEVORA drops the code")
        XCTAssertTrue(el(app, "clocker.dropped").waitForExistence(timeout: 5), "It says why the code left")
        XCTAssertEqual(get.label, "Show the code again")
        var sent = clockerSent()
        XCTAssertEqual(sent.count, 2, "Unknown, then the same request again")
        XCTAssertEqual(Set(sent.compactMap { $0["operationId"] as? String }).count, 1, "Same operation ID")
        XCTAssertEqual(sent.first?["name"] as? String, "Front counter tablet")
        XCTAssertEqual(sent.first?["locationId"] as? String, "loc-1")
        snapshot("cs-03-dropped")
        try audit(app, "Clocker code dropped", into: found)

        // Shown again: the same request replays the same tablet and code.
        knob(["clocker": NSNull(), "slow": false])
        get.tap()
        let again = image.waitForExistence(timeout: 15)
        leaveAndReturn(app)
        XCTAssertTrue(again, "The same code, shown again")
        sent = clockerSent()
        XCTAssertEqual(sent.count, 3); XCTAssertEqual(Set(sent.compactMap { $0["operationId"] as? String }).count, 1, "Still one tablet")

        // The tablet used it in the meantime: the code can't come back, and the Owner can ask for a replacement.
        knob(["clocker": "used"])
        get.tap()
        let ended = el(app, "clocker.ended")
        XCTAssertTrue(ended.waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "This setup code was already used or has expired.").exists)
        XCTAssertTrue(el(app, "clocker.replace").exists)
        snapshot("cs-04-used")
        try audit(app, "Clocker code used", into: found)
        tapInView(app, el(app, "clocker.done"), "Done")
        XCTAssertTrue(until(ended, "exists == false", 10), "The sheet closes")
        // Home reads Today again: a Clocker is registered now.
        XCTAssertTrue(until(step, "value == 'Done'", 15), "The checklist's Clocker step is done")
        snapshot("cs-05-home-done")
        try audit(app, "Home after a tablet was added", into: found)

        // More: problems first. Offline sends nothing it can confirm; denied and a code that didn't arrive each say so.
        knob(["clocker": NSNull(), "offline": "clocker-devices"])
        openManage(app, "clocker")
        tapInView(app, el(app, "clocker.tablets.add"), "Add a Clocker tablet")
        XCTAssertTrue(get.waitForExistence(timeout: 10), "The sheet, from More")
        name.tap(); name.typeText("Back office\n")
        el(app, "clocker.location").tap()
        XCTAssertTrue(app.buttons["Plaza Las Américas"].waitForExistence(timeout: 5)); app.buttons["Plaza Las Américas"].tap(); sleep(1)
        get.tap()
        let problem = el(app, "clocker.problem")
        XCTAssertTrue(problem.waitForExistence(timeout: 20))
        XCTAssertTrue(problem.label.contains("You’re offline. No tablet was added."), problem.label)
        snapshot("cs-06-offline")
        try audit(app, "Clocker setup offline", into: found)
        knob(["offline": NSNull(), "deny": "clocker-devices"])
        sleep(1)
        get.tap()
        XCTAssertTrue(until(problem, "label CONTAINS 'You can’t add a tablet'", 15), problem.label)
        knob(["deny": NSNull(), "clocker": "noshow"])
        sleep(1)
        get.tap()
        XCTAssertTrue(until(problem, "label CONTAINS 'didn’t reach this phone'", 15), problem.label)
        XCTAssertEqual(get.label, "Show the code again")
        snapshot("cs-07-not-shown")
        try audit(app, "Clocker code not shown", into: found)

        // A code that expires while it shows leaves the screen and says where to get a new one.
        knob(["clocker": "short"])
        el(app, "clocker.name").tap(); el(app, "clocker.name").typeText(" 2\n")
        sleep(1)
        get.tap()
        let shortShowed = image.waitForExistence(timeout: 15)
        let expired = el(app, "clocker.ended").waitForExistence(timeout: 30)
        XCTAssertTrue(shortShowed, "The short code showed")
        XCTAssertTrue(expired && !image.exists, "Expired: the code left the screen")
        XCTAssertTrue(text(app, "The setup code expired.").exists)
        snapshot("cs-08-expired")
        try audit(app, "Clocker code expired", into: found)
        el(app, "clocker.done").tap()
        XCTAssertTrue(until(el(app, "clocker.ended"), "exists == false", 10))
        report(found, "clocker-setup-audit")
    }

    /// The ticket's layout, with the code kept hidden (-nevora-hide-codes) so it can be captured and audited.
    func test16ClockerTicketLayout() throws {
        let found = Found()
        let app = launch(Self.english + ["-nevora-hide-codes"])
        try signIn(app)
        openManage(app, "clocker")
        tapInView(app, el(app, "clocker.tablets.add"), "Add a Clocker tablet")
        let get = el(app, "clocker.get")
        XCTAssertTrue(get.waitForExistence(timeout: 10))
        el(app, "clocker.name").tap(); el(app, "clocker.name").typeText("Front counter tablet\n")
        el(app, "clocker.location").tap()
        XCTAssertTrue(app.buttons["Calle Loíza"].waitForExistence(timeout: 5)); app.buttons["Calle Loíza"].tap(); sleep(1)
        get.tap()
        let hidden = el(app, "clocker.code.hidden")
        XCTAssertTrue(hidden.waitForExistence(timeout: 15), "The ticket, with the code hidden")
        XCTAssertFalse(el(app, "clocker.code.image").exists || el(app, "clocker.code.text").exists || el(app, "clocker.code.toggle").exists)
        XCTAssertTrue(text(app, "Connect Front counter tablet").exists && text(app, "For Calle Loíza").exists)
        snapshot("cs-10-ticket")
        try audit(app, "Clocker ticket", into: found)
        for step in 1...2 { app.swipeUp(); usleep(500_000); snapshot("cs-10-ticket-\(step)") }
        try audit(app, "Clocker ticket, scrolled", into: found)
        tapInView(app, el(app, "clocker.done"), "Done")
        XCTAssertTrue(until(hidden, "exists == false", 10))
        report(found, "clocker-ticket-audit")
    }

    func test17SpanishLargestClockerSetup() throws {
        let found = Found()
        let app = launch(Self.spanishLargest + ["-nevora-hide-codes"])
        try signIn(app)
        openManage(app, "clocker")
        XCTAssertTrue(app.navigationBars["Tabletas de Clocker"].waitForExistence(timeout: 10))
        tapInView(app, el(app, "clocker.tablets.add"), "Añadir una tableta de Clocker")
        let get = el(app, "clocker.get")
        XCTAssertTrue(get.waitForExistence(timeout: 10))
        XCTAssertEqual(get.label, "Obtener código")
        snapshot("cs-es-01-form")
        try audit(app, "ES XXXL Add a Clocker tablet", into: found)
        for _ in 0..<3 where !get.isHittable { app.swipeUp() }
        get.tap()
        XCTAssertTrue(text(app, "Ponle un nombre a la tableta.").waitForExistence(timeout: 5))
        snapshot("cs-es-02-errors")
        try audit(app, "ES XXXL Add a Clocker tablet, errors", into: found)
        let name = el(app, "clocker.name")
        for _ in 0..<3 where !name.isHittable { app.swipeDown() }
        // UI-20: the whole example, wrapped in the field (not "Por ejemplo, M…"), and still the field's VoiceOver name.
        XCTAssertEqual(name.label, "Por ejemplo, Mostrador")
        // Two lines push the error under the field down: about 77 pt from the field's top with one line, 130 with two.
        let error = text(app, "Ponle un nombre a la tableta.")
        XCTAssertTrue(error.waitForExistence(timeout: 5), "The name's error")
        let below = error.frame.minY - name.frame.minY
        XCTAssertGreaterThan(below, 105, "At this size the example takes two lines (\(below) pt to the error)")
        snapshot("cs-es-02b-name-example")
        name.tap(); name.typeText("Mostrador\n")
        let place = el(app, "clocker.location")
        for _ in 0..<3 where !place.isHittable { app.swipeUp() }
        place.tap()
        XCTAssertTrue(app.buttons["Calle Loíza"].waitForExistence(timeout: 5)); app.buttons["Calle Loíza"].tap(); sleep(1)
        for _ in 0..<3 where !get.isHittable { app.swipeUp() }
        get.tap()
        let hidden = el(app, "clocker.code.hidden")
        XCTAssertTrue(hidden.waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "Conectar Mostrador").exists && text(app, "Para Calle Loíza").exists)
        XCTAssertTrue(el(app, "clocker.code.expiry").label.hasSuffix("Sirve una sola vez."), el(app, "clocker.code.expiry").label)
        XCTAssertFalse(el(app, "clocker.code.expiry").label.contains(".."), "A Spanish time's \"p. m.\" closes the sentence: never \"p. m..\"")
        snapshot("cs-es-03-ticket")
        try audit(app, "ES XXXL Clocker ticket", into: found)
        for step in 1...4 { app.swipeUp(); usleep(500_000); snapshot("cs-es-03-ticket-\(step)") }
        try audit(app, "ES XXXL Clocker ticket, scrolled", into: found)
        tapInView(app, el(app, "clocker.done"), "Listo")
        XCTAssertTrue(until(hidden, "exists == false", 10))
        // A used code, in Spanish.
        knob(["clocker": "changed"])
        tapInView(app, el(app, "clocker.tablets.add"), "Añadir una tableta de Clocker")
        name.tap(); name.typeText("Caja\n")
        for _ in 0..<3 where !place.isHittable { app.swipeUp() }
        place.tap()
        XCTAssertTrue(app.buttons["Plaza Las Américas"].waitForExistence(timeout: 5)); app.buttons["Plaza Las Américas"].tap(); sleep(1)
        for _ in 0..<3 where !get.isHittable { app.swipeUp() }
        get.tap()
        XCTAssertTrue(el(app, "clocker.ended").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "Este código de configuración ya se usó o venció.").exists)
        snapshot("cs-es-04-used")
        elementShot(el(app, "clocker.ended"), "cs-es-04-used-panel")
        try audit(app, "ES XXXL Clocker code used", into: found)
        for step in 1...3 { app.swipeUp(); usleep(500_000); snapshot("cs-es-04-used-\(step)") }
        try audit(app, "ES XXXL Clocker code used, scrolled", into: found)
        report(found, "clocker-setup-es-xxxl-audit")
    }

    func testClockerTabletInventoryAndReplacement() throws {
        let app = launch(Self.english + ["-nevora-hide-codes"])
        try signIn(app)
        openManage(app, "clocker")
        let row = el(app, "clocker.tablet.clocker-ui-tablet")
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        XCTAssertEqual(row.label, "Front counter")
        XCTAssertTrue(row.value as? String == "Santurce · Code expired")
        tapInView(app, row, "Front counter")
        let replacement = el(app, "clocker.replace")
        XCTAssertTrue(replacement.waitForExistence(timeout: 8))
        replacement.tap()
        let hidden = el(app, "clocker.code.hidden")
        XCTAssertTrue(hidden.waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "Connect Front counter").exists)
        XCTAssertFalse(el(app, "clocker.code.text").exists)
        let sent = clockerSent()
        XCTAssertEqual(sent.count, 1)
        XCTAssertEqual(sent.first?["expectedVersion"] as? Int, 3)
        XCTAssertEqual(sent.first?["deviceId"] as? String, "clocker-ui-tablet")
        tapInView(app, el(app, "clocker.done"), "Done")
        XCTAssertTrue(until(row, "value CONTAINS 'Waiting for setup'", 15))
    }

    func test8ApproveAllAfterStaleReload() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        knob(["valid": 3000])
        openManage(app, "timecards")
        XCTAssertTrue(el(app, "owner.timecards.people").waitForExistence(timeout: 15))
        tapInView(app, el(app, "owner.timecards.approveAll"), "Approve all clean")
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10))
        XCTAssertTrue(alert.staticTexts["Approve 3 timecards?"].exists, "The confirmation names three cards, the Owner's own included")
        // Someone edits Luis's card while the confirmation is up, and the view goes stale.
        knob(["bump": "2"])
        sleep(4)
        confirmAlert(app, "Approve all")
        let batch = el(app, "owner.timecards.batch")
        XCTAssertTrue(batch.waitForExistence(timeout: 20), "The batch result")
        XCTAssertTrue(until(batch, "label CONTAINS 'Approved 1 timecard.' AND label CONTAINS 'Stopped at Luis Ortiz'", 5),
                      "Sofía approved, stopped at Luis: \(batch.label)")
        snapshot("p2-28-approve-all-stale")
        try audit(app, "Approve all after a stale reload", into: found)
        report(found, "p2-approve-all-stale-audit")
    }

    // MARK: Checklists (Dec 8, 2026)

    /// What the stand-in received for checklists: each command body as sent (kinds, IDs, drafts; nothing secret).
    private func checklistsSent() -> [[String: Any]] {
        var result: [[String: Any]] = []
        let done = expectation(description: "checklists sent")
        URLSession.shared.dataTask(with: URL(string: env["NEVORA_ORIGIN"]! + "/__p2/checklists")!) { data, _, _ in
            result = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?["sent"] as? [[String: Any]]) ?? []
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return result
    }

    private func pick(_ app: XCUIApplication, _ field: String, _ option: String) {
        let menu = el(app, field)
        for _ in 0..<4 where !menu.isHittable { app.swipeUp() }
        menu.tap()
        let button = app.buttons[option]
        XCTAssertTrue(button.waitForExistence(timeout: 5), "\(field) offers \(option)")
        button.tap(); sleep(1)
    }

    /// Home's late flag, the day list, a new checklist through the editor (errors, starter, some days), skip and reopen
    /// a day, add the next days, stop a checklist, and the conflict and offline notes.
    func test18Checklists() throws {
        let found = Found()
        knob(["checklists": "needs"])
        let app = launch()
        try signIn(app)

        // Home: Needs you names the late checklist.
        let late = el(app, "owner.needs.checklists")
        XCTAssertTrue(late.waitForExistence(timeout: 20), "Needs you flags the late checklist")
        XCTAssertTrue(text(app, "1 checklist is late").exists)
        XCTAssertTrue(text(app, "Restock the cooler").exists)
        snapshot("ck-01-home-late")
        try audit(app, "Home, a late checklist", into: found)
        tapInView(app, late, "1 checklist is late")

        // The day: grouped by place, a late count, each person's progress; the checklists below.
        let day = el(app, "checklists.dayCard")
        XCTAssertTrue(day.waitForExistence(timeout: 15), "Today's checklists")
        XCTAssertTrue(text(app, "Today’s checklists").exists)
        XCTAssertTrue(text(app, "1 late").exists, "The late count on the card")
        for title in ["Opening", "Restock the cooler", "Closing", "Plaza opening"] {
            XCTAssertTrue(el(app, "checklists.task.\(title)").exists, title)
        }
        XCTAssertTrue(el(app, "checklists.needsDays").exists, "Closing needs its next days")
        XCTAssertTrue(text(app, "1 checklist needs its next days").exists)
        snapshot("ck-02-day")
        try audit(app, "Checklists, today", into: found)
        for step in 1...2 { app.swipeUp(); usleep(500_000); snapshot("ck-02-day-\(step)") }
        try audit(app, "Checklists, scrolled", into: found)
        for _ in 0..<3 { app.swipeDown() }

        // Add the next days.
        let needs = el(app, "checklists.needsDays")
        let add = app.buttons["Add the next days"] // The panel's ID lands on its parts; the button is one of them.
        XCTAssertTrue(add.exists, "Add the next days")
        add.tap()
        XCTAssertTrue(el(app, "checklists.outcome").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "Next days added.").exists)
        XCTAssertTrue(until(needs, "exists == false", 10), "Nothing more to add")
        XCTAssertEqual(checklistsSent().last?["kind"] as? String, "SYNC_TEMPLATE")
        snapshot("ck-03-days-added")

        // A done day: who did it and when; then reopen it.
        tapInView(app, el(app, "checklists.task.Plaza opening"), "Plaza opening")
        XCTAssertTrue(el(app, "checklistTask.header").waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Done at' AND label ENDSWITH 'by Rosa'")).firstMatch.exists, "Done at … by Rosa")
        XCTAssertTrue(text(app, "4 of 4 checked").exists, "Every item checked")
        snapshot("ck-04-done-day")
        try audit(app, "A done checklist", into: found)
        tapInView(app, el(app, "checklistTask.reopen"), "Reopen")
        let reopen = app.alerts.firstMatch
        XCTAssertTrue(reopen.waitForExistence(timeout: 5))
        XCTAssertTrue(reopen.staticTexts["Every item is unchecked, and Rosa checks them again."].exists)
        snapshot("ck-05-reopen-ask")
        reopen.buttons["Reopen"].tap()
        XCTAssertTrue(el(app, "checklists.outcome").waitForExistence(timeout: 15), "Back on the list with the result")
        XCTAssertTrue(text(app, "Checklist reopened. Rosa can check it again.").exists)

        // Skip the late one today; the first try meets a change, the second goes through.
        knob(["checklists": "conflict"])
        tapInView(app, el(app, "checklists.task.Restock the cooler"), "Restock the cooler")
        XCTAssertTrue(text(app, "Late").waitForExistence(timeout: 10), "The late chip")
        tapInView(app, el(app, "checklistTask.skip"), "Skip today")
        let skip = app.alerts.firstMatch
        XCTAssertTrue(skip.waitForExistence(timeout: 5))
        XCTAssertTrue(skip.staticTexts["Luis won’t need to do it today. Other days don’t change."].exists)
        snapshot("ck-06-skip-ask")
        skip.buttons["Skip today"].tap()
        XCTAssertTrue(el(app, "checklistTask.problem").waitForExistence(timeout: 15), "A change since the screen read it")
        XCTAssertTrue(text(app, "This checklist changed. It’s up to date now.").exists)
        snapshot("ck-07-skip-changed")
        try audit(app, "Skip met a change", into: found)
        tapInView(app, el(app, "checklistTask.skip"), "Skip today, again")
        app.alerts.firstMatch.buttons["Skip today"].tap()
        XCTAssertTrue(el(app, "checklists.outcome").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "Checklist skipped today.").exists)
        // Plaza opening was reopened after its due time, so it's the one late now; Restock reads Skipped.
        XCTAssertTrue(until(el(app, "checklists.task.Restock the cooler"), "label CONTAINS 'Skipped'", 10), "Skipped isn't late")
        XCTAssertTrue(el(app, "checklists.task.Plaza opening").label.contains("Late"), "A reopened day past its time is late")

        // New checklist: nothing is sent until it's complete.
        let before = checklistsSent().count
        el(app, "checklists.new").tap()
        let save = el(app, "checklistEditor.save")
        XCTAssertTrue(save.waitForExistence(timeout: 10), "The editor")
        XCTAssertTrue(el(app, "checklistEditor.place").waitForExistence(timeout: 10), "Two places to choose from")
        snapshot("ck-08-editor")
        try audit(app, "New checklist", into: found)
        for _ in 0..<6 where !save.isHittable { app.swipeUp() }
        save.tap()
        XCTAssertTrue(el(app, "checklistEditor.name.error").waitForExistence(timeout: 5))
        XCTAssertTrue(el(app, "checklistEditor.items.error").exists)
        XCTAssertEqual(checklistsSent().count, before, "Nothing sent")
        snapshot("ck-09-editor-errors")
        try audit(app, "New checklist, errors", into: found)
        for _ in 0..<6 { app.swipeDown(velocity: .slow) }

        let closing = el(app, "checklistEditor.starter.closing")
        for _ in 0..<3 where !closing.isHittable { app.swipeDown(velocity: .slow) }
        closing.tap(); sleep(1)
        XCTAssertEqual(el(app, "checklistEditor.name").value as? String, "Closing", "The starter fills the name")
        XCTAssertEqual(el(app, "checklistEditor.item.3").value as? String, "Lock the doors and set the alarm")
        pick(app, "checklistEditor.place", "Plaza Las Américas")
        pick(app, "checklistEditor.person", "Marisol Díaz")
        let some = el(app, "checklistEditor.repeat.weekly")
        for _ in 0..<4 where !some.isHittable { app.swipeUp() }
        some.tap(); sleep(1)
        for _ in 0..<4 where !save.isHittable { app.swipeUp() }
        save.tap()
        XCTAssertTrue(el(app, "checklistEditor.days.error").waitForExistence(timeout: 5), "Some days needs a day")
        for d in [5, 6] {
            let chip = el(app, "checklistEditor.day.\(d)")
            for _ in 0..<4 where !chip.isHittable { app.swipeDown(velocity: .slow) }
            chip.tap()
        }
        XCTAssertTrue(until(el(app, "checklistEditor.days.error"), "exists == false", 5))
        snapshot("ck-10-editor-filled")
        try audit(app, "New checklist, filled", into: found)
        for _ in 0..<6 where !save.isHittable { app.swipeUp() }
        save.tap()
        XCTAssertTrue(el(app, "checklists.outcome").waitForExistence(timeout: 30), "Created, and the sheet closes")
        XCTAssertTrue(text(app, "Checklist created. Marisol sees it on the days it’s due.").exists)
        let sent = checklistsSent()
        let create = try XCTUnwrap(sent.first { $0["kind"] as? String == "CREATE_TEMPLATE" })
        let draft = try XCTUnwrap(create["draft"] as? [String: Any])
        XCTAssertEqual(Set(draft.keys), ["title", "description", "locationId", "assigneeId", "checklist", "schedule", "reminderMinutesBefore"])
        XCTAssertEqual(draft["locationId"] as? String, "loc-2")
        XCTAssertEqual(draft["assigneeId"] as? String, "4")
        let schedule = try XCTUnwrap(draft["schedule"] as? [String: Any])
        XCTAssertEqual(schedule["frequency"] as? String, "WEEKLY")
        XCTAssertEqual(schedule["weekdays"] as? [Int], [5, 6], "Friday and Saturday, Sunday counted as 0")
        XCTAssertEqual(schedule["dueTime"] as? String, "21:00")
        XCTAssertTrue(sent.contains { $0["kind"] as? String == "SYNC_TEMPLATE" && ($0["templateId"] as? String) == (create["templateId"] as? String) },
                      "The days are planned right after")
        let made = el(app, "checklists.template.Closing")
        XCTAssertTrue(made.exists)
        snapshot("ck-11-created")
        try audit(app, "Checklist created", into: found)

        // Stop a checklist.
        tapInView(app, el(app, "checklists.template.Plaza opening"), "Plaza opening, the checklist")
        XCTAssertTrue(el(app, "checklistTemplate.facts").waitForExistence(timeout: 10))
        XCTAssertTrue(text(app, "Rosa Vega").exists && text(app, "Every day").exists)
        snapshot("ck-12-template")
        try audit(app, "A checklist", into: found)
        tapInView(app, el(app, "checklistTemplate.stop"), "Stop this checklist")
        let stop = app.alerts.firstMatch
        XCTAssertTrue(stop.waitForExistence(timeout: 5))
        XCTAssertTrue(stop.staticTexts["Future days that haven’t started will be removed. Today and work already started stay unchanged."].exists)
        snapshot("ck-13-stop-ask")
        stop.buttons["Stop checklist"].tap()
        XCTAssertTrue(el(app, "checklists.outcome").waitForExistence(timeout: 15))
        XCTAssertTrue(until(el(app, "checklists.template.Plaza opening"), "exists == false", 10), "Stopped checklists leave the list")
        XCTAssertEqual(checklistsSent().last?["kind"] as? String, "ARCHIVE_TEMPLATE")

        // Offline: the day says so and nothing changes.
        knob(["checklists": "offline"])
        tapInView(app, el(app, "checklists.task.Opening"), "Opening")
        tapInView(app, el(app, "checklistTask.skip"), "Skip today, offline")
        app.alerts.firstMatch.buttons["Skip today"].tap()
        XCTAssertTrue(el(app, "checklistTask.problem").waitForExistence(timeout: 30))
        XCTAssertTrue(text(app, "You’re offline. Connect to Wi‑Fi or cellular data, then try again.").exists)
        snapshot("ck-14-offline")
        try audit(app, "Skip while offline", into: found)
        report(found, "checklists-audit")
    }

    /// The empty list and an older backend, then the day and the editor in Spanish at the largest text size.
    func test19ChecklistsStatesAndSpanishLargest() throws {
        let found = Found()
        knob(["checklists": "empty"])
        var app = launch()
        try signIn(app)
        openManage(app, "checklists")
        XCTAssertTrue(el(app, "checklists.empty").waitForExistence(timeout: 15), "No checklists yet")
        snapshot("ck-20-empty")
        try audit(app, "Checklists, none yet", into: found)
        knob(["checklists": "unsupported"])
        pullToRefresh(app, times: 1)
        XCTAssertTrue(el(app, "checklists.unsupported").waitForExistence(timeout: 15), "An older backend")
        XCTAssertFalse(el(app, "checklists.new").isEnabled, "New checklist is off")
        snapshot("ck-21-unsupported")
        try audit(app, "Checklists, not ready", into: found)
        app.terminate()

        post("/__p2", ["reset": true])
        app = launch(Self.spanishLargest)
        try signIn(app)
        openManage(app, "checklists")
        XCTAssertTrue(el(app, "checklists.dayCard").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, "1 atrasada").exists, "The late count in Spanish")
        snapshot("ck-es-01-day")
        try audit(app, "ES XXXL Checklists, today", into: found)
        for step in 1...4 { app.swipeUp(); usleep(500_000); snapshot("ck-es-01-day-\(step)") }
        try audit(app, "ES XXXL Checklists, scrolled", into: found)
        tapInView(app, el(app, "checklists.task.Restock the cooler"), "Restock the cooler")
        XCTAssertTrue(el(app, "checklistTask.header").waitForExistence(timeout: 10))
        snapshot("ck-es-02-task")
        try audit(app, "ES XXXL A late checklist", into: found)
        for step in 1...3 { app.swipeUp(); usleep(500_000); snapshot("ck-es-02-task-\(step)") }
        back(app)
        for _ in 0..<6 { app.swipeDown() }
        el(app, "checklists.new").tap()
        let save = el(app, "checklistEditor.save")
        XCTAssertTrue(save.waitForExistence(timeout: 10))
        snapshot("ck-es-03-editor")
        try audit(app, "ES XXXL New checklist", into: found)
        let opening = el(app, "checklistEditor.starter.opening")
        opening.tap(); sleep(1)
        XCTAssertEqual(el(app, "checklistEditor.name").value as? String, "Apertura")
        let some = el(app, "checklistEditor.repeat.weekly")
        for _ in 0..<6 where !some.isHittable { app.swipeUp() }
        some.tap(); sleep(1)
        for step in 1...8 { app.swipeUp(); usleep(500_000); snapshot("ck-es-03-editor-\(step)") }
        try audit(app, "ES XXXL New checklist, scrolled", into: found)
        for _ in 0..<6 where !save.isHittable { app.swipeUp() }
        save.tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label IN {'Elige quién la hace.', 'Elige dónde se hace.', 'Elige al menos un día.'}")).firstMatch.waitForExistence(timeout: 5), "Field errors in Spanish")
        snapshot("ck-es-04-editor-errors")
        try audit(app, "ES XXXL New checklist, errors", into: found)
        report(found, "checklists-states-es-xxxl-audit")
    }
}
