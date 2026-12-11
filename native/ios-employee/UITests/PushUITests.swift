import UIKit
import XCTest

/// Push sign-up on this iPhone against a local fictional stand-in (push_stub.py) that checks every signed completion
/// with NEVORA's own `verifyNativeProof`, and the Debug stand-in for iOS (`-nevora-test-push`, a fixed fictional device
/// token). Apple is never contacted and nothing is sent. Each state runs Apple's accessibility audit; one test runs in
/// Puerto Rico Spanish at the largest accessibility text size.
///
/// Expected fixture: Costa Café, Ana the Owner, Luis an Employee with a published week.
final class PushUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN, _OWNER_PASSWORD_FILE and _EMPLOYEE_PASSWORD_FILE to run against a fictional backend.")
        post("/__reset", "{}")
        post("/__scenario", #"{"name":"trial"}"#) // An open company: a paused one refuses push sign-up, as the server does.
    }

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

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func text(_ app: XCUIApplication, containing words: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    private func snapshot(_ name: String) {
        let shot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        if let dir = env["NEVORA_DUMP_DIR"] { try? shot.pngRepresentation.write(to: URL(fileURLWithPath: dir + "/push-\(name).png")) }
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Pastes the fictional password, so it never reaches the test log.
    private func pastePassword(_ app: XCUIApplication, into field: XCUIElement, file: String) throws {
        UIPasteboard.general.string = try String(contentsOfFile: env[file]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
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

    private func signIn(_ app: XCUIApplication, as person: String, file: String, landing: String) throws {
        let id = app.textFields["signIn.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 30), "Sign-in")
        id.tap()
        // A tap that lands while the screen is still arriving leaves no focus, and typing then fails.
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() }
        id.typeText(person)
        try pastePassword(app, into: app.secureTextFields["signIn.password"], file: file)
        el(app, "signIn.submit").tap()
        XCTAssertTrue(el(app, landing).waitForExistence(timeout: 30), "Landed on \(landing)")
    }

    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        var tries = 0
        let keyboard = app.keyboards.firstMatch
        let bottom = keyboard.exists ? keyboard.frame.minY - 20 : app.frame.height - 100
        while (!element.isHittable || element.frame.maxY > bottom) && tries < 8 {
            app.swipeUp(velocity: .slow); tries += 1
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

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(2)
        snapshot(name)
        var retries = 0
        while true {
        do {
        try app.performAccessibilityAudit { @Sendable issue in
            let f = issue.element?.frame ?? .zero
            found.lines.append("\(name): \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "") · y \(Int(f.minY))–\(Int(f.maxY))")
            return true
        }
        break
        } catch let error as NSError where error.code == -56 && retries < 2 {
            retries += 1 // The audit can time out (it takes ~20 s on a long screen); twice at most, and listed.
            found.lines.append("\(name): audit timed out; retry \(retries) of 2")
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
    }

    private func launch(deny: Bool = false, spanishLargest: Bool = false) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session", "-nevora-test-push"]
            + (deny ? ["-nevora-test-push-deny"] : [])
            + (spanishLargest
               ? ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
               : ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"])
        app.launch()
        return app
    }

    /// Employee: no question at launch; the card comes on Schedule once the week loads. Turn on registers this iPhone
    /// (the stand-in checks the signature), More says so, and Turn off removes it.
    func testEmployeeTurnsOnFromScheduleThenOffInMore() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE", landing: "inbox.bell")
        sleep(2)
        XCTAssertFalse(el(app, "push.prompt").exists, "Nothing is asked at launch or on Home")

        tab(app, ["Schedule"])
        let prompt = el(app, "push.prompt")
        XCTAssertTrue(prompt.waitForExistence(timeout: 20), "The card after the week loads")
        XCTAssertTrue(text(app, containing: "Know when your schedule changes").exists)
        try audit(app, "employee-schedule-prompt", into: found)

        tap(app, "push.turnOn")
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: prompt)
        wait(for: [gone], timeout: 20)
        snapshot("employee-schedule-after")

        tab(app, ["More"])
        let row = el(app, "more.notifications")
        XCTAssertTrue(row.waitForExistence(timeout: 15), "More › Notifications")
        reveal(app, row)
        XCTAssertTrue(row.label.contains("On for this iPhone"), row.label)
        row.tap()
        XCTAssertTrue(el(app, "notifications.turnOff").waitForExistence(timeout: 15), "Turn off")
        XCTAssertTrue(text(app, containing: "On for this iPhone").exists)
        try audit(app, "employee-notifications-on", into: found)

        tap(app, "notifications.turnOff")
        XCTAssertTrue(el(app, "notifications.turnOn").waitForExistence(timeout: 20), "Off, with Turn on")
        XCTAssertTrue(text(app, containing: "Notifications are off for this iPhone").exists)
        try audit(app, "employee-notifications-off", into: found)

        // The server keeps the turned-off registration under this iPhone's key; turning on again picks it back up.
        tap(app, "notifications.turnOn")
        XCTAssertTrue(el(app, "notifications.turnOff").waitForExistence(timeout: 20), "On again")
        XCTAssertTrue(text(app, containing: "Notifications are on").exists)
        report(found, "employee")
    }

    /// Owner: the card on Home. Not now hides it for good; More keeps the control. When iOS says no, the screen sends
    /// the person to iPhone Settings, the only place that can turn them back on.
    func testOwnerNotNowThenDeclinedInIOS() throws {
        let found = Found()
        let app = launch(deny: true)
        try signIn(app, as: "ANA", file: "NEVORA_OWNER_PASSWORD_FILE", landing: "push.prompt")
        XCTAssertTrue(text(app, containing: "Know when your team needs you").exists)
        try audit(app, "owner-home-prompt", into: found)
        tap(app, "push.notNow")
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: el(app, "push.prompt"))
        wait(for: [gone], timeout: 10)

        tab(app, ["More"])
        let row = el(app, "more.notifications")
        XCTAssertTrue(row.waitForExistence(timeout: 15), "More › Notifications")
        reveal(app, row)
        XCTAssertTrue(row.label.contains("Off for this iPhone"), row.label)
        row.tap()
        tap(app, "notifications.turnOn")
        XCTAssertTrue(el(app, "notifications.settings").waitForExistence(timeout: 15), "Open Settings")
        XCTAssertTrue(text(app, containing: "Off in iPhone Settings").exists)
        try audit(app, "owner-notifications-blocked", into: found)

        // Back on Home: the card stays gone.
        app.navigationBars.buttons.firstMatch.tap()
        tab(app, ["Home"])
        sleep(2)
        XCTAssertFalse(el(app, "push.prompt").exists, "Not now is for good")
        report(found, "owner")
    }

    /// A workplace whose server takes no registrations: no card, no row.
    func testNothingShowsWhereTheServerHasNoPush() throws {
        post("/__push", #"{"enabled":false}"#)
        let app = launch()
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE", landing: "inbox.bell")
        tab(app, ["Schedule"])
        XCTAssertTrue(text(app, containing: "shifts").waitForExistence(timeout: 20), "The week loaded")
        sleep(2)
        XCTAssertFalse(el(app, "push.prompt").exists)
        tab(app, ["More"])
        XCTAssertTrue(el(app, "more.profile").waitForExistence(timeout: 10))
        XCTAssertFalse(el(app, "more.notifications").exists)
    }

    /// Puerto Rico Spanish at the largest accessibility size: the card's words and buttons fit and stack.
    func testSpanishLargestTextCard() throws {
        let found = Found()
        let app = launch(spanishLargest: true)
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE", landing: "inbox.bell")
        tab(app, ["Horario"])
        let prompt = el(app, "push.prompt")
        XCTAssertTrue(prompt.waitForExistence(timeout: 20))
        reveal(app, el(app, "push.notNow"))
        try audit(app, "es-xxxl-schedule-prompt", into: found)
        tap(app, "push.turnOn")
        wait(for: [expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: prompt)], timeout: 20)
        tab(app, ["Más"])
        let row = el(app, "more.notifications")
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        reveal(app, row)
        row.tap()
        XCTAssertTrue(el(app, "notifications.turnOff").waitForExistence(timeout: 15))
        try audit(app, "es-xxxl-notifications-on", into: found)
        report(found, "es-xxxl")
    }
}
