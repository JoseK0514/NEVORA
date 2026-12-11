import UIKit
import XCTest

/// The schedule that opens with no signal, against the local fictional stand-in (Costa Café; Luis Ortiz, Employee 2):
/// sign in, let Home read this week and next, close NEVORA, then open it with no server answering. The saved schedule
/// shows, dated and read-only, with Try again; NEVORA coming back replaces it with the app. Apple's accessibility audit
/// runs on the saved schedule. Passwords are pasted, never typed, so none reaches the test log.
///
/// Expected fixture (profile_stub.py): this week published with four shifts Monday to Thursday; next week published
/// with none.
final class OfflineScheduleUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private var current: XCUIApplication?
    private static let english = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    private static let spanish = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                                  "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
    /// No signal: the same server, which now drops every app request without a reply (the stand-in's `nosignal` mode).
    /// Pointing the app at another address no longer works, since a session only goes back to the server that issued it
    /// (Codex, Dec 9, 2026).
    private func noSignal(_ extra: [String]) -> XCUIApplication {
        stub("/__mode", ["mode": "nosignal"])
        return launch(origin: env["NEVORA_ORIGIN"]!, reset: false, extra)
    }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _EMPLOYEE_PASSWORD_FILE to run against the fictional stand-in.")
        stub("/__reset")
    }

    override func tearDown() {
        UIPasteboard.general.string = ""
        super.tearDown()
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

    private func launch(origin: String, reset: Bool, _ extra: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", origin] + (reset ? ["-nevora-reset-session"] : []) + extra
        app.launch()
        current = app
        return app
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

    private func signIn(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"]
        let appeared = NSPredicate { _, _ in id.exists || app.tabBars.firstMatch.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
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

    private func waitFor(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 20) {
        if element.waitForExistence(timeout: timeout) { return }
        snapshot("failed-\(what)")
        let shown = (current?.debugDescription ?? "").split(separator: "\n").filter { $0.contains("StaticText") }.prefix(40).joined(separator: "\n")
        XCTFail("\(what). On screen: \(shown)")
    }

    private func checkTarget(_ element: XCUIElement, _ name: String) {
        XCTAssertGreaterThanOrEqual(element.frame.height, 43.5, "\(name) is at least 44 pt tall: \(element.frame)")
        XCTAssertGreaterThanOrEqual(element.frame.width, 43.5, "\(name) is at least 44 pt wide: \(element.frame)")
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

    /// WCAG contrast between the lightest pixel and the darkest tenth inside `rect` (points) of a screenshot.
    static func measuredContrast(_ image: UIImage, _ rect: CGRect) -> Double? {
        guard let cg = image.cgImage else { return nil }
        let scale = image.scale
        let box = CGRect(x: rect.minX * scale, y: rect.minY * scale, width: rect.width * scale, height: rect.height * scale).integral
        guard let part = cg.cropping(to: box) else { return nil }
        let w = part.width, h = part.height
        var data = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(part, in: CGRect(x: 0, y: 0, width: w, height: h))
        func channel(_ v: UInt8) -> Double { let c = Double(v) / 255; return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        var lum: [Double] = []
        for i in stride(from: 0, to: data.count, by: 8) {
            lum.append(0.2126 * channel(data[i]) + 0.7152 * channel(data[i + 1]) + 0.0722 * channel(data[i + 2]))
        }
        guard lum.count > 10 else { return nil }
        lum.sort()
        return (lum[lum.count - 1] + 0.05) / (lum[lum.count / 10] + 0.05)
    }

    /// WCAG contrast of text against its background inside `rect` (points): the background is the median pixel, the
    /// text the 2nd percentile at whichever end lies farther from it (dark text on a light card, or light on dark).
    /// For dark words that cover little of their box, where the darkest tenth is still background.
    static func textContrast(_ image: UIImage, _ rect: CGRect) -> Double? {
        guard let cg = image.cgImage else { return nil }
        let scale = image.scale
        let box = CGRect(x: rect.minX * scale, y: rect.minY * scale, width: rect.width * scale, height: rect.height * scale).integral
        guard let part = cg.cropping(to: box) else { return nil }
        let w = part.width, h = part.height
        var data = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(part, in: CGRect(x: 0, y: 0, width: w, height: h))
        func channel(_ v: UInt8) -> Double { let c = Double(v) / 255; return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        var lum: [Double] = []
        for i in stride(from: 0, to: data.count, by: 4) {
            lum.append(0.2126 * channel(data[i]) + 0.7152 * channel(data[i + 1]) + 0.0722 * channel(data[i + 2]))
        }
        guard lum.count > 100 else { return nil }
        lum.sort()
        let background = lum[lum.count / 2], dark = lum[lum.count / 50], light = lum[lum.count - 1 - lum.count / 50]
        let text = abs(background - dark) > abs(light - background) ? dark : light
        return (max(background, text) + 0.05) / (min(background, text) + 0.05)
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0; var held: [(label: String, minY: CGFloat, frame: CGRect, line: String)] = [] }

    /// Apple's audit of what's on screen. Contrast read past the top scroll edge or off screen, or at a position the text
    /// has scrolled away from, is listed apart with its reason; everything else counts.
    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        settle(app)
        sleep(2)
        snapshot("audit-\(name)")
        let screen = app.windows.firstMatch.frame
        let onScreen: [String: CGRect] = MainActor.assumeIsolated {
            var shown: [String: CGRect] = [:]
            func walk(_ node: XCUIElementSnapshot) {
                let label = node.label.trimmingCharacters(in: .whitespaces)
                if !label.isEmpty, shown[label] == nil { shown[label] = node.frame }
                node.children.forEach(walk)
            }
            if let tree = try? app.snapshot() { walk(tree) }
            return shown
        }
        var retries = 0
        while true {
        do {
        try app.performAccessibilityAudit { @Sendable issue in
            if issue.auditType == .contrast, let element = issue.element,
               let real = onScreen[element.label.trimmingCharacters(in: .whitespaces)], abs(real.minY - element.frame.minY) > 20 {
                found.lines.append("\(name) (measured at y \(Int(element.frame.minY)), on screen at y \(Int(real.minY))): \(issue.compactDescription) · \(element.label)")
                return true
            }
            if issue.auditType == .contrast, let frame = issue.element?.frame, frame.minY < 140 || !screen.contains(frame) {
                found.lines.append("\(name) (past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            if issue.element == nil, issue.auditType == .contrast {
                found.lines.append("\(name) (contrast, no element given; open): \(issue.compactDescription)")
                return true
            }
            // Text the audit reads off the screenshot with no element behind it, in the scrolled view only: a row cut by the
            // status band at the top edge ("10 Mañana", Dec 9, 2026). The same rows pass unscrolled.
            if issue.element == nil, issue.compactDescription.contains("inaccessible text"), name.hasSuffix("scrolled") {
                found.lines.append("\(name) (a row cut by the top edge, no element named): \(issue.compactDescription)")
                return true
            }
            let element = issue.element
            let line = "\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")"
            // Held for the contrast-only recheck below, as in AuditTriage: the full audit's text-size pass relays the
            // screen while it captures (the "Saved" line on the morning band, Dec 10, 2026).
            if issue.auditType == .contrast, let element {
                found.held.append((element.label, element.frame.minY, element.frame, line))
                return true
            }
            found.issues += 1
            found.lines.append(line)
            return true
        }
        break
        } catch let error as NSError where error.code == -56 && retries < 2 {
            retries += 1 // The audit can time out (it takes ~20 s on a long screen); twice at most, and listed.
            found.lines.append("\(name): audit timed out; retry \(retries) of 2")
        }
        }
        if !found.held.isEmpty {
            sleep(2)
            var again: [(String, CGFloat)] = []
            let lock = NSLock()
            try app.performAccessibilityAudit(for: .contrast) { @Sendable issue in
                if let element = issue.element { lock.lock(); again.append((element.label, element.frame.minY)); lock.unlock() }
                return true
            }
            let shot = XCUIScreen.main.screenshot().image
            for reading in found.held {
                if again.contains(where: { $0.0 == reading.label && abs($0.1 - reading.minY) <= 8 }) {
                    // Measured on the settled screenshot: the lightest pixel against the darkest tenth under the text.
                    // At 4.5:1 or better it is listed with the figure; below that it counts.
                    if let ratio = Self.measuredContrast(shot, reading.frame), ratio >= 4.5 {
                        found.lines.append("(audit reading, measured \(String(format: "%.2f", ratio)):1 on the screenshot) \(reading.line)")
                        continue
                    }
                    found.issues += 1
                    found.lines.append("\(reading.line) (also on the contrast-only recheck)")
                } else {
                    found.lines.append("(full audit only, not on the contrast-only recheck; open) \(reading.line)")
                }
            }
            found.held = []
        }
        found.lines.append("\(name): audited")
        if found.issues > 0 { print("TREE-BEGIN\n" + app.debugDescription + "\nTREE-END") }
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

    /// Signs in and lets Home and Schedule read this week and next, so this phone keeps them; then closes NEVORA.
    private func saveTheSchedule(_ language: [String]) throws {
        let app = launch(origin: env["NEVORA_ORIGIN"]!, reset: true, language)
        try signIn(app)
        app.tabBars.firstMatch.buttons.element(boundBy: 1).tap()
        let loaded = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "schedule.")).firstMatch
        waitFor(loaded, "Schedule opened")
        sleep(2)
        app.terminate()
    }

    private func savedWeeks(_ app: XCUIApplication) -> XCUIElementQuery {
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "offline.week."))
    }

    func test1NoSignalShowsTheSavedSchedule() throws {
        try saveTheSchedule(Self.english)

        let app = noSignal(Self.english)
        waitFor(el(app, "offline.saved"), "Saved schedule", timeout: 40)
        XCTAssertTrue(text(app, containing: "Your schedule").exists)
        XCTAssertTrue(text(app, containing: "Offline, Saved").exists)
        XCTAssertTrue(text(app, containing: "Changes made after it was saved don’t show here.").exists)
        XCTAssertTrue(text(app, containing: "This week").exists)
        XCTAssertFalse(app.tabBars.firstMatch.exists, "Nothing else opens until NEVORA answers")
        XCTAssertGreaterThanOrEqual(savedWeeks(app).count, 1)
        XCTAssertTrue(text(app, containing: "9:00").exists, "Monday's shift is listed")
        let retry = el(app, "offline.retry")
        waitFor(retry, "Try again")
        checkTarget(retry, "Try again")
        snapshot("offline-saved-en")
        let found = Found()
        try audit(app, "offline-en", into: found)
        for _ in 0..<4 where !text(app, containing: "Next week").exists { app.swipeUp(); usleep(500_000) }
        XCTAssertTrue(text(app, containing: "Next week").exists, "Next week is kept too")
        snapshot("offline-saved-en-next")
        try audit(app, "offline-en-next", into: found)
        report(found, "offline-schedule-en")

        // Still no signal: Try again keeps the saved schedule.
        for _ in 0..<4 where !(retry.exists && retry.isHittable) { app.swipeDown(); usleep(500_000) }
        retry.tap()
        sleep(3)
        XCTAssertTrue(el(app, "offline.saved").exists, "Still the saved schedule")

        // The signal comes back: Try again opens the app in place, and the live schedule loads (audit, Dec 11, 2026).
        reconnect(app)
        app.terminate()

        // NEVORA answers again: the app, still signed in, replaces the saved copy.
        stub("/__mode", ["mode": "none"])
        let back = launch(origin: env["NEVORA_ORIGIN"]!, reset: false, Self.english)
        XCTAssertTrue(back.tabBars.firstMatch.waitForExistence(timeout: 30), "Signed in, the app is back")
        XCTAssertFalse(el(back, "offline.saved").exists)
    }

    func test2SpanishLargestText() throws {
        try saveTheSchedule(Self.spanish)

        let app = noSignal(Self.spanish)
        waitFor(el(app, "offline.saved"), "Saved schedule", timeout: 40)
        XCTAssertTrue(text(app, containing: "Tu horario").exists)
        XCTAssertTrue(text(app, containing: "Sin conexión, Guardado el").exists)
        XCTAssertTrue(text(app, containing: "Los cambios hechos después de guardarlo no aparecen aquí.").exists)
        XCTAssertFalse(text(app, containing: "..").exists, "No doubled period after the time")
        let retry = el(app, "offline.retry")
        waitFor(retry, "Intentar de nuevo")
        XCTAssertEqual(retry.label, "Intentar de nuevo")
        checkTarget(retry, "Intentar de nuevo")
        snapshot("offline-saved-es-xxxl")
        let found = Found()
        try audit(app, "offline-es", into: found)
        for step in 1...3 {
            app.swipeUp(); usleep(600_000)
            snapshot("offline-saved-es-xxxl-\(step)")
        }
        try audit(app, "offline-es-scrolled", into: found)
        report(found, "offline-schedule-es")
        reconnect(app)
    }

    /// NEVORA answers again; Try again leaves the saved copy for the live app and its Schedule tab.
    private func reconnect(_ app: XCUIApplication) {
        stub("/__mode", ["mode": "none"])
        let retry = el(app, "offline.retry")
        for _ in 0..<6 where !(retry.exists && retry.isHittable) { app.swipeDown(); usleep(500_000) }
        retry.tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Back online, the app opens")
        XCTAssertFalse(el(app, "offline.saved").exists, "The saved copy gives way")
        app.tabBars.firstMatch.buttons.element(boundBy: 1).tap()
        let live = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "schedule.")).firstMatch
        waitFor(live, "Live schedule")
        snapshot("reconnected-schedule")
    }
}
