import UIKit
import XCTest

/// Notifications (Phase 0B, Dec 5, 2026) against a local fictional stand-in: the bell's unread count, the list grouped
/// by day, opening a notice that leads to a tab, one with no screen in the app yet, and one that's gone. The Owner runs in
/// English; the Employee in Puerto Rico Spanish at the largest accessibility text size. Apple's accessibility audit runs
/// on every state. The stand-in resets before each test.
///
/// Expected fixture (inbox_stub.py): Ana, the Owner, has three unread notices (a missed clock-in with no screen in the app yet,
/// a summary that leads Home, Pedro's time-off request that leads to Requests) and a read punch photo that's gone. Luis,
/// an Employee, has a week to confirm (Schedule), Pedro's swap ask (Requests), a cancelled time off and a team update.
final class InboxUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN, _OWNER_PASSWORD_FILE and _EMPLOYEE_PASSWORD_FILE to run against a fictional backend.")
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + "/__reset")!)
        request.httpMethod = "POST"; request.httpBody = Data("{}".utf8)
        let done = expectation(description: "reset")
        URLSession.shared.dataTask(with: request) { _, response, _ in
            XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, "The fictional stand-in must offer /__reset")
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
        // Also on disk when asked: xcodebuild sometimes stops before it finishes writing the result bundle.
        if let dir = ProcessInfo.processInfo.environment["NEVORA_DUMP_DIR"] {
            try? shot.pngRepresentation.write(to: URL(fileURLWithPath: dir + "/inbox-\(name).png"))
        }
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Pastes the fictional password, so it never reaches the test log.
    private func pastePassword(_ app: XCUIApplication, into field: XCUIElement, file: String = "NEVORA_OWNER_PASSWORD_FILE") throws {
        UIPasteboard.general.string = try String(contentsOfFile: env[file]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
        defer { UIPasteboard.general.string = "" }
        reveal(app, field)
        field.tap()
        // The keyboard moves a field inside a sheet; press only once it has settled, and try once more if the menu
        // didn't come up.
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
        sleep(1); reveal(app, field)
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        field.press(forDuration: 1.0)
        if !paste.waitForExistence(timeout: 3) { field.tap(); sleep(1); field.press(forDuration: 1.0) }
        XCTAssertTrue(paste.waitForExistence(timeout: 5), "Paste menu")
        paste.tap()
    }

    private func signIn(_ app: XCUIApplication, as person: String, file: String) throws {
        let id = app.textFields["signIn.employeeId"], bell = el(app, "inbox.bell")
        wait(for: [expectation(for: NSPredicate { _, _ in id.exists || bell.exists }, evaluatedWith: nil)], timeout: 30)
        if bell.exists { signOutFirst(app) }
        XCTAssertTrue(id.waitForExistence(timeout: 20), "Sign-in")
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        if let typed = id.value as? String, !typed.isEmpty, typed != id.placeholderValue {
            id.press(forDuration: 1.0)
            let all = app.menuItems.matching(NSPredicate(format: "label IN {'Select All', 'Seleccionar todo'}")).firstMatch
            if all.waitForExistence(timeout: 3) { all.tap(); id.typeText(XCUIKeyboardKey.delete.rawValue) }
        }
        // Remember me fills in the kept ID. If the edit menu didn't select it (Spanish at the largest text size), put
        // the cursor at the end and delete what's left, so the ID isn't typed twice.
        if let left = id.value as? String, !left.isEmpty, left != id.placeholderValue {
            id.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
            id.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: left.count + 2))
        }
        id.typeText(person)
        try pastePassword(app, into: app.secureTextFields["signIn.password"], file: file)
        el(app, "signIn.submit").tap()
        XCTAssertTrue(bell.waitForExistence(timeout: 30), "Home with the bell")
    }

    /// Someone else is still signed in from an earlier test: More, Sign out, and its confirmation.
    private func signOutFirst(_ app: XCUIApplication) {
        app.tabBars.buttons.element(boundBy: app.tabBars.buttons.count - 1).tap()
        app.openProfileFromMore()
        let out = el(app, "more.signOut")
        XCTAssertTrue(out.waitForExistence(timeout: 10), "Sign out on Profile")
        reveal(app, out); out.tap()
        let sure = app.buttons.matching(NSPredicate(format: "label IN {'Sign out', 'Cerrar sesión'} AND NOT (identifier == 'more.signOut')")).firstMatch
        if sure.waitForExistence(timeout: 5) { sure.tap() }
    }

    /// Scrolls the sheet until the element can be tapped (the largest text pushes the button below the fold).
    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        var tries = 0
        let keyboard = app.keyboards.firstMatch
        let bottom = keyboard.exists ? keyboard.frame.minY - 20 : app.frame.height - 40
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

    final class Found: @unchecked Sendable { var lines: [String] = [] }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(2) // Let sheets, dialogs and the keyboard settle, so contrast is read from the settled screen.
        snapshot(name) // Before the audit: its text-size pass can move the scroll position.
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

    private func launch(spanishLargest: Bool) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + (spanishLargest
            ? ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
            : ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"])
        app.launch()
        return app
    }

    private func row(_ app: XCUIApplication, _ id: String) -> XCUIElement { el(app, "inbox.row.\(id)") }

    private func openInbox(_ app: XCUIApplication) {
        tap(app, "inbox.bell")
        XCTAssertTrue(el(app, "inbox.filter").waitForExistence(timeout: 10), "Notifications")
        _ = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'inbox.row.'")).firstMatch.waitForExistence(timeout: 15)
    }

    private func selected(_ app: XCUIApplication, tab names: [String]) -> Bool {
        let button = app.tabBars.buttons.matching(NSPredicate(format: "label IN %@", names)).firstMatch
        return button.waitForExistence(timeout: 10) && button.isSelected
    }

    func test1OwnerEnglish() throws {
        let found = Found()
        let app = launch(spanishLargest: false)
        try signIn(app, as: "ANA", file: "NEVORA_OWNER_PASSWORD_FILE")
        let bell = el(app, "inbox.bell")
        wait(for: [expectation(for: NSPredicate(format: "label CONTAINS '3 unread'"), evaluatedWith: bell)], timeout: 15)
        try audit(app, "owner-1-home-bell", into: found)

        openInbox(app)
        XCTAssertTrue(row(app, "o-1").label.contains("Someone hasn’t clocked in"), row(app, "o-1").label)
        XCTAssertTrue(row(app, "o-1").label.contains("Luis Ortiz"), "The name the list may show")
        XCTAssertTrue(row(app, "o-2").label.contains("2 waiting"), row(app, "o-2").label)
        XCTAssertTrue(row(app, "o-3").label.contains("Pedro Santiago"), row(app, "o-3").label)
        try audit(app, "owner-2-list", into: found)

        tap(app, "inbox.row.o-1")
        XCTAssertTrue(text(app, containing: "has no screen in the app yet").waitForExistence(timeout: 10), "No screen yet, says so and marks it read")
        XCTAssertFalse(row(app, "o-1").label.contains("Unread"), "An Owner's opened notice reads as read")
        try audit(app, "owner-3-web-only", into: found)

        tap(app, "inbox.row.o-4")
        XCTAssertTrue(text(app, containing: "no longer available").waitForExistence(timeout: 10), "A gone notice says so")
        XCTAssertFalse(row(app, "o-4").waitForExistence(timeout: 2), "and leaves the list")
        try audit(app, "owner-4-gone", into: found)

        el(app, "inbox.filter").buttons.element(boundBy: 1).tap()
        XCTAssertTrue(row(app, "o-3").waitForExistence(timeout: 5))
        XCTAssertFalse(row(app, "o-1").exists, "Unread hides what was read")
        try audit(app, "owner-5-unread", into: found)

        tap(app, "inbox.row.o-3")
        XCTAssertTrue(selected(app, tab: ["Requests"]), "Pedro's request leads to Requests")
        sleep(2); snapshot("owner-6-requests")
        app.tabBars.buttons["Home"].tap()
        wait(for: [expectation(for: NSPredicate(format: "label CONTAINS '1 unread'"), evaluatedWith: bell)], timeout: 15)
        report(found, "Inbox audit (Owner, English)")
    }

    func test2EmployeeLargestTextSpanish() throws {
        let found = Found()
        let app = launch(spanishLargest: true)
        try signIn(app, as: "2", file: "NEVORA_EMPLOYEE_PASSWORD_FILE")
        let bell = el(app, "inbox.bell")
        wait(for: [expectation(for: NSPredicate(format: "label CONTAINS '2 sin leer'"), evaluatedWith: bell)], timeout: 15)
        try audit(app, "employee-1-home-bell", into: found)

        openInbox(app)
        XCTAssertTrue(row(app, "e-1").label.contains("Confirma tu horario"), row(app, "e-1").label)
        XCTAssertTrue(row(app, "e-1").label.contains("Requiere acción"), "A week to confirm needs the person")
        XCTAssertTrue(row(app, "e-2").label.contains("Pedro Santiago te pidió intercambiar un turno"), row(app, "e-2").label)
        try audit(app, "employee-2-list", into: found)
        reveal(app, row(app, "e-3"))
        XCTAssertTrue(row(app, "e-3").label.contains("Ahora cancelada"), row(app, "e-3").label)
        try audit(app, "employee-3-list-lower", into: found)

        tap(app, "inbox.row.e-4")
        XCTAssertTrue(text(app, containing: "todavía no tiene pantalla en la aplicación. Abre NEVORA en la web").waitForExistence(timeout: 10), "A team update has no screen yet, says so")
        try audit(app, "employee-4-web-only", into: found)

        app.swipeDown(velocity: .fast) // back to the top of the list
        tap(app, "inbox.row.e-2")
        XCTAssertTrue(selected(app, tab: ["Solicitudes"]), "The swap ask leads to Requests")
        sleep(2); snapshot("employee-5-requests")

        app.tabBars.buttons["Inicio"].tap()
        openInbox(app)
        XCTAssertTrue(row(app, "e-2").label.contains("Sin leer"), "An Employee's notice stays unread until they act on it")
        tap(app, "inbox.row.e-1")
        XCTAssertTrue(selected(app, tab: ["Horario"]), "The week to confirm leads to Schedule")
        sleep(2); snapshot("employee-6-schedule")
        report(found, "Inbox audit (Employee, Spanish, largest text)")
    }
}
