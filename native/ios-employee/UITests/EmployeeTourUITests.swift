import UIKit
import XCTest

/// A screenshot tour of every Employee screen against a local fictional stand-in (Costa Café; Luis Ortiz, Employee 2),
/// for before-and-after design reviews. It asserts nothing about layout; it signs in, visits each tab page by page and
/// the sheets and screens they open, and attaches one screenshot per view, named `<config>-<screen>-<page>`.
/// Four configurations: English and Spanish, at the default text size and the largest accessibility size.
///
/// Run against `profile_stub.py` (Home dial, Schedule changes, More) and `employee_stub.py` (Time punches, open shifts,
/// checklists). Passwords are pasted from the file the runner names, never typed, and the tour takes no screenshot
/// while a password, PIN, reset code or invite code can be on screen.
final class EmployeeTourUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var config = ""
    private var current: XCUIApplication?

    override func setUpWithError() throws {
        continueAfterFailure = true
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _EMPLOYEE_PASSWORD_FILE to run against the fictional stand-in.")
        post("/__reset")
    }

    override func tearDown() {
        UIPasteboard.general.string = ""
        super.tearDown()
    }

    func test1EnglishDefault() throws { try tour("en", ["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryL"]) }
    func test2SpanishDefault() throws { try tour("es", ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryL"]) }
    func test3EnglishAX5() throws { try tour("en-ax5", ["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]) }
    func test4SpanishAX5() throws { try tour("es-ax5", ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]) }

    // MARK: Tour

    private func tour(_ name: String, _ args: [String]) throws {
        config = name
        let large = name.hasSuffix("ax5")
        let pages = large ? 7 : 3
        let app = launch(args, reset: true)
        try signIn(app)
        settle(app); sleep(2)

        // Home and what it opens.
        if wants("1home") {
            shootPages(app, "1home", pages)
            if open(app, el(app, "inbox.bell")) { shootPages(app, "1home-inbox", large ? 3 : 1); back(app, tab: 0) }
            if open(app, el(app, "home.quick.2"), scroll: true) { shootPages(app, "1home-swap", large ? 3 : 1); back(app, tab: 0) }
            if open(app, el(app, "home.checklist.0"), scroll: true) { shootPages(app, "1home-checklist", pages); back(app, tab: 0) }
        }
        // The four other tabs, each page, and the screens each opens.
        let opens: [Int: [(id: String, name: String, pages: Int)]] = [
            2: [("time.fix.0", "3time-fix", large ? 4 : 2)],
            3: [("requests.row.0", "4requests-row", large ? 3 : 1)],
            4: [("more.availability", "5more-availability", large ? 6 : 3), ("more.help", "5more-help", large ? 3 : 1)],
        ]
        for (index, tab) in ["2schedule", "3time", "4requests", "5more"].enumerated() where wants(tab) {
            back(app, tab: index + 1)
            shootPages(app, tab, large ? pages + 3 : pages + 1)
            for item in opens[index + 1] ?? [] {
                back(app, tab: index + 1)
                if open(app, el(app, item.id), scroll: true) { shootPages(app, item.name, item.pages) }
            }
        }
        // Open shifts sit on Schedule.
        if wants("2schedule") {
            back(app, tab: 1)
            if open(app, el(app, "openShifts.entry"), scroll: true) { shootPages(app, "2schedule-open", large ? 4 : 2) }
        }
    }

    /// TOUR_ONLY limits the tour to screens whose names start with one of its comma-separated prefixes.
    private func wants(_ screen: String) -> Bool {
        guard let only = env["TOUR_ONLY"], !only.isEmpty else { return true }
        return only.split(separator: ",").contains { screen.hasPrefix($0) }
    }

    /// Closes whatever is open (a sheet, a pushed screen) and returns to the top of a tab.
    private func back(_ app: XCUIApplication, tab: Int) {
        for _ in 0..<3 {
            let bar = app.tabBars.firstMatch
            if bar.exists && bar.isHittable { break }
            let navBack = app.navigationBars.buttons.firstMatch
            if navBack.exists && navBack.isHittable { navBack.tap() } else {
                app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1))
                    .press(forDuration: 0.05, thenDragTo: app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
            }
            settle(app)
        }
        let button = app.tabBars.buttons.element(boundBy: tab)
        button.tap(); usleep(400_000)
        button.tap() // Pops to the tab's root and scrolls to its top.
        settle(app); sleep(1)
    }

    // MARK: Plumbing

    private func post(_ path: String, _ body: [String: String] = [:]) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + path)!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume()
        wait(for: [done], timeout: 10)
    }

    private func launch(_ extra: [String], reset: Bool) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!] + (reset ? ["-nevora-reset-session"] : []) + extra
        app.launch()
        current = app
        return app
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    /// Scrolls to the element if asked, taps it, and waits for what it opens to settle. False when it isn't there.
    private func open(_ app: XCUIApplication, _ element: XCUIElement, scroll: Bool = false) -> Bool {
        if scroll {
            for _ in 0..<12 where !(element.exists && element.isHittable) { app.swipeUp(); usleep(500_000) }
        }
        guard element.waitForExistence(timeout: 6), element.isHittable else { return false }
        element.tap()
        settle(app); sleep(2)
        return true
    }

    /// One screenshot per page, scrolling until the page stops changing.
    private func shootPages(_ app: XCUIApplication, _ screen: String, _ count: Int) {
        var last: Data?
        for page in 1...count {
            let shot = XCUIScreen.main.screenshot()
            if shot.pngRepresentation == last { break }
            last = shot.pngRepresentation
            let attachment = XCTAttachment(screenshot: shot)
            attachment.name = "\(config)-\(screen)-\(page)"
            attachment.lifetime = .keepAlways
            add(attachment)
            if page < count {
                app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72))
                    .press(forDuration: 0.05, thenDragTo: app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.22)))
                usleep(900_000)
            }
        }
    }

    private func settle(_ app: XCUIApplication) {
        var last = ""
        for _ in 0..<12 {
            usleep(500_000)
            let now = app.debugDescription
            if now == last { return }
            last = now
        }
    }

    private func signIn(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"]
        let appeared = NSPredicate { _, _ in id.exists || app.tabBars.firstMatch.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() }
        id.typeText("2")
        let field = app.secureTextFields["signIn.password"]
        let password = try String(contentsOfFile: env["NEVORA_EMPLOYEE_PASSWORD_FILE"]!, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
        UIPasteboard.general.string = password
        defer { UIPasteboard.general.string = "" }
        let item = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        for attempt in 0..<3 {
            if attempt > 0 { app.swipeUp() }
            field.tap(); field.press(forDuration: 1.0)
            if item.waitForExistence(timeout: 4) { break }
        }
        XCTAssertTrue(item.exists, "Paste menu")
        item.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Tabs")
    }
}
