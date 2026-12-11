import UIKit
import XCTest

/// Team and account-setup screens against a local fictional stand-in: Apple's accessibility audit on each screen, and
/// screenshots at the largest accessibility text size. The runner passes the backend and the Owner's password file
/// through TEST_RUNNER_ environment variables, so no credential is stored in the project or printed.
///
/// Expected fixture: person 3 active with an email, person 4 deactivated with follow-up work, person 5 a deactivated
/// Manager.
final class TeamAccessibilityUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against a fictional backend.")
    }

    private func launch(_ extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!] + extra
        app.launch()
        return app
    }

    /// Any element with this identifier: SwiftUI rows and links aren't always reported as buttons.
    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func signInAsOwner(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"], team = el(app, "owner.today.strip")
        let appeared = NSPredicate { _, _ in id.exists || team.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        id.typeText("ANA")
        // Pasted, not typed: XCTest writes typed text into the log, and some keyboards change punctuation.
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
        defer { UIPasteboard.general.string = "" }
        let field = app.secureTextFields["signIn.password"]
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        // The menu can miss a press while the keyboard settles: press again, as the Employee suites do.
        for attempt in 0..<3 {
            if attempt > 0 { app.swipeUp() }
            field.tap(); field.press(forDuration: 1.0)
            if paste.waitForExistence(timeout: 4) { break }
        }
        XCTAssertTrue(paste.exists, "Paste menu")
        paste.tap()
        el(app, "signIn.submit").tap()
        XCTAssertTrue(team.waitForExistence(timeout: 30), "Owner Home")
    }

    /// Team is the Owner's fourth tab (Home · Schedule · Requests · Team · More).
    private func openTeam(_ app: XCUIApplication) {
        let team = app.tabBars.firstMatch.buttons.element(boundBy: 3)
        XCTAssertTrue(team.waitForExistence(timeout: 20))
        team.tap()
        XCTAssertTrue(el(app, "team.add").waitForExistence(timeout: 20))
    }

    private func openPerson(_ app: XCUIApplication, _ id: String) {
        let row = el(app, "team.person.\(id)")
        XCTAssertTrue(row.waitForExistence(timeout: 20))
        row.tap()
        XCTAssertTrue(el(app, "person.details").waitForExistence(timeout: 20))
        sleep(1)
    }

    private func back(_ app: XCUIApplication) { app.navigationBars.buttons.element(boundBy: 0).tap(); sleep(1) }

    typealias Found = AuditTally

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        try triagedAudit(app, name, into: found)
    }

    private func report(_ found: Found, _ name: String) { assertAudited(found, name) }

    /// Set up your account (the full-size Paste control), then Team, a person, Edit details, and the deactivated states.
    func test1Audit() throws {
        let found = Found()
        var app = launch(["-nevora-reset-session", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"])
        let setUp = el(app, "signIn.setUp")
        XCTAssertTrue(setUp.waitForExistence(timeout: 30))
        setUp.tap()
        // A tap while the screen arrives can be lost; tap again if the sheet hasn't opened.
        for _ in 0..<2 where !el(app, "setup.paste").waitForExistence(timeout: 5) { setUp.tap() }
        XCTAssertTrue(el(app, "setup.paste").waitForExistence(timeout: 10))
        snapshot("a11y-setup-paste")
        try audit(app, "Set up your account", into: found)
        app.terminate()

        app = launch(["-AppleLanguages", "(en)", "-AppleLocale", "en_US"])
        try signInAsOwner(app)
        openTeam(app)
        try audit(app, "Team", into: found)

        openPerson(app, "3")
        try audit(app, "Person (active)", into: found)
        app.swipeUp(); try audit(app, "Person (active), scrolled", into: found)
        el(app, "person.edit").tap()
        XCTAssertTrue(el(app, "editPerson.submit").waitForExistence(timeout: 10))
        try audit(app, "Edit details", into: found)
        app.closeSheet(); sleep(1)
        back(app)

        openPerson(app, "4")
        app.swipeUp(); try audit(app, "Person (deactivated, follow-up)", into: found)
        back(app)
        openPerson(app, "5")
        app.swipeUp(); try audit(app, "Person (deactivated Manager)", into: found)
        report(found, "team-accessibility-audit")
    }

    /// The same screens at the largest accessibility text size, in Puerto Rico Spanish (the longer copy). Screenshots
    /// are the evidence; the test fails only if a screen doesn't load.
    func test2LargestTextSpanish() throws {
        // Set up your account, by eye: the audit's text-size pass can time out on this screen (see test1), so these
        // screenshots are the manual check, not the audit.
        var app = launch(["-nevora-reset-session", "-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                          "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        let setUp = el(app, "signIn.setUp")
        // isHittable says yes for a button below the fold of a scroll view, so scroll until it's on screen.
        let screen = app.windows.firstMatch.frame
        for _ in 0..<8 where !(setUp.exists && setUp.frame.minY > screen.minY + 40 && setUp.frame.maxY < screen.maxY - 40) { app.swipeUp() }
        setUp.tap()
        XCTAssertTrue(el(app, "setup.paste").waitForExistence(timeout: 10), "Set up your account opens")
        sleep(1)
        snapshot("xxxl-es-00-setup")
        elementShot(el(app, "setup.paste"), "xxxl-es-00-setup-paste")
        for step in 1...4 { app.swipeUp(); sleep(1); snapshot("xxxl-es-00-setup-scrolled-\(step)") }
        app.terminate()

        app = launch(["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                      "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signInAsOwner(app)
        openTeam(app)
        snapshot("xxxl-es-01-team")
        openPerson(app, "3")
        snapshot("xxxl-es-02-person")
        for step in 1...4 { app.swipeUp(); snapshot("xxxl-es-02-person-scrolled-\(step)") }
        el(app, "person.edit").tap()
        XCTAssertTrue(el(app, "editPerson.submit").waitForExistence(timeout: 10))
        snapshot("xxxl-es-03-edit")
        for step in 1...3 { app.swipeUp(); snapshot("xxxl-es-03-edit-scrolled-\(step)") }
        app.closeSheet(); sleep(1)
        back(app)
        openPerson(app, "4")
        for step in 1...4 { app.swipeUp(); snapshot("xxxl-es-04-deactivated-scrolled-\(step)") }
    }

    /// Usability P1 (Dec 8, 2026): tapping the setup email's link opens setup at the password step, with no copy and
    /// paste. A Debug launch argument stands in for the tap. The proof is fictional and never on screen.
    func test3InvitationLinkOpensSetup() throws {
        let found = Found()
        let link = env["NEVORA_ORIGIN"]! + "/activate#proof=" + String(repeating: "A", count: 43)
        for (language, locale, size) in [("en", "en_US", "UICTContentSizeCategoryL"), ("es", "es_PR", "UICTContentSizeCategoryAccessibilityXXXL")] {
            let app = launch(["-nevora-reset-session", "-AppleLanguages", "(\(language))", "-AppleLocale", locale,
                              "-UIPreferredContentSizeCategoryName", size, "-nevora-open-invitation", link])
            XCTAssertTrue(el(app, "setup.fromEmail").waitForExistence(timeout: 30), "Setup opens at the password step (\(language))")
            XCTAssertTrue(el(app, "setup.password").exists, "The password field is there")
            XCTAssertFalse(el(app, "setup.paste").exists, "No paste step")
            snapshot("p1-invitation-\(language)")
            try audit(app, "Setup from the email's link (\(language))", into: found)
            app.terminate()
        }
        report(found, "invitation-link-audit")
    }
}
