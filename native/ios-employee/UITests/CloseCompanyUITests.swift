import UIKit
import XCTest

/// The only Owner's way out of Delete my account (Phase 0B, Jose Dec 5, 2026) against a local fictional stand-in:
/// the two choices, closing on a date and keeping the company open, making someone else Owner, and closing now, which
/// signs out with both references and refuses the next sign-in. Apple's accessibility audit runs on every state in
/// English, then in Puerto Rico Spanish at the largest accessibility text size. The stand-in resets before each test.
///
/// Expected fixture (closure_stub.py): Costa Café, Ana the only Owner, a paid plan until January 4, 2027, and Luis
/// Ortiz the one person who can become Owner.
final class CloseCompanyUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against a fictional backend.")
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
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Pastes the fictional Owner password, so it never reaches the test log.
    private func pastePassword(_ app: XCUIApplication, into field: XCUIElement) throws {
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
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

    private func signIn(_ app: XCUIApplication, expectHome: Bool = true) throws {
        let id = app.textFields["signIn.employeeId"], home = el(app, "owner.today.strip")
        wait(for: [expectation(for: NSPredicate { _, _ in id.exists || home.exists }, evaluatedWith: nil)], timeout: 30)
        if home.exists && expectHome { return } // Still signed in from an earlier run on this simulator.
        XCTAssertTrue(id.exists, "Sign-in")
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
        id.typeText("ANA")
        try pastePassword(app, into: app.secureTextFields["signIn.password"])
        el(app, "signIn.submit").tap()
        if expectHome { XCTAssertTrue(el(app, "owner.today.strip").waitForExistence(timeout: 30), "Owner Home") }
    }

    private func openDelete(_ app: XCUIApplication) {
        // Owner Home's strip shows as the tabs swap in; let the tab bar settle before counting its buttons.
        sleep(1)
        app.tabBars.firstMatch.buttons.element(boundBy: app.tabBars.firstMatch.buttons.count - 1).tap()
        app.openProfileFromMore()
        let delete = el(app, "more.deleteAccount")
        XCTAssertTrue(delete.waitForExistence(timeout: 10), "Delete my account on Profile")
        reveal(app, delete)
        delete.tap()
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

    /// The confirmation's action, a dialog button at standard sizes and an alert button at accessibility sizes.
    private func confirm(_ app: XCUIApplication, startingWith words: [String]) {
        // Not the form's own button: in Spanish "Hacer dueño a Luis" starts like the dialog's "Hacer dueño".
        let labels = NSPredicate(format: words.map { _ in "label BEGINSWITH %@" }.joined(separator: " OR "), argumentArray: words)
        let notForm = NSPredicate(format: "NOT (identifier IN {'transfer.submit', 'close.submit'})")
        let button = app.buttons.matching(NSCompoundPredicate(andPredicateWithSubpredicates: [labels, notForm])).firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 10), "Confirmation \(words)")
        button.tap()
    }

    final class Found: @unchecked Sendable { var lines: [String] = [] }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(2) // Let sheets, dialogs and the keyboard settle, so contrast is read from the settled screen.
        try app.performAccessibilityAudit { @Sendable issue in
            let f = issue.element?.frame ?? .zero
            found.lines.append("\(name): \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "") · y \(Int(f.minY))–\(Int(f.maxY))")
            return true
        }
        found.lines.append("\(name): audited")
        snapshot(name)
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

    /// Schedule, keep open, then make Luis Owner, which leaves the ordinary delete form.
    private func scheduleKeepAndTransfer(_ app: XCUIApplication, _ found: Found, spanish: Bool) throws {
        XCTAssertTrue(el(app, "exit.transfer").waitForExistence(timeout: 15), "The two ways out")
        try audit(app, "1-choices", into: found)

        tap(app, "exit.close")
        XCTAssertTrue(el(app, "close.now").waitForExistence(timeout: 10))
        try audit(app, "2-close-now", into: found)
        tap(app, "close.later")
        let submit = el(app, "close.submit")
        XCTAssertTrue(submit.label.contains(spanish ? "4 de enero de 2027" : "January 4, 2027"), "Submit names the date: \(submit.label)")
        try audit(app, "3-close-on-date", into: found)
        try pastePassword(app, into: el(app, "close.password"))
        tap(app, "close.submit")
        sleep(1); snapshot("4-confirm-date")
        confirm(app, startingWith: ["Close on", "Cerrar el"])
        XCTAssertTrue(el(app, "closure.keep").waitForExistence(timeout: 15), "Scheduled, with the undo")
        try audit(app, "5-scheduled", into: found)

        tap(app, "closure.keep")
        XCTAssertTrue(text(app, containing: spanish ? "sigue abierta" : "stays open").waitForExistence(timeout: 15), "Kept open")
        XCTAssertTrue(el(app, "exit.transfer").waitForExistence(timeout: 10))
        try audit(app, "6-kept-open", into: found)

        tap(app, "exit.transfer")
        tap(app, "transfer.person.2")
        XCTAssertTrue(el(app, "transfer.person.2").isSelected, "Luis is selected")
        try audit(app, "7-transfer", into: found)
        try pastePassword(app, into: el(app, "transfer.password"))
        tap(app, "transfer.submit")
        sleep(1); snapshot("8-confirm-owner")
        confirm(app, startingWith: ["Make Owner", "Hacer dueño"])
        XCTAssertTrue(text(app, containing: spanish ? "ahora es dueño" : "is now an Owner").waitForExistence(timeout: 15), "Transferred")
        XCTAssertTrue(el(app, "delete.submit").waitForExistence(timeout: 10), "The ordinary delete form")
        try audit(app, "9-after-transfer", into: found)
    }

    func test1English() throws {
        let app = launch(spanishLargest: false), found = Found()
        try signIn(app)
        openDelete(app)
        try scheduleKeepAndTransfer(app, found, spanish: false)
        report(found, "close-company-en")
    }

    /// Close now: every session ends, sign-in shows both references, and the next sign-in says the company closed.
    func test2CloseNowEnglish() throws {
        let app = launch(spanishLargest: false), found = Found()
        try signIn(app)
        openDelete(app)
        tap(app, "exit.close")
        try pastePassword(app, into: el(app, "close.password"))
        tap(app, "close.submit")
        confirm(app, startingWith: ["Close now"])
        XCTAssertTrue(app.textFields["signIn.employeeId"].waitForExistence(timeout: 20), "Signed out")
        XCTAssertTrue(text(app, containing: "CLS-7KQ2M9XA").waitForExistence(timeout: 5), "Closure reference")
        XCTAssertTrue(text(app, containing: "DEL-F2RWRWA4").exists, "Deletion reference")
        try audit(app, "1-closed-signed-out", into: found)
        try signIn(app, expectHome: false)
        XCTAssertTrue(text(app, containing: "closed its NEVORA account").waitForExistence(timeout: 15), "Sign-in refused")
        XCTAssertFalse(el(app, "owner.today.strip").exists)
        try audit(app, "2-sign-in-refused", into: found)
        report(found, "close-now-en")
    }

    func test3LargestTextSpanish() throws {
        let app = launch(spanishLargest: true), found = Found()
        try signIn(app)
        openDelete(app)
        try scheduleKeepAndTransfer(app, found, spanish: true)
        report(found, "close-company-es-xxxl")
    }
}
