import XCTest

/// First native flow on an isolated QA backend with fictional data. The runner passes the backend and the fixture
/// account through TEST_RUNNER_ environment variables, so no credential is stored in the project.
final class FirstFlowUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil, "Set TEST_RUNNER_NEVORA_ORIGIN, _EMPLOYEE_ID and _PASSWORD to run against a QA backend.")
    }

    private func launch(reset: Bool) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!] + (reset ? ["-nevora-reset-session"] : [])
        if let language = env["NEVORA_LANGUAGE"] { app.launchArguments += ["-AppleLanguages", "(\(language))"] }
        app.launch()
        return app
    }

    private func snapshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func signIn(_ app: XCUIApplication) {
        let id = app.textFields["signIn.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 20))
        snapshot("01-sign-in")
        id.tap(); id.typeText(env["NEVORA_EMPLOYEE_ID"]!)
        let password = app.secureTextFields["signIn.password"]
        password.tap(); password.typeText(env["NEVORA_PASSWORD"]!)
        app.buttons["signIn.submit"].tap()
    }

    /// Sign in, load Home and the published Schedule, turn a page, then background and reopen.
    func test1SignInHomeScheduleResume() {
        let app = launch(reset: true)
        signIn(app)
        XCTAssertTrue(app.buttons["home.shift"].waitForExistence(timeout: 30), "Home shows the next shift")
        snapshot("02-home")

        app.tabBars.buttons["Schedule"].tap()
        XCTAssertTrue(app.buttons["schedule.next"].waitForExistence(timeout: 20))
        XCTAssertTrue(app.staticTexts["This week"].waitForExistence(timeout: 20))
        snapshot("03-schedule-this-week")
        app.buttons["schedule.next"].tap()
        XCTAssertTrue(app.buttons["schedule.thisWeek"].waitForExistence(timeout: 10), "Next week turned")
        snapshot("04-schedule-next-week")
        app.buttons["schedule.thisWeek"].tap()
        XCTAssertTrue(app.staticTexts["This week"].waitForExistence(timeout: 10))

        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 10))
        sleep(6) // Past the 5 s resume debounce, so reopening re-confirms the session with the server.
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        XCTAssertTrue(app.buttons["schedule.next"].waitForExistence(timeout: 20), "Still signed in after reopening")
        snapshot("05-reopened")
    }

    /// Review on Home opens the changed week; Confirm sends the revision on screen and the row turns to Confirmed only
    /// after the server says done.
    func test2ReviewConfirmsWeek() {
        let app = launch(reset: true)
        signIn(app)
        let review = app.buttons.matching(identifier: "home.reviewWeek").firstMatch
        XCTAssertTrue(review.waitForExistence(timeout: 30), "Home lists a changed week to review")
        review.tap()
        let confirm = app.buttons["schedule.confirm"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 20), "Schedule opens on the week with Confirm")
        snapshot("06a-confirm-this-week")
        confirm.tap()
        XCTAssertTrue(app.descendants(matching: .any)["schedule.confirmed"].waitForExistence(timeout: 20), "Server confirmed the week")
        snapshot("06b-confirmed")
        XCTAssertFalse(app.buttons["schedule.confirm"].exists)
    }

    /// Requests: Waiting and Decided switch from one read; request a day off, open it, withdraw it, and find it decided.
    func test4TimeOffRequestAndWithdraw() {
        let app = launch(reset: true)
        signIn(app)
        XCTAssertTrue(app.buttons["home.shift"].waitForExistence(timeout: 30))
        app.tabBars.buttons["Requests"].tap()
        XCTAssertTrue(app.buttons["requests.newTimeOff"].waitForExistence(timeout: 20), "Requests loaded")
        snapshot("09a-requests-waiting")
        let switchStarted = Date()
        app.buttons["requests.decided"].tap()
        XCTAssertTrue(app.staticTexts["Decided"].waitForExistence(timeout: 2))
        let switchSeconds = Date().timeIntervalSince(switchStarted)
        XCTContext.runActivity(named: "Decided switch took \(String(format: "%.2f", switchSeconds)) s") { _ in }
        XCTAssertLessThan(switchSeconds, 1.5, "Switching to Decided needs no network round trip")
        app.buttons["requests.waiting"].tap()

        app.buttons["requests.newTimeOff"].tap()
        XCTAssertTrue(app.buttons["timeOff.send"].waitForExistence(timeout: 10))
        let note = app.textFields["timeOff.note"]
        note.tap(); note.typeText("UI test day")
        snapshot("09b-request-form")
        app.buttons["timeOff.send"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["requests.sent"].waitForExistence(timeout: 20), "Server accepted the request")
        snapshot("09c-request-sent")

        app.buttons["requests.row.0"].tap()
        let withdraw = app.buttons["timeOff.withdraw"]
        XCTAssertTrue(withdraw.waitForExistence(timeout: 10))
        snapshot("09d-request-detail")
        withdraw.tap()
        let confirm = app.buttons.matching(identifier: "Withdraw request").allElementsBoundByIndex.last!
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        XCTAssertTrue(app.buttons["requests.newTimeOff"].waitForExistence(timeout: 20), "Detail closed after the server withdrew it")
        app.buttons["requests.decided"].tap()
        XCTAssertTrue(app.staticTexts["Withdrawn"].waitForExistence(timeout: 10), "Withdrawn request is decided")
        snapshot("09e-decided-withdrawn")
    }

    /// Sign-out ends the server session and clears the Keychain: a relaunch opens sign-in.
    func test3SignOut() {
        let app = launch(reset: true)
        signIn(app)
        XCTAssertTrue(app.buttons["home.shift"].waitForExistence(timeout: 30))
        app.tabBars.buttons["More"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["more.profile"].waitForExistence(timeout: 10))
        snapshot("07-more")
        app.buttons["more.signOut"].tap()
        let confirm = app.sheets.buttons["Sign out"].exists ? app.sheets.buttons["Sign out"] : app.buttons.matching(identifier: "Sign out").element(boundBy: 1)
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        XCTAssertTrue(app.textFields["signIn.employeeId"].waitForExistence(timeout: 20))
        snapshot("08-signed-out")
        app.terminate()
        let relaunched = launch(reset: false)
        XCTAssertTrue(relaunched.textFields["signIn.employeeId"].waitForExistence(timeout: 20), "No session survives sign-out")
    }
}
