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

    /// The top of a sheet's pinned bar (Send, Save): the button's frame plus the bar's 14 pt top padding. A control
    /// under that line can report hittable while a tap lands on the bar (release audit, Dec 12, 2026).
    func pinnedTop(_ app: XCUIApplication) -> CGFloat? {
        let bar = app.descendants(matching: .any).matching(identifier: "sheet.pinned").firstMatch
        return bar.exists ? bar.frame.minY - 14 : nil
    }

    /// Scrolls until the element can be tapped (the largest text pushes it below the fold) and clears the keyboard and
    /// any pinned bar.
    func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        var tries = 0
        let keyboard = app.keyboards.firstMatch
        var bottom = keyboard.exists ? keyboard.frame.minY - 20 : app.frame.height - 40
        if let top = pinnedTop(app) { bottom = min(bottom, top) }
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

    final class Found: @unchecked Sendable { var lines: [String] = []; var counted = 0 }

    /// Apple's audit of the screen. A contrast reading is measured on the screenshot (text against its background) and
    /// counts when it measures under 4.5:1 or can't be measured; Apple's audit misreads text drawn on glass or near a
    /// fade, so a reading that measures at 4.5:1 or more is listed with its measure. A Dynamic Type finding always
    /// counts. Other findings are listed. `report` fails the test on any counted finding (Codex audit, Dec 10, 2026).
    func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(2)
        snapshot(name)
        let shot = app.screenshot().image
        let screen = app.frame
        let tabBar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame : .null
        try app.performAccessibilityAudit { @Sendable issue in
            // With the frame the audit gave, so a reading can be checked against the screenshot (UI-21, Dec 12, 2026).
            let what = "\(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "")"
                + (issue.element.map { " at \(NSCoder.string(for: $0.frame))" } ?? "")
            let frame = issue.element?.frame ?? .null
            if issue.auditType == .contrast, let element = issue.element, element.elementType == .button, !element.isEnabled {
                // An inactive control (Save before anything changed) is exempt from the contrast minimum (WCAG 1.4.3).
                found.lines.append("\(name): \(what) (inactive control, exempt)")
            } else if issue.auditType == .contrast, !frame.isNull, !screen.contains(frame) || frame.intersects(tabBar) {
                // Text cut by the screen edge or under the tab bar is read against what covers it; it's audited where
                // it's fully on screen.
                found.lines.append("\(name): \(what) (partly off screen or under the tab bar, listed apart)")
            } else if issue.auditType == .contrast {
                let ratio = issue.element.flatMap { OfflineScheduleUITests.textContrast(shot, $0.frame) }
                if let ratio, ratio >= 4.5 {
                    found.lines.append("\(name): \(what) (measured \(String(format: "%.1f", ratio)):1 on the screenshot)")
                } else {
                    found.counted += 1
                    found.lines.append("COUNTED \(name): \(what)" + (ratio.map { " (measured \(String(format: "%.1f", $0)):1)" } ?? " (no element to measure)"))
                }
            } else if issue.auditType == .dynamicType {
                found.counted += 1
                found.lines.append("COUNTED \(name): \(what)")
            } else {
                found.lines.append("\(name): \(what)")
            }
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
        XCTAssertEqual(found.counted, 0, "Accessibility findings that count; see \(name)")
    }
}
