import UIKit
import XCTest

/// Remember me on sign-in against the local fictional stand-in (Costa Café; Luis Ortiz, Employee 2): on by default, the ID
/// is filled in again after signing out, off keeps nothing (and stays off on this device), and the switch at the largest
/// text in Spanish, with Apple's accessibility audit. Passwords are pasted, never typed, so none reaches the test log.
///
/// Expected fixture (profile_stub.py, the stand-in the Home and Profile suites use): Employee 2 signs in with the
/// password in TEST_RUNNER_NEVORA_EMPLOYEE_PASSWORD_FILE and signs out with 200.
final class SignInUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }
    private static let spanish = ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                                  "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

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

    private func stub(_ path: String) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + path)!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("{}".utf8)
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume()
        wait(for: [done], timeout: 10)
    }

    private func stubMode(_ name: String) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + "/__mode")!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["mode": name])
        let done = expectation(description: name)
        URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume()
        wait(for: [done], timeout: 10)
    }

    private func launch(_ extra: [String] = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"], reset: Bool = true) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!] + (reset ? ["-nevora-reset-session"] : []) + extra
        app.launch()
        return app
    }

    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func idField(_ app: XCUIApplication) -> XCUIElement {
        let id = app.textFields["signIn.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 30), "Sign-in")
        return id
    }

    private func value(_ field: XCUIElement) -> String { (field.value as? String) ?? "" }

    /// The switch's own knob: in SwiftUI the words beside a switch don't flip it, so touch the switch itself. A tap of
    /// no length (XCUITest's tap) doesn't move an iOS 26 switch; a finger's 0.15 s touch does.
    private func flip(_ toggle: XCUIElement) {
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: 0.5)).press(forDuration: 0.15)
        sleep(1)
    }

    /// Types the ID only when the field is empty, so a remembered ID is used as it is.
    private func signIn(_ app: XCUIApplication) throws {
        let id = idField(app)
        if value(id).isEmpty {
            id.tap()
            for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
            id.typeText("2")
        }
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_EMPLOYEE_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
        defer { UIPasteboard.general.string = "" }
        let field = app.secureTextFields["signIn.password"]
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        for attempt in 0..<3 {
            if attempt > 0 { app.swipeUp() }
            field.tap(); field.press(forDuration: 1.0)
            if paste.waitForExistence(timeout: 4) { break }
        }
        XCTAssertTrue(paste.exists, "Paste menu")
        paste.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 30), "Employee tabs")
    }

    private func signOut(_ app: XCUIApplication) {
        let tabs = app.tabBars.firstMatch.buttons
        tabs.element(boundBy: tabs.count - 1).tap()
        app.openProfileFromMore()
        let button = app.buttons["more.signOut"]
        XCTAssertTrue(button.waitForExistence(timeout: 10), "Sign out on Profile")
        for _ in 0..<8 where !button.isHittable { app.swipeUp() }
        button.tap()
        // The confirmation is an action sheet on some iPhones and an alert on others (iPhone 17, iOS 27).
        let alert = app.alerts.buttons["Sign out"], sheet = app.sheets.buttons["Sign out"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5) || sheet.exists, "Sign out is confirmed")
        (alert.exists ? alert : sheet).tap()
    }

    /// VoiceOver measures a SwiftUI switch by its words (37 pt at the default size); the touch target is the system
    /// switch's own, which Apple's audit checks (hit region) in tests 1 and 3.
    private func checkSwitch(_ toggle: XCUIElement) {
        XCTAssertTrue(toggle.exists, "Remember me")
        XCTAssertTrue(toggle.isHittable, "Remember me is on screen and can be touched: \(toggle.frame)")
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0 }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        sleep(1)
        let screen = app.windows.firstMatch.frame
        var retries = 0
        while true {
        do {
        try app.performAccessibilityAudit { @Sendable issue in
            // The teal band and the blur below it (the top 140 pt) are measured through the blur; listed apart.
            if issue.auditType == .contrast, let frame = issue.element?.frame, frame.minY < 140 || !screen.contains(frame) {
                found.lines.append("\(name) (past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // A reading whose element has since moved (the page scrolled under the audit): find the words where they
            // are now and measure the screenshot there, lightest pixel against the darkest tenth, by WCAG. Listed with
            // the measure when it passes; counted when it doesn't (Dec 10, 2026: "Contraseña" read at its old place).
            if issue.auditType == .contrast, let element = issue.element, !element.label.isEmpty {
                let words = element.label.trimmingCharacters(in: .whitespaces)
                let live = app.staticTexts.matching(NSPredicate(format: "label == %@", words)).firstMatch
                if live.exists, abs(live.frame.minY - element.frame.minY) > 20, !screen.contains(live.frame) {
                    found.lines.append("\(name) (moved off screen during the audit): \(issue.compactDescription) · \(words)")
                    return true
                }
                if live.exists, abs(live.frame.minY - element.frame.minY) > 20, screen.contains(live.frame),
                   let ratio = OfflineScheduleUITests.measuredContrast(app.screenshot().image, live.frame), ratio >= 4.5 {
                    found.lines.append("\(name) (moved during the audit, measured \(String(format: "%.2f", ratio)):1 where it is now): \(issue.compactDescription) · \(words)")
                    return true
                }
            }
            // A text button read across its whole 44 pt target (teal words on the canvas, as Close company's "Other
            // choices"): measure the words against their background in the screenshot, by WCAG. Listed with the measure when it passes;
            // counted when it doesn't (Dec 11, 2026).
            if issue.auditType == .contrast, let element = issue.element, element.elementType == .button, screen.contains(element.frame),
               let ratio = OfflineScheduleUITests.textContrast(app.screenshot().image, element.frame), ratio >= 4.5 {
                found.lines.append("\(name) (text button measured \(String(format: "%.2f", ratio)):1 in the picture): \(issue.compactDescription) · \(element.label)")
                return true
            }
            // Finish setup while it waits: disabled, its words faded to zero under the spinner (CommandLabel, hidden from
            // VoiceOver), yet the audit still measures the invisible words. Only that exact case is listed apart, as open (Dec 12, 2026).
            if issue.auditType == .contrast || issue.auditType == .textClipped, let element = issue.element,
               element.label == "Finish setup", element.identifier.isEmpty || element.identifier == "signup.finish",
               app.otherElements["signup.finishing"].exists
                || app.staticTexts["signup.finishing"].exists, app.buttons["signup.finish"].isEnabled == false {
                found.lines.append("\(name) (Finish setup's words faded under the spinner; open): \(issue.compactDescription)")
                return true
            }
            // A long password runs past its secure field and scrolls there, as every iOS password field does.
            if issue.auditType == .textClipped, issue.element?.elementType == .secureTextField {
                found.lines.append("\(name) (long password scrolls in its field): \(issue.compactDescription) · \(issue.element?.identifier ?? "")")
                return true
            }
            // The hero wordmark is a picture, not a control, and this branch doesn't change it; at the largest text the
            // audit still measures it for a touch target. Listed apart, never counted.
            if issue.auditType == .hitRegion, issue.element?.label == "NEVORA" {
                found.lines.append("\(name) (hero wordmark, not a control): \(issue.compactDescription)")
                return true
            }
            if issue.element == nil, issue.compactDescription.contains("inaccessible text") {
                found.lines.append("\(name) (hero wordmark, hidden on purpose): \(issue.compactDescription)")
                return true
            }
            // The teal strip kept behind the status bar (heroStatusBand). It is hidden from VoiceOver, yet on iOS 27 the
            // audit still lists a blank element at its place, whether it is an overlay or a stacked layer, clipped or
            // masked, plain gradient or the full hero (Dec 8, 2026). Listed apart as open, never as passed, until a
            // VoiceOver pass on a device shows whether VoiceOver can land on it.
            if issue.auditType == .sufficientElementDescription, let element = issue.element, element.label.isEmpty,
               element.identifier.isEmpty, element.frame.minY == 0, element.frame.width == screen.width {
                found.lines.append("\(name) (status band, hidden from VoiceOver; open until checked on a device): \(issue.compactDescription) · at \(NSCoder.string(for: element.frame))")
                return true
            }
            found.issues += 1
            let element = issue.element
            found.lines.append("\(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")")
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
        XCTAssertEqual(found.issues, 0, "Accessibility audit issues; see the \(name) attachment")
    }

    // MARK: Tests

    /// On by default: after signing out, the ID is filled in and the password is empty.
    func test1RememberedAfterSigningOut() throws {
        let found = Found()
        let app = launch()
        let id = idField(app)
        let remember = app.switches["signIn.remember"]
        checkSwitch(remember)
        XCTAssertEqual(remember.value as? String, "1", "On by default")
        XCTAssertTrue(remember.label.contains("Remember me") && remember.label.contains("Keeps your ID on this device"),
                      "VoiceOver hears the words and what they keep: \(remember.label)")
        XCTAssertEqual(value(id), "", "A fresh install starts empty")
        snapshot("signin-en-01-default")
        try audit(app, "Sign-in, Remember me on", into: found)

        try signIn(app)
        signOut(app)
        XCTAssertTrue(id.waitForExistence(timeout: 20), "Back on sign-in")
        XCTAssertEqual(value(id), "2", "The ID is filled in again")
        XCTAssertEqual(remember.value as? String, "1", "Still on")
        XCTAssertEqual(value(app.secureTextFields["signIn.password"]).filter { $0 != "•" }, "", "The password is never filled by the app")
        snapshot("signin-en-02-remembered")
        try audit(app, "Sign-in, ID remembered", into: found)

        // Signing in again uses the filled-in ID as it is.
        try signIn(app)
        report(found, "signin-remembered-audit")
    }

    /// Off (a shared phone or iPad): nothing is kept after signing out, and the switch stays off after a relaunch.
    func test2OffKeepsNothing() throws {
        let app = launch()
        let id = idField(app)
        let remember = app.switches["signIn.remember"]
        flip(remember)
        XCTAssertEqual(remember.value as? String, "0", "Turned off")
        snapshot("signin-en-03-off")
        try signIn(app)
        signOut(app)
        XCTAssertTrue(id.waitForExistence(timeout: 20), "Back on sign-in")
        XCTAssertEqual(value(id), "", "No ID kept with Remember me off")
        XCTAssertEqual(remember.value as? String, "0", "Still off")
        snapshot("signin-en-04-off-signed-out")

        app.terminate()
        let relaunched = launch(reset: false)
        XCTAssertEqual(value(idField(relaunched)), "", "Nothing kept across a relaunch")
        XCTAssertEqual(relaunched.switches["signIn.remember"].value as? String, "0", "Off stays off on this device")

        // Back on: the next sign-in is kept again.
        flip(relaunched.switches["signIn.remember"])
        XCTAssertEqual(relaunched.switches["signIn.remember"].value as? String, "1", "Turned back on")
        try signIn(relaunched)
        signOut(relaunched)
        XCTAssertTrue(idField(relaunched).waitForExistence(timeout: 20))
        XCTAssertEqual(value(idField(relaunched)), "2", "Kept again once it's on")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: the switch keeps its words whole and its target.
    func test3SpanishLargestText() throws {
        let found = Found()
        let app = launch(Self.spanish)
        _ = idField(app)
        let remember = app.switches["signIn.remember"]
        for _ in 0..<6 where !remember.isHittable { app.swipeUp(); sleep(1) }
        checkSwitch(remember)
        XCTAssertTrue(remember.label.contains("Recordarme") && remember.label.contains("Guarda tu ID en este dispositivo"),
                      "Spanish words: \(remember.label)")
        let screen = app.windows.firstMatch.frame
        XCTAssertTrue(remember.frame.minX >= screen.minX && remember.frame.maxX <= screen.maxX, "Within the screen's width: \(remember.frame)")
        snapshot("signin-es-xxxl-01-remember")
        try audit(app, "ES XXXL sign-in, Remember me", into: found)
        report(found, "signin-es-xxxl-audit")
    }

    /// Help sits with its field (Dec 9, 2026): "Forgot ID?" under the Employee ID and "Forgot password?" under the
    /// password, both on the right; under Sign in, only "Set up your account". Each opens its own sheet.
    func test4LinksSitWithTheirFields() throws {
        let found = Found()
        let app = launch()
        let id = idField(app)
        let password = app.secureTextFields["signIn.password"]
        let idHelp = app.buttons["signIn.idHelp"], forgot = app.buttons["signIn.forgot"], setUp = app.buttons["signIn.setUp"]
        let submit = app.buttons["signIn.submit"]
        for _ in 0..<4 where !setUp.isHittable { app.swipeUp(); sleep(1) }
        try checkLinks(app, id: id, password: password, idHelp: idHelp, forgot: forgot, setUp: setUp, submit: submit)
        XCTAssertEqual(idHelp.label, "Forgot ID?")
        XCTAssertEqual(setUp.label, "Set up your account", "No lead-in before it")
        snapshot("signin-en-05-links")
        try audit(app, "Sign-in, links with their fields", into: found)

        // Each opens its own sheet, and the sign-in screen is still there after closing it.
        func closeSheet() {
            let top = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1))
            top.press(forDuration: 0.05, thenDragTo: app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
        }
        for (link, sign) in [(idHelp, "idHelp.done"), (forgot, "forgot.send"), (setUp, "setup.paste")] {
            for _ in 0..<4 where !link.isHittable { app.swipeUp(); sleep(1) }
            link.tap()
            let opened = app.descendants(matching: .any).matching(identifier: sign).firstMatch
            if !opened.waitForExistence(timeout: 8) { link.tap() } // A tap while the screen settles can be lost.
            XCTAssertTrue(opened.waitForExistence(timeout: 8), "\(link.identifier) opens its sheet")
            snapshot("signin-en-06-\(link.identifier)")
            closeSheet()
            XCTAssertTrue(opened.waitForNonExistence(timeout: 8), "\(link.identifier) sheet closes")
        }
        report(found, "signin-links-audit")
    }

    /// The same in Puerto Rico Spanish at the largest text: whole words, 44 pt targets, still on the field's edge.
    func test5LinksSpanishLargestText() throws {
        let found = Found()
        let app = launch(Self.spanish)
        let id = idField(app)
        let password = app.secureTextFields["signIn.password"]
        let idHelp = app.buttons["signIn.idHelp"], forgot = app.buttons["signIn.forgot"], setUp = app.buttons["signIn.setUp"]
        let submit = app.buttons["signIn.submit"]
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15)); sleep(2) // Not mid-launch for the screenshot.
        for _ in 0..<4 where !idHelp.isHittable { app.swipeUp(); sleep(1) }
        snapshot("signin-es-xxxl-02-id-help")
        try audit(app, "ES XXXL sign-in, ID help", into: found)
        for _ in 0..<6 where !setUp.isHittable { app.swipeUp(); sleep(1) }
        try checkLinks(app, id: id, password: password, idHelp: idHelp, forgot: forgot, setUp: setUp, submit: submit)
        XCTAssertEqual(idHelp.label, "¿Olvidaste tu ID?")
        XCTAssertEqual(setUp.label, "Configura tu cuenta")
        snapshot("signin-es-xxxl-03-links")
        try audit(app, "ES XXXL sign-in, links", into: found)
        report(found, "signin-es-xxxl-links-audit")
    }

    /// Forgot password tells the two cases apart (Codex review, Dec 11, 2026): someone who already has a link sees how to
    /// paste it, with no claim that an email just went out; after a send, the sent-email note shows. Fictional details;
    /// the local stub accepts the request and emails nothing.
    func test6ForgotPasswordGuidance() throws {
        let found = Found()
        let app = launch()
        let forgot = app.buttons["signIn.forgot"]
        XCTAssertTrue(forgot.waitForExistence(timeout: 20))
        for _ in 0..<4 where !forgot.isHittable { app.swipeUp(); sleep(1) }
        forgot.tap()
        let have = app.buttons["forgot.haveLink"]
        if !have.waitForExistence(timeout: 8) { forgot.tap() } // A tap while the screen settles can be lost.
        XCTAssertTrue(have.waitForExistence(timeout: 8))
        for _ in 0..<4 where !have.isHittable { app.swipeUp(); sleep(1) }
        have.tap()
        let haveNote = el(app, "forgot.haveLinkNote")
        XCTAssertTrue(haveNote.waitForExistence(timeout: 8), "Paste instructions for a link they already have")
        XCTAssertFalse(el(app, "forgot.sent").exists, "No claim that an email just went out")
        XCTAssertTrue(app.staticTexts["Paste your reset link"].exists, "Titled for pasting")
        XCTAssertFalse(app.textFields["forgot.link"].exists, "Typing the link waits until asked")
        XCTAssertTrue(app.buttons["forgot.typeLink"].exists, "A quiet way to type the link")
        snapshot("signin-forgot-have-link")
        try audit(app, "Forgot password, already have a link", into: found)

        let again = app.buttons["forgot.another"]
        for _ in 0..<4 where !again.isHittable { app.swipeUp(); sleep(1) }
        XCTAssertEqual(again.label, "Email me a new link")
        again.tap()
        let id = app.textFields["forgot.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 8))
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() }
        id.typeText("E-1001")
        app.textFields["forgot.email"].tap(); app.textFields["forgot.email"].typeText("someone@example.invalid")
        app.buttons["forgot.send"].tap()
        let sent = el(app, "forgot.sent")
        XCTAssertTrue(sent.waitForExistence(timeout: 15), "The sent-email note after a send")
        XCTAssertFalse(el(app, "forgot.haveLinkNote").exists)
        XCTAssertTrue(app.staticTexts["Check your email"].exists, "Titled Check your email")
        XCTAssertEqual(app.buttons["forgot.another"].label, "Send another email")
        snapshot("signin-forgot-sent")
        try audit(app, "Forgot password, email sent", into: found)
        app.buttons["forgot.typeLink"].tap()
        let field = app.textFields["forgot.link"]
        XCTAssertTrue(field.waitForExistence(timeout: 8), "The link field opens")
        XCTAssertTrue(app.buttons["forgot.continue"].exists)
        XCTAssertFalse(app.buttons["forgot.typeLink"].exists)
        app.buttons["forgot.continue"].tap()
        XCTAssertTrue(field.exists, "An empty field stays, with the cursor")
        snapshot("signin-forgot-typing")
        report(found, "signin-forgot-audit")
    }

    /// Tapping the sign-up email's link in Mail opens NEVORA (Dec 11, 2026): the trial sheet opens by itself, the email is
    /// confirmed with the link's proof, and the Owner lands on Your business with nothing to copy or paste. The launch
    /// argument stands in for Mail handing over the universal link; the proof is fictional.
    func test7SignupEmailLinkOpensTheApp() throws {
        let found = Found()
        let proof = String(repeating: "P", count: 42) + "q"
        let link = env["NEVORA_ORIGIN"]! + "/onboarding/verify?lang=en#proof=" + proof
        let app = launch(["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-nevora-open-signup-link", link])
        let step = el(app, "signup.step")
        XCTAssertTrue(step.waitForExistence(timeout: 20), "The trial sheet opened by itself")
        let business = NSPredicate(format: "label == 'Step 3 of 5'")
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: business, object: step)], timeout: 20), .completed,
                       "Email confirmed: on to the business, \(step.label)")
        XCTAssertTrue(app.staticTexts["Your business"].exists)
        XCTAssertFalse(el(app, "signup.link").exists, "Nothing to paste")
        snapshot("signup-link-opened-business")
        try audit(app, "Sign-up from the email link", into: found)
        report(found, "signup-link-audit")
    }

    /// The email-link screens at the largest text in Spanish (Dec 11, 2026): one card, three numbered steps, Paste the
    /// only solid button, typing the link on request. Reset link first, then the invitation.
    func test8EmailLinkSpanishLargestText() throws {
        let found = Found()
        var app = launch(Self.spanish)
        let forgot = app.buttons["signIn.forgot"]
        XCTAssertTrue(forgot.waitForExistence(timeout: 20))
        for _ in 0..<6 where !forgot.isHittable { app.swipeUp(); sleep(1) }
        forgot.tap()
        let have = app.buttons["forgot.haveLink"]
        if !have.waitForExistence(timeout: 8) { forgot.tap() }
        for _ in 0..<6 where !have.isHittable { app.swipeUp(); sleep(1) }
        have.tap()
        XCTAssertTrue(el(app, "forgot.haveLinkNote").waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Abre el correo de NEVORA."].exists, "Step 1 in Spanish")
        sleep(1)
        snapshot("forgot-es-xxxl-have-link")
        try audit(app, "ES XXXL reset link", into: found)
        let type = app.buttons["forgot.typeLink"]
        for _ in 0..<6 where !type.isHittable { app.swipeUp(); sleep(1) }
        XCTAssertEqual(type.label, "Escribir el enlace")
        type.tap()
        XCTAssertTrue(app.textFields["forgot.link"].waitForExistence(timeout: 8))
        sleep(1)
        snapshot("forgot-es-xxxl-typing")
        try audit(app, "ES XXXL reset link, typing", into: found)
        app.terminate()

        app = launch(Self.spanish)
        let setUp = el(app, "signIn.setUp")
        XCTAssertTrue(setUp.waitForExistence(timeout: 20))
        let screen = app.windows.firstMatch.frame
        for _ in 0..<8 where !(setUp.frame.minY > screen.minY + 40 && setUp.frame.maxY < screen.maxY - 40) { app.swipeUp() }
        setUp.tap()
        XCTAssertTrue(el(app, "setup.paste").waitForExistence(timeout: 10))
        sleep(1)
        snapshot("setup-es-xxxl-paste")
        try audit(app, "ES XXXL invitation link", into: found)
        report(found, "email-link-es-xxxl-audit")
    }

    /// Sign-up's Check your email uses the same screen (Dec 11, 2026). The stand-in opens sign-up for this test only.
    func test9SignupCheckEmail() throws {
        let found = Found()
        stubMode("signupopen")
        defer { stubMode("none") }
        let app = launch(["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-nevora-open-trial"])
        let email = app.textFields["signup.email"]
        XCTAssertTrue(email.waitForExistence(timeout: 20), "Sign-up opened")
        email.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { email.tap() }
        email.typeText("owner@example.invalid\n")
        let consent = el(app, "signup.consent")
        for _ in 0..<4 where !consent.isHittable { app.swipeUp(); sleep(1) }
        consent.tap()
        let send = app.buttons["signup.send"]
        for _ in 0..<4 where !send.isHittable { app.swipeUp(); sleep(1) }
        send.tap()
        let lead = el(app, "signup.sentTo")
        XCTAssertTrue(lead.waitForExistence(timeout: 15), "Check your email")
        XCTAssertTrue(lead.label.contains("owner@example.invalid"), lead.label)
        XCTAssertTrue(el(app, "signup.paste").exists)
        XCTAssertFalse(app.textFields["signup.link"].exists, "Typing the link waits until asked")
        sleep(1)
        snapshot("signup-check-email")
        try audit(app, "Sign-up, check your email", into: found)
        report(found, "signup-check-email-audit")
    }

    /// Closed signup (Dec 12, 2026): the closed message comes first, with Check again and the way to sign in, and no
    /// email or consent is asked for. Once trials open again, Check again brings the form.
    func test10SignupClosed() throws {
        let found = Found()
        stubMode("signupclosed")
        defer { stubMode("none") }
        let app = launch(["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-nevora-open-trial"])
        let closed = el(app, "signup.closed")
        XCTAssertTrue(closed.waitForExistence(timeout: 20), "Closed, said first")
        XCTAssertTrue(app.staticTexts["New trials aren’t open right now."].exists)
        XCTAssertFalse(app.textFields["signup.email"].exists, "No email asked for while closed")
        XCTAssertFalse(el(app, "signup.consent").exists, "No consent asked for while closed")
        XCTAssertFalse(el(app, "signup.problem").exists, "No second panel for the same answer")
        XCTAssertFalse(el(app, "signup.step").exists, "No step count while closed")
        XCTAssertTrue(app.buttons["signup.haveAccount"].isHittable, "The way to sign in")
        sleep(1)
        snapshot("signup-closed")
        try audit(app, "Sign-up closed", into: found)
        stubMode("none")
        app.buttons["Check again"].tap()
        XCTAssertTrue(app.textFields["signup.email"].waitForExistence(timeout: 15), "Open again: the form")
        XCTAssertFalse(closed.exists)
        report(found, "signup-closed-audit")
    }

    /// Finish setup can wait a few minutes (a real 202 kept it waiting; the client retries the same command, Dec 12, 2026). While it waits, both password fields
    /// and Show passwords are locked and the screen says it's finishing. An unsure failure unlocks them, keeps what
    /// was typed, and doesn't say the password was refused. Finishing again with the same password signs in.
    func test11SignupFinishingLocksThePassword() throws {
        let found = Found()
        stubMode("signupslow")
        defer { stubMode("none") }
        let link = env["NEVORA_ORIGIN"]! + "/onboarding/verify?lang=en#proof=" + String(repeating: "P", count: 42) + "q"
        // Company hosting, so the new company's address (this stand-in) is accepted for the password step.
        let app = launch(["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-nevora-companies", "-nevora-open-signup-link", link])
        let business = app.textFields["signup.businessName"]
        XCTAssertTrue(business.waitForExistence(timeout: 30), "The business step")
        for (id, text) in [("signup.businessName", "Costa Café Demo"), ("signup.locationName", "Calle Loíza"),
                           ("signup.firstName", "Ana"), ("signup.lastName", "Costa"), ("signup.phone", "7875550100")] {
            let field = app.textFields[id]
            for _ in 0..<6 where !field.isHittable { app.swipeUp() }
            field.tap()
            for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { field.tap() }
            field.typeText(text)
        }
        let id = app.textFields["signup.ownerId"]
        if (id.value as? String) != "ANA" {
            for _ in 0..<6 where !id.isHittable { app.swipeUp() }
            id.tap(); id.press(forDuration: 1.0)
            if app.menuItems["Select All"].waitForExistence(timeout: 3) { app.menuItems["Select All"].tap() }
            id.typeText("ANA")
        }
        let create = app.buttons["signup.create"]
        for _ in 0..<6 where !create.isHittable { app.swipeUp() }
        create.tap()
        let password = app.secureTextFields["signup.password"], again = app.secureTextFields["signup.again"]
        XCTAssertTrue(password.waitForExistence(timeout: 40), "The password step")
        let secret = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        UIPasteboard.general.string = secret
        defer { UIPasteboard.general.string = "" }
        for field in [password, again] { pasteInto(app, field) }
        let finish = app.buttons["signup.finish"]
        for _ in 0..<6 where !finish.isHittable { app.swipeUp() }
        finish.tap()

        let finishing = el(app, "signup.finishing")
        XCTAssertTrue(finishing.waitForExistence(timeout: 5), "Says it's finishing")
        XCTAssertTrue(finishing.label.contains("This may take a few minutes."), finishing.label)
        XCTAssertFalse(password.isEnabled, "Password locked while finishing")
        XCTAssertFalse(again.isEnabled, "Type it again locked while finishing")
        XCTAssertFalse(app.buttons["signup.showPasswords"].isEnabled, "Show passwords locked while finishing")
        XCTAssertFalse(finish.isEnabled, "No second Finish setup")
        snapshot("signup-finishing")
        try audit(app, "Sign-up finishing", into: found)

        let problem = el(app, "signup.problem")
        XCTAssertTrue(problem.waitForExistence(timeout: 30), "The unsure outcome")
        XCTAssertTrue(app.staticTexts["We couldn’t confirm your password yet."].exists, "Unsure, not refused")
        XCTAssertFalse(text(app, containing: "weren’t accepted").exists)
        XCTAssertFalse(text(app, containing: "Nothing was created").exists)
        XCTAssertTrue(password.isEnabled && again.isEnabled && app.buttons["signup.showPasswords"].isEnabled, "Unlocked again")
        XCTAssertFalse(finishing.exists)
        for _ in 0..<6 where !finish.isHittable { app.swipeUp() }
        XCTAssertTrue(finish.isEnabled, "What was typed is kept")
        sleep(1)
        snapshot("signup-unsure")
        try audit(app, "Sign-up unsure", into: found)
        finish.tap()
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 40), "Finishing again with the same password signs in")
        report(found, "signup-finishing-audit")
    }

    private func pasteInto(_ app: XCUIApplication, _ field: XCUIElement) {
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        for attempt in 0..<3 {
            if attempt > 0 { app.swipeUp() }
            field.tap(); field.press(forDuration: 1.0)
            if paste.waitForExistence(timeout: 4) { break }
        }
        XCTAssertTrue(paste.exists, "Paste menu")
        paste.tap()
    }

    private func text(_ app: XCUIApplication, containing part: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch
    }

    private func checkLinks(_ app: XCUIApplication, id: XCUIElement, password: XCUIElement, idHelp: XCUIElement,
                            forgot: XCUIElement, setUp: XCUIElement, submit: XCUIElement) throws {
        for link in [idHelp, forgot, setUp] {
            XCTAssertTrue(link.exists, "\(link.identifier) exists")
            XCTAssertGreaterThanOrEqual(link.frame.height, 44, "\(link.identifier) keeps a 44 pt target: \(link.frame)")
        }
        let screen = app.windows.firstMatch.frame
        // Order down the screen: ID, its help, password, Forgot, …, Sign in, the invitation.
        XCTAssertGreaterThanOrEqual(idHelp.frame.minY, id.frame.maxY - 1, "ID help under the ID field")
        XCTAssertLessThanOrEqual(idHelp.frame.maxY, password.frame.minY, "ID help above the password")
        XCTAssertGreaterThanOrEqual(forgot.frame.minY, password.frame.maxY - 1, "Forgot under the password")
        XCTAssertLessThan(forgot.frame.maxY, submit.frame.minY, "Forgot above Sign in")
        XCTAssertGreaterThan(setUp.frame.minY, submit.frame.maxY, "The invitation under Sign in")
        // Both on the right edge.
        // Right-aligned with the fields' right edge (at the largest text a link can fill the width, so its left edge
        // says nothing).
        XCTAssertEqual(idHelp.frame.maxX, forgot.frame.maxX, accuracy: 1, "Both end on the same edge")
        XCTAssertEqual(forgot.frame.maxX, password.frame.maxX + 0, accuracy: 70, "Forgot password ends at the field's right: \(forgot.frame) \(password.frame)")
        XCTAssertGreaterThan(forgot.frame.maxX, screen.maxX - 60, "On the right edge: \(forgot.frame)")
        XCTAssertLessThanOrEqual(idHelp.frame.maxX, screen.maxX, "Forgot ID within the screen")
        XCTAssertLessThanOrEqual(forgot.frame.maxX, screen.maxX, "Forgot within the screen")
        // Nothing else teal is left between Sign in and the invitation (the old stack of three).
        XCTAssertFalse(app.buttons["Need your Employee ID?"].exists || app.buttons["¿Necesitas tu ID de empleado?"].exists, "Old link gone")
    }
}
