import UIKit
import XCTest

/// Shared steps for the Dec 10, 2026 feature checks (Team updates, My pay, Breaks and time off) against a loopback
/// fictional stand-in in `scripts/ui-checks/`. Each test resets the stand-in first. Ana (ANA) signs in as the Owner;
/// anyone else as the fictional Employee. The password comes from a file and is pasted, so it never reaches the log.
class StubbedFeatureUITestCase: XCTestCase {
    var env: [String: String] { ProcessInfo.processInfo.environment }
    static let english = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    static let spanishLargest = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                                 "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against the fictional stand-in.")
        post("/__reset", [:])
    }

    func post(_ path: String, _ body: [String: Any]) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + path)!)
        request.httpMethod = "POST"
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { _, response, _ in
            XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, "The stand-in must offer \(path)")
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
    }

    func get(_ path: String) -> [String: Any] {
        var found: [String: Any] = [:]
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: URL(string: env["NEVORA_ORIGIN"]! + path)!) { data, _, _ in
            found = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
        return found
    }

    func launch(_ extra: [String] = english) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + extra
        app.launch()
        return app
    }

    func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    func text(_ app: XCUIApplication, containing words: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    func signIn(_ app: XCUIApplication, as person: String) throws {
        let id = app.textFields["signIn.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 30), "Sign-in")
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() }
        if let left = id.value as? String, !left.isEmpty, left != id.placeholderValue {
            id.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
            id.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: left.count + 2))
        }
        id.typeText(person)
        let field = app.secureTextFields["signIn.password"]
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        defer { UIPasteboard.general.string = "" }
        reveal(app, field)
        field.tap()
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
        sleep(1)
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        field.press(forDuration: 1.0)
        if !paste.waitForExistence(timeout: 3) { field.tap(); sleep(1); field.press(forDuration: 1.0) }
        XCTAssertTrue(paste.waitForExistence(timeout: 5), "Paste menu")
        paste.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Signed in")
    }

    /// Scrolls until the element can be tapped (the largest text pushes it below the fold).
    func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        var tries = 0
        let keyboard = app.keyboards.firstMatch
        let bottom = keyboard.exists ? keyboard.frame.minY - 20 : app.frame.height - 40
        while (!element.isHittable || element.frame.maxY > bottom) && tries < 8 {
            app.swipeUp(velocity: .slow); tries += 1
        }
    }

    func tap(_ app: XCUIApplication, _ id: String, _ what: String? = nil) {
        let element = el(app, id)
        if !element.waitForExistence(timeout: 15) {
            add(XCTAttachment(string: app.debugDescription))
            XCTFail(what ?? id); return
        }
        reveal(app, element)
        element.tap()
    }

    func tab(_ app: XCUIApplication, _ index: Int) {
        let button = app.tabBars.buttons.element(boundBy: index)
        XCTAssertTrue(button.waitForExistence(timeout: 15))
        button.tap()
    }

    func openManage(_ app: XCUIApplication, _ id: String) {
        tab(app, 4)
        tap(app, "owner.manage.\(id)", "More → \(id)")
        sleep(1)
    }

    func confirmAlert(_ app: XCUIApplication, _ button: String) {
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10), "Confirmation")
        alert.buttons[button].tap()
    }

    func snapshot(_ name: String) {
        let shot = XCUIScreen.main.screenshot()
        if let dir = env["NEVORA_DUMP_DIR"] { try? shot.pngRepresentation.write(to: URL(fileURLWithPath: dir + "/\(name).png")) }
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    final class Found: @unchecked Sendable { var lines: [String] = [] }

    func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(2)
        snapshot(name)
        try app.performAccessibilityAudit { @Sendable issue in
            found.lines.append("\(name): \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "")")
            return true
        }
        found.lines.append("\(name): audited")
    }

    func report(_ found: Found, _ name: String) {
        let attachment = XCTAttachment(string: found.lines.joined(separator: "\n"))
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        print("AUDIT-BEGIN \(name)\n" + found.lines.joined(separator: "\n") + "\nAUDIT-END")
    }
}
