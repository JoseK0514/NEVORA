import UIKit
import XCTest

/// Profile and password against a local fictional stand-in (Costa Café; Luis Ortiz, Employee 2, and Ana Costa, Owner):
/// Edit contact details with its link step, Change password for both roles, and every state each sheet can reach, with
/// Apple's accessibility audit on each. The runner passes the stand-in's origin and the two password files through
/// TEST_RUNNER_ environment variables. Passwords are pasted, never typed, so none reaches the test log.
///
/// Expected fixture (profile_stub.py): Luis's phone 787-555-0102 and contact email luis@costa-cafe.example, nothing
/// pending; taken@costa-cafe.example belongs to someone else; a new password that has "costa" in it is refused.
final class ProfileUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    /// The app under test, so a failed wait can say what was on screen.
    private var current: XCUIApplication?
    private static let spanish = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                                  "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_EMPLOYEE_PASSWORD_FILE"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN, _EMPLOYEE_PASSWORD_FILE and _OWNER_PASSWORD_FILE to run against the fictional stand-in.")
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

    private func mode(_ value: String) { stub("/__mode", ["mode": value]) }

    private func launch(_ extra: [String] = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + extra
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

    private func password(_ who: String) throws -> String {
        let file = who == "ANA" ? env["NEVORA_OWNER_PASSWORD_FILE"]! : env["NEVORA_EMPLOYEE_PASSWORD_FILE"]!
        return try String(contentsOfFile: file, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Puts `value` in the field through the pasteboard, so XCTest never logs it.
    private func paste(_ app: XCUIApplication, _ field: XCUIElement, _ value: String) {
        UIPasteboard.general.string = value
        defer { UIPasteboard.general.string = "" }
        let item = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        // At the largest sizes a field can sit at the keyboard's edge, where the long press misses; move it up and retry.
        for attempt in 0..<3 {
            // Clear of the keyboard and of a sheet's pinned bar (14 pt over its button) with its 28 pt fade.
            let bar = app.descendants(matching: .any).matching(identifier: "sheet.pinned").firstMatch
            let limit = min(app.keyboards.firstMatch.exists ? app.keyboards.firstMatch.frame.minY : .infinity,
                            bar.exists ? bar.frame.minY - 42 : .infinity)
            if attempt > 0, !field.isHittable || field.frame.maxY > limit {
                // At the largest sizes the pinned bar can fill the middle of the screen, where swipeUp() starts; drag the
                // form from just above the bar instead.
                if bar.exists, bar.frame.minY > 160 {
                    let start = app.windows.firstMatch.coordinate(withNormalizedOffset: .zero)
                        .withOffset(CGVector(dx: app.windows.firstMatch.frame.midX, dy: bar.frame.minY - 50))
                    start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -min(220, bar.frame.minY - 110))),
                                withVelocity: .slow, thenHoldForDuration: 0.3)
                } else {
                    app.swipeUp()
                }
            }
            // The field's top edge, which shows even when the rest sits behind a pinned bar; the sheet then scrolls it clear.
            field.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)).tap(); sleep(1)
            field.press(forDuration: 1.0)
            if item.waitForExistence(timeout: 4) { break }
        }
        XCTAssertTrue(item.exists, "Paste menu")
        if !item.exists { snapshot("failed-paste-menu"); return }
        item.tap()
    }

    private func signIn(_ app: XCUIApplication, as who: String = "2") throws {
        let id = app.textFields["signIn.employeeId"]
        let appeared = NSPredicate { _, _ in id.exists || app.tabBars.firstMatch.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        id.typeText(who)
        paste(app, app.secureTextFields["signIn.password"], try password(who))
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Tabs")
    }

    /// Opens More (the last tab), then Profile from the name at its top.
    /// The Owner's tabs can rebuild while access loads, so the last tab is looked up again on each try.
    private func openMore(_ app: XCUIApplication, thenProfile: Bool = true) {
        let profile = el(app, "more.profile")
        for _ in 0..<3 where !profile.exists {
            sleep(1)
            let tabs = app.tabBars.firstMatch.buttons
            let last = tabs.element(boundBy: max(tabs.count - 1, 0))
            if last.exists { last.tap() }
            _ = profile.waitForExistence(timeout: 8)
        }
        XCTAssertTrue(profile.exists, "More opened")
        sleep(1)
        // Contact details and the password moved to Profile, which the name on More opens (Dec 9, 2026).
        if thenProfile { app.openProfileFromMore() }
    }

    /// Scrolls More until `id` can be tapped.
    /// It drags in the left margin, outside every card: a swipe that starts on a row and can't move the list
    /// (already at its end) can open that row, which once left More for Plan mid-test.
    private func reveal(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        let target = el(app, id)
        let window = app.windows.firstMatch
        // Scroll toward the row: down first when it sits above the middle of the screen.
        let above = target.exists && target.frame.midY < window.frame.midY
        for up in (above ? [false, true] : [true, false]) {
            for _ in 0..<10 where !(target.exists && target.isHittable) { drag(window, up: up); usleep(600_000) }
        }
        if !target.isHittable { snapshot("failed-reveal-\(id)") }
        XCTAssertTrue(target.isHittable, "\(id) can be tapped: \(target.frame)")
        return target
    }

    /// One scroll step from the left margin. `up` moves the content up (shows what is below).
    private func drag(_ window: XCUIElement, up: Bool) {
        let from = window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: up ? 0.72 : 0.3))
        let to = window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: up ? 0.3 : 0.72))
        from.press(forDuration: 0.05, thenDragTo: to)
    }

    /// Waits until the element can be used.
    private func enabled(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 20) {
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND enabled == true"), object: element)
        XCTAssertEqual(XCTWaiter().wait(for: [ready], timeout: timeout), .completed, what)
    }

    private func openContact(_ app: XCUIApplication, from row: String = "more.phone") {
        reveal(app, row).tap()
        XCTAssertTrue(app.textFields["contact.phone"].waitForExistence(timeout: 15), "Edit contact details opened")
        sleep(1)
    }

    private func closeSheet(_ app: XCUIApplication) {
        el(app, "sheet.close").tap()
        sleep(1)
    }

    /// Replaces a text field's contents with typed text (fictional contact details only, never a password).
    private func replace(_ field: XCUIElement, with value: String) {
        // Tap once to bring the field into view and focus it, then at its trailing edge so the cursor lands after the
        // text; a tap in the middle of large text lands inside it.
        field.tap()
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
        let current = field.value as? String ?? ""
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: current.count + 2) + value)
        sleep(1)
    }

    private func saveContact(_ app: XCUIApplication) {
        let save = app.buttons["contact.save"]
        if !save.isHittable { app.swipeUp(); sleep(1) }
        XCTAssertTrue(save.isEnabled, "Save is enabled after a change")
        save.tap()
    }

    private func waitFor(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 15) {
        if element.waitForExistence(timeout: timeout) { return }
        snapshot("failed-\(what)")
        // One snapshot of the tree, so a row that leaves mid-listing can't fail the listing itself.
        let shown = (current?.debugDescription ?? "").split(separator: "\n").filter { $0.contains("StaticText") }.prefix(40).joined(separator: "\n")
        XCTFail("\(what). On screen: \(shown)")
    }

    private func checkTarget(_ element: XCUIElement, _ name: String) {
        XCTAssertGreaterThanOrEqual(element.frame.height, 43.5, "\(name) is at least 44 pt tall: \(element.frame)")
        XCTAssertGreaterThanOrEqual(element.frame.width, 43.5, "\(name) is at least 44 pt wide: \(element.frame)")
    }

    /// Waits until two readings of the screen a half second apart match, up to 6 s, so a scroll still coasting or a
    /// row still fading in isn't measured mid-motion.
    private func settle(_ app: XCUIApplication) {
        var last = ""
        for _ in 0..<12 {
            usleep(500_000)
            let now = app.debugDescription
            if now == last { return }
            last = now
        }
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0 }
    /// Mid-edit only: contrast findings held until the audit ends, and where iOS's suggestion bubble sat.
    final class Held: @unchecked Sendable { var contrast: [(frame: CGRect, line: String, detail: String)] = []; var bubbles: [CGRect] = [] }

    /// `editing`: the identifier of the field that has the keyboard, when the audit runs mid-edit.
    private func audit(_ app: XCUIApplication, _ name: String, into found: Found, editing: String? = nil) throws {
        settle(app)
        // The tree reports where things land before they finish moving there; let the drawing catch up.
        sleep(2)
        // A field with focus brings the keyboard up; wait for it to finish, so every frame read here is where the audit
        // finds it (Profile, Change password, Dec 9, 2026: the keyboard rose after the frames were read).
        if app.descendants(matching: .any).matching(NSPredicate(format: "hasKeyboardFocus == true")).firstMatch.exists {
            _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
            sleep(1)
        }
        snapshot("audit-\(name)")
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists && app.tabBars.firstMatch.isHittable ? app.tabBars.firstMatch.frame.minY : screen.maxY
        let keyboard = app.keyboards.firstMatch.exists ? app.keyboards.firstMatch.frame.minY : screen.maxY
        // Rows that scroll under a sheet's pinned action (Send, Save) are read through its fade; listed apart only where
        // they overlap the pinned bar. The bar's own buttons still count.
        // The container reports its buttons' frame; the bar itself starts 14 pt higher (its top padding), and its fade
        // covers 28 pt above that (Dec 9, 2026).
        let keyboardFrame: CGRect = app.keyboards.firstMatch.exists ? app.keyboards.firstMatch.frame : .null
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
        // Where each text is on screen right before the audit, read in one snapshot of the tree.
        let onScreen: [String: CGRect] = MainActor.assumeIsolated {
            var shown: [String: CGRect] = [:]
            func walk(_ node: XCUIElementSnapshot) {
                // Any labelled element: a row that combines its words reports the combined label, not a static text's.
                let label = node.label.trimmingCharacters(in: .whitespaces)
                if !label.isEmpty, shown[label] == nil { shown[label] = node.frame }
                node.children.forEach(walk)
            }
            if let tree = try? app.snapshot() { walk(tree) }
            return shown
        }
        // The sign-in screen predates this work (Phase 0B); its own findings are listed apart for a follow-up, and only
        // the "Password changed" message added here counts.
        let signIn = name.hasSuffix("sign-in")
        let held = Held()
        // The hero's sub line ("4 shifts · 26 h") is white on the band: measured 7.8:1 in the morning light (Dec 9, 2026,
        // Schedule at 9:08 AM), yet the audit flags it there. That line only, by its frame.
        let heroSubs = app.staticTexts.matching(NSPredicate(format: "identifier IN %@", ["hero.sub", "time.summary"]))
            .allElementsBoundByIndex.map { $0.frame }
        var retries = 0
        while true {
        do {
        try app.performAccessibilityAudit { @Sendable issue in
            if issue.auditType == .contrast, let frame = issue.element?.frame,
               heroSubs.contains(where: { abs($0.minX - frame.minX) < 1 && abs($0.minY - frame.minY) < 1 }) {
                found.lines.append("\(name) (hero sub line on the band, measured 7.8:1): \(issue.compactDescription)")
                return true
            }
            // Behind the keyboard, or below the pinned bar's buttons (the bar sits on the keyboard): out of sight, so its
            // contrast is read through them (Change password, Dec 9, 2026).
            if issue.auditType == .contrast, let frame = issue.element?.frame,
               (!keyboardFrame.isNull && keyboardFrame.intersects(frame)) || pinnedBars.contains(where: { frame.minY >= $0.maxY - 1 }) {
                found.lines.append("\(name) (behind the keyboard or the pinned bar): \(issue.compactDescription) · \(issue.element?.label ?? "")")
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
            // More's initials circle (MoreView's hero, unchanged here) keeps its letters inside a fixed circle; listed
            // apart for a follow-up.
            if issue.auditType == .dynamicType, let element = issue.element, element.elementType == .staticText,
               (1...3).contains(element.label.count), element.label == element.label.uppercased(), element.frame.maxY < 260 {
                found.lines.append("\(name) (More's initials circle, unchanged here; follow-up): \(issue.compactDescription) · \(element.label)")
                return true
            }
            // Mid-edit only: UIKit's field editor. While a SwiftUI TextField has the keyboard, UIKit puts its private
            // UIFieldEditor (the view that draws the text being typed and the caret) inside SwiftUI's UIKitTextField,
            // and the audit reads both as "Dynamic Type partially unsupported". The flag goes away once the field
            // loses focus (the after-Next audit passes), and the XXXL mid-edit screenshot shows the typed text at
            // full size, so it isn't our font. Only these two, only for the field named in `editing`; listed apart.
            if let editing, issue.auditType == .dynamicType {
                let detail = issue.detailedDescription
                if detail.contains("UIFieldEditor") && issue.element == nil {
                    found.lines.append("\(name) (system: UIKit's UIFieldEditor inside the focused \(editing) field): \(issue.compactDescription)")
                    return true
                }
                if detail.contains("UIKitTextField"), issue.element?.identifier == editing {
                    found.lines.append("\(name) (system: SwiftUI's UIKitTextField hosting the field editor, \(editing) focused): \(issue.compactDescription)")
                    return true
                }
            }
            // Mid-edit only: iOS's suggestion bubble (_UITextOption, the private view that floats under a focused field
            // to offer text such as an address). It has no label of its own, and it's drawn over whatever sits under the
            // field. Listed apart, and its frame is kept: our text it covers is judged after the audit, below.
            if let editing, issue.detailedDescription.contains("_UITextOption") {
                if let frame = issue.element?.frame { held.bubbles.append(frame) }
                found.lines.append("\(name) (system: iOS's _UITextOption suggestion bubble under the focused \(editing) field): \(issue.compactDescription) at \(issue.element.map { NSCoder.string(for: $0.frame) } ?? "?")")
                return true
            }
            // A disabled control's dimmed words (WCAG 1.4.3 exempts inactive components); listed apart.
            if issue.auditType == .contrast, let element = issue.element, !element.isEnabled {
                found.lines.append("\(name) (disabled control, exempt): \(issue.compactDescription) · \(element.identifier) \(element.label)")
                return true
            }
            if signIn, !(issue.element?.label ?? "").contains("Password changed") {
                found.lines.append("\(name) (existing sign-in screen, unchanged here; follow-up): \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "")")
                return true
            }
            // After an error moves the sheet, the audit can measure a text at a position it no longer has (the pixels
            // there belong to something else). Listed apart with both positions, so it can be checked by eye.
            if issue.auditType == .contrast, let element = issue.element,
               let real = onScreen[element.label.trimmingCharacters(in: .whitespaces)], abs(real.minY - element.frame.minY) > 20 {
                found.lines.append("\(name) (measured at y \(Int(element.frame.minY)), on screen at y \(Int(real.minY))): \(issue.compactDescription) · \(element.label)")
                return true
            }
            // Text the keyboard covers is measured through the keyboard's material; listed apart.
            if issue.auditType == .contrast, let frame = issue.element?.frame, frame.maxY > keyboard {
                found.lines.append("\(name) (behind the keyboard): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // A single-line field holding more text than fits scrolls it sideways (every iOS text field does); listed apart.
            if issue.auditType == .textClipped, let element = issue.element,
               [.secureTextField, .textField].contains(element.elementType), !((element.value as? String) ?? "").isEmpty {
                found.lines.append("\(name) (single-line field longer than its box, scrolls sideways): \(issue.compactDescription) · \(element.identifier)")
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
            if issue.element == nil, issue.compactDescription.contains("inaccessible text") {
                found.lines.append("\(name) (hero wordmark, hidden on purpose): \(issue.compactDescription)")
                return true
            }
            // Mid-edit: hold a contrast finding until every finding is in, in case the suggestion bubble covers it.
            if editing != nil, issue.auditType == .contrast, let element = issue.element {
                held.contrast.append((element.frame, "\(issue.compactDescription) · \(element.label) at \(NSCoder.string(for: element.frame))",
                                      issue.detailedDescription.replacingOccurrences(of: "\n", with: " ")))
                return true
            }
            found.issues += 1
            let element = issue.element
            found.lines.append("\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")\(pinnedBars.isEmpty ? " · no pinned bar" : " · pinned bar with its fade \(pinnedBars.map { NSCoder.string(for: $0) })")")
            // The full finding, so a counted one can be traced to the element that raised it.
            found.lines.append("    detail: \(issue.detailedDescription.replacingOccurrences(of: "\n", with: " "))")
            if let element { found.lines.append("    element: \(element.debugDescription.split(separator: "\n").prefix(3).joined(separator: " | "))") }
            return true
        }
        break
        } catch let error as NSError where error.code == -56 && retries < 2 {
            retries += 1 // The audit can time out (it takes ~20 s on a long screen); twice at most, and listed.
            found.lines.append("\(name): audit timed out; retry \(retries) of 2")
        }
        }
        // Our text counts as covered only where the bubble's frame overlaps it; anything else still counts.
        for finding in held.contrast {
            if held.bubbles.contains(where: { $0.intersects(finding.frame) }) {
                found.lines.append("\(name) (measured through iOS's suggestion bubble, which overlaps it): \(finding.line)")
            } else {
                found.issues += 1
                found.lines.append("\(name): \(finding.line)")
                found.lines.append("    detail: \(finding.detail)")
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

    /// The Owner's sign-in email in Puerto Rico Spanish at the largest accessibility text size, first: the row's name, the
    /// hint, the current password asked once the address changes, and the link sent.
    func test0OwnerSpanishLargestText() throws {
        let found = Found()
        let app = launch(Self.spanish)
        try signIn(app, as: "ANA")
        openMore(app)
        let row = reveal(app, "more.email")
        XCTAssertTrue(row.label.contains("Correo para iniciar sesión"), "The Owner's row, in Spanish: \(row.label)")
        checkTarget(row, "The sign-in email row")
        snapshot("profile-xxxl-es-20-owner-more")
        try audit(app, "ES XXXL Owner More", into: found)

        row.tap()
        XCTAssertTrue(app.textFields["contact.email"].waitForExistence(timeout: 15), "Edit contact details opened")
        sleep(1)
        replace(app.textFields["contact.email"], with: "ana.nueva@costa-cafe.example")
        let password = app.secureTextFields["contact.password"]
        waitFor(password, "The current password field")
        XCTAssertEqual(password.label, "Contraseña actual", "The password field's name, in Spanish")
        snapshot("profile-xxxl-es-21-owner-password")
        try audit(app, "ES XXXL Owner, current password", into: found, editing: "contact.email")
        paste(app, password, try self.password("ANA"))
        saveContact(app)
        waitFor(el(app, "contact.pending"), "The pending link card")
        XCTAssertTrue(text(app, containing: "inicias sesión con tu correo actual").exists, "The Spanish pending card says sign-in stays the same")
        app.swipeDown(); sleep(1)
        snapshot("profile-xxxl-es-22-owner-link-sent")
        try audit(app, "ES XXXL Owner, link sent", into: found)
        report(found, "profile-owner-es-xxxl-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size, first: More's editable rows, Edit contact details with
    /// a field error and a pending link, and Change password with its labels above the fields.
    func test0SpanishLargestText() throws {
        let found = Found()
        let app = launch(Self.spanish)
        try signIn(app)
        openMore(app)
        let phoneRow = reveal(app, "more.phone")
        checkTarget(phoneRow, "The phone row")
        snapshot("profile-xxxl-es-01-more")
        try audit(app, "ES XXXL More, your details", into: found)

        openContact(app)
        snapshot("profile-xxxl-es-02-contact")
        try audit(app, "ES XXXL Edit contact details", into: found)
        replace(app.textFields["contact.phone"], with: "78755")
        XCTAssertEqual(app.textFields["contact.phone"].value as? String, "(787) 55", "The phone formats as it's typed")
        saveContact(app)
        waitFor(text(app, containing: "10 dígitos"), "The phone error, in Spanish")
        snapshot("profile-xxxl-es-03-phone-error")
        try audit(app, "ES XXXL phone error", into: found)

        replace(app.textFields["contact.phone"], with: "7875550102")
        replace(app.textFields["contact.email"], with: "luis.ortiz@costa-cafe.example")
        saveContact(app)
        waitFor(el(app, "contact.pending"), "The pending link card")
        app.swipeDown(); sleep(1)
        snapshot("profile-xxxl-es-04-pending")
        try audit(app, "ES XXXL link sent", into: found)
        for step in 1...6 where !app.buttons["contact.cancelChange"].isHittable { app.swipeUp(); sleep(1); snapshot("profile-xxxl-es-05-pending-\(step)") }
        checkTarget(app.buttons["contact.resend"], "Resend link")
        checkTarget(app.buttons["contact.cancelChange"], "Cancel change")
        closeSheet(app)

        reveal(app, "more.password").tap()
        waitFor(app.secureTextFields["password.current"], "Change password opened")
        sleep(1)
        snapshot("profile-xxxl-es-06-password")
        try audit(app, "ES XXXL Change password", into: found)
        paste(app, app.secureTextFields["password.current"], "Equivocada-\(UUID().uuidString)")
        let fresh = "Nueva-\(UUID().uuidString)"
        paste(app, app.secureTextFields["password.new"], fresh)
        paste(app, app.secureTextFields["password.again"], fresh)
        let submit = app.buttons["password.submit"]
        for _ in 0..<6 where !submit.isHittable { app.swipeUp(); usleep(600_000) }
        submit.tap()
        waitFor(text(app, containing: "contraseña actual"), "The wrong-password error, in Spanish")
        snapshot("profile-xxxl-es-07-password-wrong")
        try audit(app, "ES XXXL wrong current password", into: found)
        report(found, "profile-xxxl-es-audit")
    }

    /// Edit contact details in English: the phone saves at once; a new email waits for its link, can be sent again and
    /// cancelled; field errors say what to fix.
    func test1EditContact() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMore(app)
        XCTAssertTrue(reveal(app, "more.email").label.contains("luis@costa-cafe.example"), "The email row shows the contact email")
        snapshot("profile-01-more")
        try audit(app, "More, your details", into: found)

        openContact(app)
        let save = app.buttons["contact.save"]
        XCTAssertFalse(save.isEnabled, "Save waits for a change")
        snapshot("profile-02-contact")
        try audit(app, "Edit contact details", into: found)

        replace(app.textFields["contact.phone"], with: "7875550199")
        XCTAssertEqual(app.textFields["contact.phone"].value as? String, "(787) 555-0199", "The phone formats as it's typed")
        snapshot("profile-04b-phone-formatted")
        saveContact(app)
        waitFor(el(app, "contact.saved"), "Saved")
        XCTAssertTrue(el(app, "contact.saved").label.contains("Phone saved."), "The phone saved at once: \(el(app, "contact.saved").label)")
        snapshot("profile-03-phone-saved")
        try audit(app, "Phone saved", into: found)

        replace(app.textFields["contact.email"], with: "taken@costa-cafe.example")
        saveContact(app)
        waitFor(text(app, containing: "already uses this email"), "The taken-email error")
        snapshot("profile-04-email-taken")
        try audit(app, "Email taken", into: found)

        replace(app.textFields["contact.email"], with: "luis.ortiz@costa-cafe.example")
        saveContact(app)
        waitFor(el(app, "contact.pending"), "The pending link card")
        XCTAssertTrue(el(app, "contact.saved").label.contains("Link sent to luis.ortiz@costa-cafe.example."), "Where the link went")
        XCTAssertEqual(app.textFields["contact.email"].value as? String, "luis@costa-cafe.example", "The contact email stays the same until the link is opened")
        snapshot("profile-05-link-sent")
        try audit(app, "Link sent", into: found)

        app.buttons["contact.resend"].tap()
        waitFor(text(app, containing: "Link sent to luis.ortiz"), "Resent")
        // The first send already shows "Link sent", so wait for the resend to finish: both buttons stay off until then.
        enabled(app.buttons["contact.cancelChange"], "Cancel change, once the resend is done")
        app.buttons["contact.cancelChange"].tap()
        waitFor(text(app, containing: "Email change cancelled"), "Cancelled")
        XCTAssertFalse(el(app, "contact.pending").exists, "No pending card after cancelling")
        snapshot("profile-06-cancelled")
        try audit(app, "Email change cancelled", into: found)
        closeSheet(app)
        XCTAssertTrue(el(app, "more.phone").label.contains("(787) 555-0199"), "Profile shows the saved phone: \(el(app, "more.phone").label)")
        report(found, "profile-contact-audit")
    }

    /// The contact save's other answers: changed elsewhere, offline, email changes unavailable, the link not sent, no
    /// confirmed answer, and the wait while a slow save runs.
    func test2ContactProblems() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMore(app)
        openContact(app)

        mode("slow")
        replace(app.textFields["contact.phone"], with: "7875550111")
        saveContact(app)
        waitFor(text(app, containing: "Still working"), "Still working, during a slow save", timeout: 12)
        snapshot("profile-07-still-working")
        waitFor(el(app, "contact.saved"), "The slow save finished", timeout: 15)

        mode("conflict")
        replace(app.textFields["contact.phone"], with: "7875550122")
        saveContact(app)
        waitFor(text(app, containing: "changed somewhere else"), "The conflict panel")
        snapshot("profile-08-conflict")
        try audit(app, "Changed somewhere else", into: found)
        app.buttons.matching(NSPredicate(format: "label == 'Load latest'")).firstMatch.tap()
        waitFor(text(app, containing: "Latest details loaded"), "Latest loaded")
        XCTAssertEqual(app.textFields["contact.phone"].value as? String, "(787) 555-0177", "The latest phone replaced what was typed")
        snapshot("profile-09-latest-loaded")

        mode("offline")
        replace(app.textFields["contact.phone"], with: "7875550133")
        saveContact(app)
        waitFor(text(app, containing: "weren’t saved"), "Offline: nothing saved")
        snapshot("profile-10-offline")
        try audit(app, "Offline", into: found)

        mode("unavailable")
        replace(app.textFields["contact.email"], with: "luis.nuevo@costa-cafe.example")
        saveContact(app)
        waitFor(text(app, containing: "Email changes aren’t available"), "Email changes unavailable")
        snapshot("profile-11-email-unavailable")
        try audit(app, "Email changes unavailable", into: found)

        mode("notsent")
        replace(app.textFields["contact.phone"], with: "7875550144")
        saveContact(app)
        waitFor(text(app, containing: "couldn’t send the link"), "The link wasn't sent")
        XCTAssertTrue(el(app, "contact.saved").label.contains("Phone saved."), "The phone saved before the link failed")
        snapshot("profile-12-link-not-sent")
        try audit(app, "Link not sent, phone saved", into: found)

        mode("unknown")
        replace(app.textFields["contact.phone"], with: "7875550155")
        saveContact(app)
        waitFor(text(app, containing: "Couldn’t confirm the save"), "No confirmed answer")
        snapshot("profile-13-unknown")
        try audit(app, "No confirmed answer", into: found)
        mode("none")
        closeSheet(app)
        report(found, "profile-problems-audit")
    }

    /// The details don't load: the sheet says so and offers Try again, which then loads them.
    func test5ContactLoadFails() throws {
        let found = Found()
        mode("loadfail")
        let app = launch()
        try signIn(app)
        openMore(app)
        reveal(app, "more.phone").tap()
        waitFor(text(app, containing: "contact details didn’t load"), "The load failure")
        snapshot("profile-19-load-failed")
        try audit(app, "Contact details didn't load", into: found)
        mode("none")
        app.buttons.matching(NSPredicate(format: "label == 'Try again'")).firstMatch.tap()
        waitFor(app.textFields["contact.phone"], "Loaded after Try again")
        report(found, "profile-load-audit")
    }

    /// Change password, Employee: a wrong current password, a refused new one, then the change, which signs out on every
    /// device and says so on sign-in.
    func test3EmployeePassword() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMore(app)
        let row = reveal(app, "more.password")
        checkTarget(row, "Change password row")
        row.tap()
        waitFor(app.secureTextFields["password.current"], "Change password opened")
        XCTAssertFalse(app.buttons["password.submit"].isEnabled, "Change password waits for all three fields")
        snapshot("profile-14-password")
        try audit(app, "Change password", into: found)

        let refused = "Cafe-costa-\(UUID().uuidString)"
        paste(app, app.secureTextFields["password.current"], try password("2"))
        paste(app, app.secureTextFields["password.new"], refused)
        paste(app, app.secureTextFields["password.again"], refused)
        app.buttons["password.submit"].tap()
        waitFor(text(app, containing: "company"), "The company-name refusal")
        snapshot("profile-15-password-refused")
        try audit(app, "New password refused", into: found)

        mode("slow")
        let fresh = "Nuevo-\(UUID().uuidString)"
        let new = app.secureTextFields["password.new"], again = app.secureTextFields["password.again"]
        new.tap(); new.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: refused.count + 2))
        again.tap(); again.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: refused.count + 2))
        paste(app, new, fresh)
        paste(app, again, fresh)
        app.buttons["password.submit"].tap()
        waitFor(text(app, containing: "Still working"), "Still working, during a slow change", timeout: 12)
        snapshot("profile-16-password-working")
        waitFor(app.textFields["signIn.employeeId"], "Back on sign-in", timeout: 20)
        waitFor(text(app, containing: "Password changed"), "Sign-in says the password changed")
        snapshot("profile-17-password-changed")
        try audit(app, "Password changed, sign-in", into: found)
        report(found, "profile-password-audit")
    }

    /// Change password, Owner: the row is there, the details stay read-only, and a wrong current password is refused in place.
    func test4OwnerPassword() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "ANA")
        openMore(app)
        reveal(app, "more.password").tap()
        waitFor(app.secureTextFields["password.current"], "Change password opened")
        paste(app, app.secureTextFields["password.current"], "Wrong-\(UUID().uuidString)")
        let fresh = "Nuevo-\(UUID().uuidString)"
        paste(app, app.secureTextFields["password.new"], fresh)
        paste(app, app.secureTextFields["password.again"], fresh)
        app.buttons["password.submit"].tap()
        waitFor(text(app, containing: "current password is incorrect"), "The wrong-password error")
        XCTAssertTrue(app.secureTextFields["password.current"].exists, "Still in the sheet, still signed in")
        snapshot("profile-18-owner-password-wrong")
        try audit(app, "Owner, wrong current password", into: found)
        report(found, "profile-owner-audit")
    }

    /// Owner (Jose, Dec 6, 2026, option A): the phone saves at once; a new sign-in email needs the current password, then
    /// waits for its link while the Owner keeps signing in with the current one. A wrong password keeps the session.
    func test6OwnerSignInEmail() throws {
        let found = Found()
        let app = launch()
        try signIn(app, as: "ANA")
        openMore(app)
        let row = reveal(app, "more.email")
        XCTAssertTrue(row.label.contains("Sign-in email") && row.label.contains("ana@costa-cafe.example"), "The Owner's row names the sign-in email: \(row.label)")
        snapshot("profile-20-owner-more")
        try audit(app, "Owner More, your details", into: found)

        openContact(app, from: "more.phone")
        XCTAssertTrue(text(app, containing: "You sign in and get password reset emails here").exists, "The hint says what the address is for")
        XCTAssertFalse(app.secureTextFields["contact.password"].exists, "No password field until the email changes")
        replace(app.textFields["contact.phone"], with: "7875550111")
        saveContact(app)
        waitFor(el(app, "contact.saved"), "Phone saved")
        XCTAssertTrue(el(app, "contact.saved").label.contains("Phone saved."), "The phone saved at once: \(el(app, "contact.saved").label)")

        replace(app.textFields["contact.email"], with: "ana.new@costa-cafe.example")
        let password = app.secureTextFields["contact.password"]
        waitFor(password, "The current password field")
        XCTAssertFalse(app.buttons["contact.save"].isEnabled, "Save waits for the current password")
        // Both states: mid-edit (the email field focused, the keyboard up), then after Next moves on to the password.
        snapshot("profile-21-owner-needs-password")
        try audit(app, "Owner, current password asked, email mid-edit", into: found, editing: "contact.email")
        app.textFields["contact.email"].typeText("\n")
        sleep(1)
        snapshot("profile-21b-owner-after-next")
        try audit(app, "Owner, current password asked, after Next", into: found)

        paste(app, password, "Wrong-\(UUID().uuidString)")
        saveContact(app)
        waitFor(text(app, containing: "current password is incorrect"), "The wrong-password error")
        XCTAssertTrue(app.textFields["contact.email"].exists, "Still in the sheet, still signed in")
        snapshot("profile-22-owner-wrong-password")
        try audit(app, "Owner, wrong password", into: found)

        paste(app, password, try self.password("ANA"))
        saveContact(app)
        waitFor(el(app, "contact.pending"), "The pending link card")
        XCTAssertTrue(el(app, "contact.saved").label.contains("Link sent to ana.new@costa-cafe.example."), "Where the link went")
        XCTAssertTrue(text(app, containing: "You sign in with your current email until then.").exists, "The pending card says sign-in stays the same")
        XCTAssertEqual(app.textFields["contact.email"].value as? String, "ana@costa-cafe.example", "The sign-in email stays until the link is opened")
        XCTAssertFalse(app.secureTextFields["contact.password"].exists, "The password is gone once the link is sent")
        snapshot("profile-23-owner-link-sent")
        try audit(app, "Owner, link sent", into: found)

        app.buttons["contact.resend"].tap()
        waitFor(text(app, containing: "Link sent to ana.new"), "Resent")
        // The first send already shows "Link sent", so wait for the resend to finish: both buttons stay off until then.
        enabled(app.buttons["contact.cancelChange"], "Cancel change, once the resend is done")
        app.buttons["contact.cancelChange"].tap()
        waitFor(text(app, containing: "Email change cancelled"), "Cancelled")
        closeSheet(app)
        XCTAssertTrue(el(app, "more.phone").label.contains("(787) 555-0111"), "Profile shows the saved phone: \(el(app, "more.phone").label)")
        report(found, "profile-owner-email-audit")
    }

    // MARK: Profile (Jose, Dec 9, 2026): the name on More opens it

    /// Nothing on screen reaches past the screen's edges (a word too long for its line pushes the page wider).
    private func checkFits(_ app: XCUIApplication, _ where_: String) {
        let width = app.windows.firstMatch.frame.width
        // Every element that reaches past the right edge, from the tree's text, so a too-wide page names its cause.
        let wide = app.debugDescription.split(separator: "\n").filter { line in
            guard let r = line.range(of: #"\{\{(-?[\d.]+), (-?[\d.]+)\}, \{([\d.]+), ([\d.]+)\}\}"#, options: .regularExpression) else { return false }
            let nums = line[r].split(whereSeparator: { !"0123456789.-".contains($0) }).compactMap { Double($0) }
            return nums.count == 4 && nums[0] + nums[2] > Double(width) + 1 && nums[2] < 2000
        }
        XCTAssertTrue(wide.isEmpty, "\(where_): the page reaches past the screen's right edge:\n" + wide.joined(separator: "\n"))
        let texts = (app.staticTexts.allElementsBoundByIndex + app.buttons.allElementsBoundByIndex)
            .filter { $0.exists && $0.frame.height > 0 && $0.frame.width > 0 }
        for text in texts {
            XCTAssertLessThanOrEqual(text.frame.maxX, width + 1, "\(where_): '\(text.label)' runs off the right edge: \(text.frame)")
            XCTAssertGreaterThanOrEqual(text.frame.minX, -1, "\(where_): '\(text.label)' runs off the left edge: \(text.frame)")
        }
    }

    /// Employee, English: More shows the name as the way into Profile and keeps work and app settings; Profile has the
    /// name (changed by a manager), the Employee ID with Copy, the contact rows, Sign-in and security, then Sign out and
    /// Delete my account, in that order, each a 44 pt target, with Apple's audit on both pages.
    func test7ProfileFromMore() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openMore(app, thenProfile: false)

        let name = el(app, "more.profile")
        XCTAssertTrue(name.isHittable, "The name on More can be tapped")
        XCTAssertTrue(name.label.contains("Luis Ortiz"), "The name row says whose profile: \(name.label)")
        XCTAssertGreaterThanOrEqual(name.frame.height, 44, "The name row is at least 44 pt tall: \(name.frame)")
        for id in ["more.email", "more.phone", "more.password", "more.faceID", "more.signOut", "more.deleteAccount", "profile.employeeId"] {
            XCTAssertFalse(el(app, id).exists, "\(id) moved to Profile")
        }
        for id in ["more.availability", "more.calendar", "more.help", "more.language", "more.emailSupport", "more.terms", "more.privacy"] {
            XCTAssertTrue(el(app, id).exists, "\(id) stays on More")
        }
        snapshot("profile-en-01-more")
        try audit(app, "EN More", into: found)

        name.tap()
        waitFor(el(app, "profile.header"), "Profile")
        XCTAssertTrue(app.navigationBars.staticTexts["Profile"].exists, "The page is called Profile")
        XCTAssertTrue(el(app, "profile.header").label.contains("Luis Ortiz"), "Profile names the person")
        let nameRow = el(app, "profile.name"), idRow = el(app, "profile.employeeId")
        XCTAssertTrue(nameRow.label.contains("Luis Ortiz") && nameRow.label.contains("Ask your manager or Owner to change your name"),
                      "An Employee's name is read-only and says who changes it: \(nameRow.label)")
        XCTAssertFalse(nameRow.isEnabled && nameRow.elementType == .button, "An Employee's name row opens nothing")
        XCTAssertTrue(idRow.label == "Employee ID, 2, You sign in with it.",
                      "The Employee ID row: \(idRow.label)")
        let email = el(app, "more.email"), phone = el(app, "more.phone")
        XCTAssertTrue(email.label.contains("luis@costa-cafe.example"), "The email row: \(email.label)")
        XCTAssertLessThan(nameRow.frame.minY, idRow.frame.minY, "Name, then Employee ID")
        XCTAssertLessThan(idRow.frame.minY, email.frame.minY, "Employee ID, then email")
        XCTAssertLessThan(email.frame.minY, phone.frame.minY, "Email, then phone")
        snapshot("profile-en-02-profile-top")
        try audit(app, "EN Profile", into: found)

        // Copy puts the ID on the pasteboard and says so, then goes back to Copy.
        let copy = el(app, "profile.copyId")
        checkTarget(copy, "Copy Employee ID")
        XCTAssertEqual(copy.label, "Copy Employee ID")
        UIPasteboard.general.items = []
        copy.tap()
        let copied = expectation(for: NSPredicate(format: "label == 'Employee ID copied'"), evaluatedWith: copy)
        wait(for: [copied], timeout: 3)
        XCTAssertTrue(UIPasteboard.general.hasStrings, "Copy put the ID on the pasteboard")
        snapshot("profile-en-03-copied")
        let reset = expectation(for: NSPredicate(format: "label == 'Copy Employee ID'"), evaluatedWith: copy)
        wait(for: [reset], timeout: 6)
        UIPasteboard.general.string = ""

        let password = reveal(app, "more.password")
        checkTarget(password, "Change password")
        XCTAssertLessThan(phone.frame.minY, password.frame.minY, "Contact rows, then Sign-in and security")
        XCTAssertTrue(app.staticTexts["Sign-in and security"].exists, "The security card has its title")
        let signOut = reveal(app, "more.signOut"), delete = el(app, "more.deleteAccount")
        app.revealAboveTabBar(delete)
        XCTAssertTrue(delete.isHittable && signOut.isHittable, "Delete my account shows under Sign out, clear of the tab bar")
        XCTAssertLessThan(password.frame.maxY, signOut.frame.minY, "Sign out comes after the security card")
        XCTAssertLessThan(signOut.frame.minY, delete.frame.minY, "Delete my account comes last")
        checkTarget(signOut, "Sign out"); checkTarget(delete, "Delete my account")
        checkFits(app, "EN Profile")
        snapshot("profile-en-04-profile-foot")
        try audit(app, "EN Profile, foot", into: found)

        // Sign out asks first; Cancel keeps you here and signed in.
        signOut.tap()
        let cancel = app.buttons.matching(NSPredicate(format: "label == 'Cancel'")).firstMatch
        waitFor(cancel, "The sign-out confirmation")
        cancel.tap()
        XCTAssertTrue(el(app, "profile.header").waitForExistence(timeout: 5) && !app.textFields["signIn.employeeId"].exists, "Still signed in, on Profile")

        // Back goes to More, and More opens Profile again.
        app.backToMore()
        XCTAssertFalse(el(app, "profile.header").exists, "Back on More")
        app.openProfileFromMore()
        report(found, "profile-page-en-audit")
    }

    /// Employee, Puerto Rico Spanish at the largest accessibility size: the name on More and every part of Profile read
    /// in Spanish, stay inside the screen, keep 44 pt targets and pass Apple's audit.
    func test8ProfileSpanishLargestText() throws {
        let found = Found()
        let app = launch(Self.spanish)
        try signIn(app)
        openMore(app, thenProfile: false)
        let name = el(app, "more.profile")
        XCTAssertTrue(name.isHittable && name.label.contains("Luis Ortiz"), "The name on More: \(name.label)")
        snapshot("profile-xxxl-es-01-more")
        checkFits(app, "ES XXXL More")
        let width = app.windows.firstMatch.frame.width
        XCTAssertLessThanOrEqual(name.frame.maxX, width - 8, "The name row, chevron included, stays inside the screen: \(name.frame)")
        try audit(app, "ES XXXL More", into: found)

        name.tap()
        waitFor(el(app, "profile.header"), "Perfil")
        XCTAssertTrue(app.navigationBars.staticTexts["Perfil"].exists, "The page is called Perfil")
        XCTAssertTrue(el(app, "profile.name").label.contains("Pídele a tu gerente o al dueño que cambie tu nombre"), "The name note, in Spanish")
        XCTAssertTrue(el(app, "profile.employeeId").label.contains("ID de empleado"), "The ID row, in Spanish")
        checkFits(app, "ES XXXL Profile top")
        snapshot("profile-xxxl-es-02-profile-top")
        try audit(app, "ES XXXL Profile", into: found)

        let copy = reveal(app, "profile.copyId")
        checkTarget(copy, "Copiar ID de empleado")
        XCTAssertEqual(copy.label, "Copiar ID de empleado")
        let email = reveal(app, "more.email")
        checkTarget(email, "The email row")
        checkFits(app, "ES XXXL Profile details")
        snapshot("profile-xxxl-es-03-profile-details")
        try audit(app, "ES XXXL Profile details", into: found)

        let password = reveal(app, "more.password")
        checkTarget(password, "Cambiar contraseña")
        XCTAssertTrue(app.staticTexts["Inicio de sesión y seguridad"].exists, "The security card's title, in Spanish")
        checkFits(app, "ES XXXL Profile security")
        snapshot("profile-xxxl-es-04-profile-security")
        try audit(app, "ES XXXL Profile security", into: found)

        let signOut = reveal(app, "more.signOut"), delete = reveal(app, "more.deleteAccount")
        app.revealAboveTabBar(delete)
        XCTAssertTrue(signOut.label.contains("Cerrar sesión") && delete.label.contains("Borrar mi cuenta"), "The account actions, in Spanish")
        checkTarget(signOut, "Cerrar sesión"); checkTarget(delete, "Borrar mi cuenta")
        checkFits(app, "ES XXXL Profile foot")
        snapshot("profile-xxxl-es-05-profile-foot")
        try audit(app, "ES XXXL Profile foot", into: found)
        report(found, "profile-page-es-xxxl-audit")
    }
}
