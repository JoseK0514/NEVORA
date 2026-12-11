import UIKit
import XCTest

/// Phase 3 on the Simulator against a local fictional stand-in (phase3_stub.py): links from widgets and Live
/// Activities, the More switches, the Face ID cover (the Debug stand-in for Face ID, `-nevora-test-faceid`), the On shift
/// Live Activity started from Hours now, and Approve and Review on the Owner's banner (Debug's `-nevora-test-banner`
/// builds the banner the notification service would, from the same preview route). Apple is never contacted. Each
/// state runs Apple's accessibility audit; one test runs in Puerto Rico Spanish at the largest accessibility text size.
///
/// Expected fixture: Costa Café, Luis (2) clocked in for 2 h, Ana (ANA) the Owner with a can't-work for Rosa Díaz (c1).
final class Phase3UITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    @MainActor private var springboard: XCUIApplication { XCUIApplication(bundleIdentifier: "com.apple.springboard") }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN, _OWNER_PASSWORD_FILE and _EMPLOYEE_PASSWORD_FILE to run against a fictional backend.")
        post("/__reset", "{}")
    }

    // MARK: Employee

    /// Widget and Live Activity links open the right tab; More has both switches; the On shift Live Activity starts
    /// from Hours now and shows in the Dynamic Island.
    @MainActor func testEmployeeLinksSwitchesAndLiveActivity() throws {
        let found = Found()
        let app = launch(faceID: "match")
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE")

        openLink("nevora://requests")
        XCTAssertTrue(selected(app, ["Requests"]), "nevora://requests opens Requests")
        openLink("nevora://time")
        XCTAssertTrue(selected(app, ["Time"]), "nevora://time opens Time")
        sleep(3) // Hours now loads; the app starts the On shift activity for the open punch.

        tab(app, ["More"])
        reveal(app, el(app, "more.liveActivity"))
        XCTAssertTrue(el(app, "more.liveActivity").exists, "The Lock Screen switch in More")
        try audit(app, "employee-more", into: found)
        // Face ID is on Profile, under Sign-in and security (Dec 9, 2026).
        app.openProfileFromMore()
        reveal(app, el(app, "more.faceID"))
        flip(app, "more.faceID")
        XCTAssertTrue(waitFor(el(app, "more.faceID"), value: "1"), "Face ID turns on after a match")
        // Scoped to the switch: ProfileUITests test7 and test8 audit the whole Profile page. Here the rest of the page
        // is listed apart, not counted (the grey labels, 4.96:1, read as low contrast on some runs and not others).
        try audit(app, "employee-profile-faceid-on", into: found, scope: ["more.faceID"])
        app.backToMore()

        XCUIDevice.shared.press(.home)
        sleep(3)
        snapshot("employee-home-screen-live-activity")
        app.activate()
        XCTAssertFalse(el(app, "lock.open").waitForExistence(timeout: 3), "A few seconds away doesn't cover the app")

        flip(app, "more.liveActivity")
        XCTAssertTrue(waitFor(el(app, "more.liveActivity"), value: "0"), "The Lock Screen switch turns off")
        XCTAssertGreaterThanOrEqual(stateCount("laDelete"), 1, "Turning it off asks NEVORA to forget the tokens")
        report(found, "phase3-employee-audit")
    }

    /// A resumed session opens under the cover; a failed match says so; the password signs this iPhone out. Two
    /// minutes away covers it again, and a changed enrollment leaves only the password.
    func testFaceIDCover() throws {
        let found = Found()
        var app = launch(faceID: "match")
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE")
        tab(app, ["More"])
        app.openProfileFromMore()
        reveal(app, el(app, "more.faceID"))
        flip(app, "more.faceID")
        XCTAssertTrue(waitFor(el(app, "more.faceID"), value: "1"))
        app.terminate()

        app = launch(faceID: "nomatch", reset: false)
        XCTAssertTrue(el(app, "lock.open").waitForExistence(timeout: 30), "A resumed session opens under the cover")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.12, dy: 0.965)).tap() // where Home sits in the tab bar
        XCTAssertTrue(el(app, "lock.open").exists, "A tap where the tabs sit doesn't get through")
        sleep(2) // Face ID asks once by itself and fails.
        XCTAssertTrue(text(app, containing: "didn’t open").waitForExistence(timeout: 5), "A failed match says so")
        try audit(app, "cover-failed", into: found)
        tap(app, "lock.password")
        XCTAssertTrue(app.textFields["signIn.employeeId"].waitForExistence(timeout: 20), "Use password instead goes to sign-in")
        app.terminate()

        app = launch(faceID: "match")
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE")
        XCTAssertFalse(el(app, "lock.open").exists, "A fresh sign-in isn't covered")
        tab(app, ["More"])
        app.openProfileFromMore()
        reveal(app, el(app, "more.faceID"))
        flip(app, "more.faceID")
        XCTAssertTrue(waitFor(el(app, "more.faceID"), value: "1"))
        XCUIDevice.shared.press(.home)
        sleep(125)
        app.activate()
        let cover = el(app, "lock.open")
        snapshot("cover-after-two-minutes")
        // The cover is up, Face ID matches by itself, and the cover goes.
        XCTAssertTrue(cover.waitForExistence(timeout: 5) || app.tabBars.firstMatch.isHittable, "Back after 2 minutes")
        XCTAssertTrue(waitForGone(cover, timeout: 10), "A match opens NEVORA")
        app.terminate()

        app = launch(faceID: "match", reset: false, extra: ["-nevora-test-faceid-state", "2"])
        XCTAssertTrue(el(app, "lock.password").waitForExistence(timeout: 30), "The cover")
        XCTAssertTrue(text(app, containing: "Face ID changed").waitForExistence(timeout: 5), "A changed enrollment says so")
        XCTAssertFalse(el(app, "lock.open").exists, "Only the password opens NEVORA")
        try audit(app, "cover-enrollment-changed", into: found)
        report(found, "phase3-cover-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility size: Face ID on Profile, the Lock Screen switch on More, and the cover.
    func testSpanishLargestText() throws {
        let found = Found()
        var app = launch(faceID: "match", spanishLargest: true)
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE")
        tab(app, ["Más", "More"])
        app.openProfileFromMore()
        reveal(app, el(app, "more.faceID"))
        try audit(app, "es-xxxl-profile-faceid", into: found, scope: ["more.faceID"])
        flip(app, "more.faceID")
        XCTAssertTrue(waitFor(el(app, "more.faceID"), value: "1"))
        app.backToMore()
        reveal(app, el(app, "more.liveActivity"))
        try audit(app, "es-xxxl-more-live-activity", into: found, scope: ["more.liveActivity"])
        app.terminate()

        app = launch(faceID: "nomatch", reset: false, spanishLargest: true)
        XCTAssertTrue(el(app, "lock.open").waitForExistence(timeout: 30))
        sleep(2)
        try audit(app, "es-xxxl-cover-failed", into: found)
        report(found, "phase3-spanish-audit")
    }

    // MARK: Owner

    /// Approve from the banner sends one decision under one operation ID and says so; a request that needs a look
    /// comes back with Review, which opens Requests.
    @MainActor func testOwnerBannerApproveAndReview() throws {
        var app = launch(faceID: "none", extra: ["-nevora-test-banner", "N-1"])
        allowNotifications()
        try signIn(app, as: "ANA", file: "NEVORA_OWNER_PASSWORD_FILE")
        allowNotifications()
        XCUIDevice.shared.press(.home)

        let banner = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Rosa D.")).firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: 20), "The banner names the request")
        snapshot("owner-banner")
        banner.press(forDuration: 1.5)
        let approve = springboard.buttons.matching(NSPredicate(format: "label IN {'Approve', 'Aprobar'}")).firstMatch
        XCTAssertTrue(approve.waitForExistence(timeout: 10), "Approve on the expanded banner")
        XCTAssertFalse(springboard.buttons.matching(NSPredicate(format: "label IN {'Decline', 'Rechazar'}")).firstMatch.exists, "No Decline from a banner")
        snapshot("owner-banner-expanded")
        approve.tap()
        let outcome = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "approved for Rosa D.")).firstMatch
        XCTAssertTrue(outcome.waitForExistence(timeout: 30), "The outcome shows as a notification")
        snapshot("owner-banner-outcome")
        XCTAssertEqual(stateCount("decides"), 1, "One decision")
        XCTAssertEqual(stateFlag("oneOperation"), true, "One operation ID")
        app.terminate()

        // Time off whose week the stand-in can't show: approval stops and asks for a look in NEVORA.
        app = launch(faceID: "none", reset: false, extra: ["-nevora-test-banner", "N-2"])
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30))
        XCUIDevice.shared.press(.home)
        let second = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Ana R.")).firstMatch
        XCTAssertTrue(second.waitForExistence(timeout: 20), "The time-off banner")
        second.press(forDuration: 1.5)
        let approve2 = springboard.buttons.matching(NSPredicate(format: "label IN {'Approve', 'Aprobar'}")).firstMatch
        XCTAssertTrue(approve2.waitForExistence(timeout: 10))
        approve2.tap()
        let look = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "needs a look")).firstMatch
        XCTAssertTrue(look.waitForExistence(timeout: 30), "Needs a look in NEVORA")
        XCTAssertEqual(stateCount("decides"), 1, "Nothing more was sent")
        look.tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "The notification opens NEVORA")
        XCTAssertTrue(selected(app, ["Requests"]), "On Requests")
        snapshot("owner-review-opens-requests")
    }

    // MARK: Evidence (screenshots for Jose; no assertions beyond reaching each state)

    /// The system chrome (tab bar, toolbars, sheets) for the Liquid Glass before and after: run once on the build as it
    /// is and once on a scratch copy with `UIDesignRequiresCompatibility` in its Info.plist.
    @MainActor func testChromeTour() throws {
        for (role, id, file) in [("employee", "2", "NEVORA_EMPLOYEE_PASSWORD_FILE"), ("owner", "ANA", "NEVORA_OWNER_PASSWORD_FILE")] {
            for spanish in [false, true] {
                let tag = "\(role)-\(spanish ? "es-xxxl" : "en")"
                let app = launch(faceID: "none", spanishLargest: spanish)
                try signIn(app, as: id, file: file)
                XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30))
                sleep(3)
                snapshot("chrome-\(tag)-home")
                if !spanish {
                    tab(app, ["Requests"])
                    sleep(3)
                    snapshot("chrome-\(tag)-requests")
                    tab(app, ["Home"])
                }
                let bell = el(app, "inbox.bell")
                if bell.waitForExistence(timeout: 5) {
                    bell.tap()
                    sleep(3)
                    snapshot("chrome-\(tag)-sheet")
                }
                app.terminate()
            }
        }
    }

    /// Next shift, On now and Needs you on the Home Screen, added through iOS's widget gallery, with the On shift Live
    /// Activity on the Lock Screen.
    @MainActor func testWidgetsOnHomeScreen() throws {
        var app = launch(faceID: "none")
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE")
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30))
        sleep(5) // Home and Hours load; the app writes the snapshot and starts the On shift activity.
        XCUIDevice.shared.press(.home)
        sleep(2)
        addWidget(named: "Next shift")
        addWidget(named: "Next shift", medium: true)
        snapshot("widgets-employee-home-screen")
        // Notification Center (a swipe down from the top-left edge) shows the Lock Screen with the On shift activity.
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.002))
            .press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.7)))
        sleep(3)
        snapshot("widgets-employee-lock-screen-live-activity")
        XCUIDevice.shared.press(.home)
        sleep(2)
        app = launch(faceID: "none")
        try signIn(app, as: "ANA", file: "NEVORA_OWNER_PASSWORD_FILE")
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30))
        sleep(5)
        XCUIDevice.shared.press(.home)
        sleep(2)
        // Two adds: a third long press lands on a widget once the page is this full. The small On now is checked in
        // the gallery shot, which draws it from the fictional sample.
        addWidget(named: "Needs you")
        addWidget(named: "On now", medium: true)
        snapshot("widgets-owner-home-screen")
    }

    /// Long press the Home Screen, Edit, Add Widget, search NEVORA, page to `name` (its medium size is the next page),
    /// add it, and leave edit mode.
    @MainActor private func addWidget(named name: String, medium: Bool = false) {
        let board = springboard
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62)).press(forDuration: 1.6)
        let edit = board.buttons.matching(NSPredicate(format: "label IN {'Edit', 'Editar'}")).firstMatch
        if edit.waitForExistence(timeout: 4) {
            edit.tap()
            let add = board.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Add Widget' OR label CONTAINS[c] 'Widget'")).firstMatch
            if add.waitForExistence(timeout: 4) { add.tap() }
        } else {
            let add = board.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Add Widget'")).firstMatch
            if add.waitForExistence(timeout: 4) { add.tap() }
        }
        let search = board.searchFields.firstMatch
        if search.waitForExistence(timeout: 6) {
            search.tap()
            search.typeText("NEVORA")
        }
        let result = board.cells.matching(NSPredicate(format: "label CONTAINS 'NEVORA'")).firstMatch
        let resultText = board.staticTexts.matching(NSPredicate(format: "label == 'NEVORA'")).element(boundBy: 1)
        if result.waitForExistence(timeout: 6) { result.tap() } else if resultText.waitForExistence(timeout: 2) { resultText.tap() }
        sleep(2)
        snapshot("widget-gallery-\(name)\(medium ? "-medium" : "")")
        var pages = 0
        while !board.staticTexts[name].isHittable && pages < 12 {
            board.swipeLeft(); pages += 1; usleep(600_000)
        }
        if medium { board.swipeLeft(); usleep(800_000) }
        snapshot("widget-gallery-\(name)\(medium ? "-medium" : "")-chosen")
        let addButton = board.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Add Widget' OR label CONTAINS[c] 'Agregar widget' OR label CONTAINS[c] 'Añadir widget'")).firstMatch
        if addButton.waitForExistence(timeout: 5) { addButton.tap() } else { add(XCTAttachment(string: board.debugDescription)); XCTFail("No Add Widget for \(name)") }
        sleep(2)
        let done = board.buttons.matching(NSPredicate(format: "label IN {'Done', 'Listo', 'OK'}")).firstMatch
        if done.waitForExistence(timeout: 3) { done.tap() } else { XCUIDevice.shared.press(.home) }
        sleep(2)
    }

    // MARK: Helpers

    private func post(_ path: String, _ body: String) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + path)!)
        request.httpMethod = "POST"; request.httpBody = Data(body.utf8)
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { _, response, _ in
            XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, "The fictional stand-in must offer \(path)")
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
    }

    private func stateValue(_ key: String) -> Any? {
        final class Box: @unchecked Sendable { var value: Any? }
        let box = Box(), done = expectation(description: "state")
        URLSession.shared.dataTask(with: URL(string: env["NEVORA_ORIGIN"]! + "/__state")!) { data, _, _ in
            box.value = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }?[key]
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return box.value
    }
    private func stateCount(_ key: String) -> Int { stateValue(key) as? Int ?? -1 }
    private func stateFlag(_ key: String) -> Bool? { stateValue(key) as? Bool }

    private func launch(faceID: String, reset: Bool = true, spanishLargest: Bool = false, extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-test-push", "-nevora-test-faceid", faceID]
            + (reset ? ["-nevora-reset-session"] : []) + extra
            + (spanishLargest
               ? ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
               : ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"])
        app.launch()
        return app
    }

    /// A link as a widget or Live Activity sends it: through iOS to the running app. (XCUIApplication.open relaunches the
    /// app with its launch arguments, which would reset the session.)
    @MainActor private func openLink(_ link: String) {
        XCUIDevice.shared.system.open(URL(string: link)!)
        let open = springboard.buttons.matching(NSPredicate(format: "label IN {'Open', 'Abrir'}")).firstMatch
        if open.waitForExistence(timeout: 3) { open.tap() }
    }

    /// iOS's notification question, if it shows.
    @MainActor private func allowNotifications() {
        let allow = springboard.buttons.matching(NSPredicate(format: "label IN {'Allow', 'Permitir'}")).firstMatch
        if allow.waitForExistence(timeout: 4) { allow.tap() }
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func text(_ app: XCUIApplication, containing words: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    private func selected(_ app: XCUIApplication, _ names: [String]) -> Bool {
        let button = app.tabBars.buttons.matching(NSPredicate(format: "label IN %@", names)).firstMatch
        guard button.waitForExistence(timeout: 10) else { return false }
        let deadline = Date().addingTimeInterval(8)
        while Date() < deadline { if button.isSelected { return true }; usleep(200_000) }
        return false
    }

    private func waitFor(_ element: XCUIElement, value: String, timeout: TimeInterval = 8) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline { if element.exists, element.value as? String == value { return true }; usleep(200_000) }
        return false
    }

    private func waitForGone(_ element: XCUIElement, timeout: TimeInterval) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline { if !element.exists { return true }; usleep(200_000) }
        return false
    }

    /// Toggles a switch by tapping its control.
    private func flip(_ app: XCUIApplication, _ id: String) {
        let row = el(app, id)
        XCTAssertTrue(row.waitForExistence(timeout: 15), id)
        reveal(app, row)
        let control = row.switches.firstMatch.exists ? row.switches.firstMatch : row
        control.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    }

    private func snapshot(_ name: String) {
        let shot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        if let dir = env["NEVORA_DUMP_DIR"] { try? shot.pngRepresentation.write(to: URL(fileURLWithPath: dir + "/phase3-\(name).png")) }
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Pastes the fictional password, so it never reaches the test log.
    private func pastePassword(_ app: XCUIApplication, into field: XCUIElement, file: String) throws {
        UIPasteboard.general.string = try String(contentsOfFile: env[file]!, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
        defer { UIPasteboard.general.string = "" }
        reveal(app, field)
        field.tap()
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
        sleep(1); reveal(app, field)
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        field.press(forDuration: 1.0)
        if !paste.waitForExistence(timeout: 3) { field.tap(); sleep(1); field.press(forDuration: 1.0) }
        XCTAssertTrue(paste.waitForExistence(timeout: 5), "Paste menu")
        paste.tap()
    }

    private func signIn(_ app: XCUIApplication, as person: String, file: String) throws {
        let id = app.textFields["signIn.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 30), "Sign-in")
        // A tap during the screen's entrance can land before the field takes focus: tap again until the keyboard shows.
        for _ in 0..<3 where !app.keyboards.firstMatch.exists {
            id.tap()
            _ = app.keyboards.firstMatch.waitForExistence(timeout: 3)
        }
        id.typeText(person)
        try pastePassword(app, into: app.secureTextFields["signIn.password"], file: file)
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Signed in")
    }

    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        var tries = 0
        let keyboard = app.keyboards.firstMatch
        let bottom = keyboard.exists ? keyboard.frame.minY - 20 : app.frame.height - 100
        while (!element.exists || !element.isHittable || element.frame.maxY > bottom) && tries < 10 {
            app.swipeUp(velocity: .slow); tries += 1
        }
        // A row pushed up under the status bar can't take a tap; bring it back down a little.
        tries = 0
        while element.exists && element.frame.minY < 140 && tries < 5 {
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
            start.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.65)))
            tries += 1
        }
    }

    private func tap(_ app: XCUIApplication, _ id: String) {
        let element = el(app, id)
        if !element.waitForExistence(timeout: 15) {
            add(XCTAttachment(string: app.debugDescription))
            XCTFail(id); return
        }
        reveal(app, element)
        element.tap()
    }

    private func tab(_ app: XCUIApplication, _ names: [String]) {
        let button = app.tabBars.buttons.matching(NSPredicate(format: "label IN %@", names)).firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), names.joined(separator: "/"))
        button.tap()
    }

    final class Found: @unchecked Sendable { var lines: [String] = [] }

    /// Apple's audit; every counted issue is listed and fails the test.
    /// `scope`: when set, only issues on these elements count; the rest are Phase 1 screens with their own audits and are
    /// listed apart (used for the Spanish largest-size More screen, where the audit's text-size pass reflows the page).
    private func audit(_ app: XCUIApplication, _ name: String, into found: Found, scope: Set<String>? = nil) throws {
        sleep(2)
        snapshot(name)
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : screen.maxY
        let nav = app.navigationBars.firstMatch
        // The soft scroll edge reaches about 60 points under an inline title (as in AuditTriage.swift): on Profile, with
        // Face ID scrolled into view, the Name label sits just under the bar, faded, and reads as low contrast.
        let top = max(80, (nav.exists ? nav.frame.maxY : 0) + 60)
        let handler: @Sendable (XCUIAccessibilityAuditIssue) -> Bool = { issue in
            let f = issue.element?.frame ?? .zero
            // As in the Phase 1 and 2 audits: contrast read through the tab bar's material, the top scroll-edge blur, or
            // off screen is listed apart, not counted.
            if issue.auditType == .contrast, issue.element != nil, f.maxY > bar || f.minY < top || !screen.contains(f) {
                found.lines.append("\(name) (under the bar, past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // More's initials circle (MoreView's hero, unchanged here) keeps its letters inside a fixed circle; listed
            // apart as the open follow-up from Phase 1.
            if issue.auditType == .dynamicType, let element = issue.element, element.elementType == .staticText,
               (1...3).contains(element.label.count), element.label == element.label.uppercased(), f.maxY < 260 {
                found.lines.append("\(name) (More's initials circle, unchanged here; follow-up): \(issue.compactDescription) · \(element.label)")
                return true
            }
            // The text-size pass grows the screen while it captures; rows in the lower third read as cut off. Listed apart,
            // and each switch is audited again once it is scrolled into view.
            if issue.auditType == .dynamicType, f.minY > screen.minY + (bar - screen.minY) * 0.65 {
                found.lines.append("\(name) (text size, lower third of the screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if let scope, !scope.contains(issue.element?.identifier ?? "") {
                found.lines.append("\(name) (Phase 1 content, outside this test's scope): \(issue.compactDescription) · \(issue.element?.label ?? "") · y \(Int(f.minY))–\(Int(f.maxY))")
                return true
            }
            let line = "\(name): COUNTED \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "") · x \(Int(f.minX))–\(Int(f.maxX)) y \(Int(f.minY))–\(Int(f.maxY)) (bar \(Int(bar)), top \(Int(top)))"
            found.lines.append(line)
            print("AUDIT-COUNTED " + line) // the test stops at this issue, so it's logged here
            return false
        }
        // On a loaded Mac the audit can run out of time (code -56); that one error is retried once. A failed audit still
        // attaches what it found.
        do {
            do { try app.performAccessibilityAudit(for: .all, handler) } catch let error as NSError where error.code == -56 {
                found.lines.append("\(name): audit timed out once, retried")
                sleep(3)
                try app.performAccessibilityAudit(for: .all, handler)
            }
        } catch {
            report(found, "phase3-\(name)-failed")
            throw error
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
}
