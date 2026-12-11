import XCTest

/// Debug supplies the same URL handler as UIKit without needing a signed Simulator association.
final class AccountLinkUITests: XCTestCase {
    private let proof = String(repeating: "A", count: 43)

    private func launch(_ path: String, origin: String? = nil) throws -> XCUIApplication {
        let localOrigin = ProcessInfo.processInfo.environment["NEVORA_ACCOUNT_LINK_TEST_ORIGIN"]
        try XCTSkipIf(localOrigin == nil, "Set NEVORA_ACCOUNT_LINK_TEST_ORIGIN for the local fictional signup fixture")
        let configured = try XCTUnwrap(localOrigin)
        let app = XCUIApplication()
        app.launchArguments = [
            "-nevora-debug-origin", configured, "-nevora-reset-session",
            "-nevora-open-account-link", (origin ?? configured) + path + "#proof=" + proof,
            "-AppleLanguages", "(en)", "-AppleLocale", "en_US",
        ]
        app.launch()
        return app
    }

    func testInvitationStartsAtPassword() throws {
        let app = try launch("/activate")
        XCTAssertTrue(app.secureTextFields["setup.password"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.descendants(matching: .any)["setup.fromEmail"].exists)
    }

    func testRecoveryStartsAtNewPassword() throws {
        let app = try launch("/reset-access")
        XCTAssertTrue(app.secureTextFields["forgot.password"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.secureTextFields["forgot.again"].exists)
        XCTAssertTrue(app.buttons["forgot.reset"].exists)
    }

    func testSignupRequiresConfirmationBeforeOpeningBusinessDetails() throws {
        let app = try launch("/onboarding/verify?lang=en")
        let confirm = app.buttons["signup.verify"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 15))
        XCTAssertFalse(app.descendants(matching: .any)["signup.businessPrivacy"].exists)
        confirm.tap()
        XCTAssertTrue(app.descendants(matching: .any)["signup.businessPrivacy"].waitForExistence(timeout: 15))
    }

    func testLinkFromUnconfiguredHostLeavesSignInVisible() throws {
        let app = try launch("/reset-access", origin: "https://foreign.example.invalid")
        XCTAssertTrue(app.textFields["signIn.employeeId"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.secureTextFields["forgot.password"].exists)
    }
}
