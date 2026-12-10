import XCTest

/// First native flow on an isolated QA backend with fictional data. The runner passes the backend and the fixture
/// account through TEST_RUNNER_ environment variables, so no credential is stored in the project.
final class FirstFlowUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil, "Set TEST_RUNNER_NEVORA_ORIGIN, _EMPLOYEE_ID and _PASSWORD to run against a QA backend.")
    }

    private func launch(reset: Bool, extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!] + (reset ? ["-nevora-reset-session"] : []) + extra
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

    /// Reuses the saved session when the app opens signed in, so the suite stays under the server's sign-in limit
    /// (10 attempts per ID); only the tests about signing in start from a fresh sign-in.
    private func ensureSignedIn(_ app: XCUIApplication) {
        let id = app.textFields["signIn.employeeId"], home = app.tabBars.buttons.element(boundBy: 0) // Any language.
        let appeared = NSPredicate { _, _ in id.exists || home.exists }
        wait(for: [expectation(for: appeared, evaluatedWith: nil)], timeout: 30)
        if id.exists {
            signIn(app)
            XCTAssertTrue(home.waitForExistence(timeout: 30), "Signed in")
            return
        }
        home.tap()
        // A saved Owner session (three tabs) from an earlier test: these tests need the Employee.
        if app.tabBars.buttons.count < 5 { signOut(app); signIn(app) }
    }

    /// The "Delete your NEVORA account?" dialog: waits until its button can take the tap, and taps again only if the
    /// dialog is still up (the first tap landed while it was still appearing).
    private func confirmDeletion(_ app: XCUIApplication) {
        let confirm = app.alerts["Delete your NEVORA account?"].buttons["Delete my account"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 10), "Deletion is confirmed in a dialog")
        let hittable = NSPredicate(format: "isHittable == true")
        wait(for: [expectation(for: hittable, evaluatedWith: confirm)], timeout: 5)
        confirm.tap()
        if confirm.waitForExistence(timeout: 2), confirm.isHittable { confirm.tap() }
    }

    private func signIn(_ app: XCUIApplication, as employee: String? = nil) {
        let id = app.textFields["signIn.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 20))
        snapshot("01-sign-in")
        replaceText(id, with: employee ?? env["NEVORA_EMPLOYEE_ID"]!)
        let password = app.secureTextFields["signIn.password"]
        password.tap(); password.typeText(env["NEVORA_PASSWORD"]!)
        app.buttons["signIn.submit"].tap()
    }

    /// Remember me fills the ID after a sign-out, so a sign-in as someone else clears the field first.
    private func replaceText(_ field: XCUIElement, with text: String) {
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        let current = (field.value as? String) ?? ""
        if !current.isEmpty { field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: current.count + 2)) }
        field.typeText(text)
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
        let app = launch(reset: false)
        ensureSignedIn(app)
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
        let app = launch(reset: false)
        ensureSignedIn(app)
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
        waitForSheetToClose(app, "Detail closed after the server withdrew it")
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

        // Help, the support address, Privacy Policy and Terms of Use are on More, and each page opens inside NEVORA
        // from the same documents the web serves.
        let terms = app.buttons["more.terms"]
        for _ in 0..<4 where !terms.isHittable { app.swipeUp() }
        XCTAssertTrue(terms.isHittable, "Terms of Use is visible at the foot of More")
        XCTAssertTrue(app.buttons["more.privacy"].isHittable, "Privacy Policy is visible at the foot of More")
        XCTAssertTrue(app.buttons["more.emailSupport"].label.contains("support@thevelani.com"), "The support address is printed on More")
        snapshot("07b-more-support-legal")
        // Help opens the person's how-to (Phase 2); the Support page is its last row.
        app.buttons["more.help"].tap()
        XCTAssertTrue(app.buttons["help.support"].waitForExistence(timeout: 10), "Help opens the how-to")
        app.buttons["help.support"].tap()
        let supportHeading = app.staticTexts.matching(NSPredicate(format: "label == %@", "Contact support")).firstMatch
        XCTAssertTrue(supportHeading.waitForExistence(timeout: 20), "Help's support row shows Contact support inside the app")
        XCTAssertFalse(app.staticTexts["This page didn’t load."].exists, "The Support page loaded its document")
        snapshot("07c-legal-support")
        for _ in 0..<2 {
            let closes = app.buttons.matching(identifier: "sheet.close")
            (0..<closes.count).map { closes.element(boundBy: $0) }.last(where: { $0.isHittable })?.tap()
            sleep(1)
        }
        XCTAssertTrue(app.buttons["more.terms"].waitForExistence(timeout: 10))
        for (button, heading, shot) in [("more.privacy", "Who we are", "07d-legal-privacy"),
                                        ("more.terms", "Using NEVORA", "07e-legal-terms")] {
            app.buttons[button].tap()
            let section = app.staticTexts.matching(NSPredicate(format: "label == %@", heading)).firstMatch
            XCTAssertTrue(section.waitForExistence(timeout: 20), "\(button) shows \(heading) inside the app")
            XCTAssertFalse(app.staticTexts["This page didn’t load."].exists, "\(button) loaded its document")
            snapshot(shot)
            app.buttons["sheet.close"].tap()
            XCTAssertTrue(app.buttons["more.terms"].waitForExistence(timeout: 10))
        }

        // Sign out is on Profile, which the name at the top of More opens (Dec 9, 2026).
        app.openProfileFromMore()
        snapshot("07f-profile")
        let signOutButton = app.buttons["more.signOut"]
        for _ in 0..<4 where !signOutButton.isHittable { app.swipeDown() }
        signOutButton.tap()
        let confirm = app.sheets.buttons["Sign out"].exists ? app.sheets.buttons["Sign out"] : app.buttons.matching(identifier: "Sign out").element(boundBy: 1)
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        XCTAssertTrue(app.textFields["signIn.employeeId"].waitForExistence(timeout: 20))
        snapshot("08-signed-out")
        app.terminate()
        let relaunched = launch(reset: false)
        XCTAssertTrue(relaunched.textFields["signIn.employeeId"].waitForExistence(timeout: 20), "No session survives sign-out")
    }

    /// Sheets now hold a moment on their success check before closing, so wait for the sheet itself to go.
    private func waitForSheetToClose(_ app: XCUIApplication, _ message: String) {
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: app.buttons["sheet.close"])
        wait(for: [gone], timeout: 20)
        XCTAssertFalse(app.buttons["sheet.close"].exists, message)
    }

    private func signOut(_ app: XCUIApplication) {
        app.tabBars.buttons["More"].tap()
        app.openProfileFromMore()
        XCTAssertTrue(app.buttons["more.signOut"].waitForExistence(timeout: 10))
        app.buttons["more.signOut"].tap()
        let confirm = app.sheets.buttons["Sign out"].exists ? app.sheets.buttons["Sign out"] : app.buttons.matching(identifier: "Sign out").element(boundBy: 1)
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        XCTAssertTrue(app.textFields["signIn.employeeId"].waitForExistence(timeout: 20))
    }

    /// Swap across two people in the app: AUDIT-E offers a next-week shift from Schedule, the partner accepts it from
    /// Requests, and AUDIT-E finds it decided. Needs TEST_RUNNER_NEVORA_PARTNER_ID and the fixture's swap partner.
    func test5SwapAcrossTwoPeople() throws {
        let partner = try XCTUnwrap(env["NEVORA_PARTNER_ID"], "Set TEST_RUNNER_NEVORA_PARTNER_ID")
        let shiftId = env["NEVORA_SWAP_SHIFT"] ?? "audit-next-1-1"
        let app = launch(reset: true)
        signIn(app)
        XCTAssertTrue(app.buttons["home.shift"].waitForExistence(timeout: 30))
        app.tabBars.buttons["Schedule"].tap()
        XCTAssertTrue(app.buttons["schedule.next"].waitForExistence(timeout: 20))
        app.buttons["schedule.next"].tap()
        let shift = app.buttons["schedule.shift.\(shiftId)"]
        XCTAssertTrue(shift.waitForExistence(timeout: 20), "Next week's shift is tappable")
        shift.tap()
        XCTAssertTrue(app.buttons["shift.swap"].waitForExistence(timeout: 10))
        snapshot("10a-shift-menu")
        app.buttons["shift.swap"].tap()
        let target = app.buttons["swap.target.0"]
        XCTAssertTrue(target.waitForExistence(timeout: 15), "Server offered a swap partner")
        target.tap()
        snapshot("10b-swap-form")
        app.buttons["swap.send"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["shiftChange.sent"].waitForExistence(timeout: 20), "Server took the swap")
        snapshot("10c-swap-sent")
        app.buttons["sent.done"].tap()
        app.tabBars.buttons["Requests"].tap()
        XCTAssertTrue(app.staticTexts["With teammate"].waitForExistence(timeout: 20), "The swap waits on the teammate")
        snapshot("10d-requests-with-teammate")
        signOut(app)

        signIn(app, as: partner)
        XCTAssertTrue(app.tabBars.buttons["Requests"].waitForExistence(timeout: 30))
        app.tabBars.buttons["Requests"].tap()
        let incoming = app.buttons["requests.incoming.0"]
        XCTAssertTrue(incoming.waitForExistence(timeout: 20), "Partner sees the swap under Needs your answer")
        snapshot("10e-partner-needs-answer")
        incoming.tap()
        let accept = app.buttons["shiftChange.ACCEPT"]
        XCTAssertTrue(accept.waitForExistence(timeout: 15))
        snapshot("10f-partner-detail")
        accept.tap()
        let confirm = app.buttons.matching(identifier: "Accept").allElementsBoundByIndex.last!
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        waitForSheetToClose(app, "Detail closed after the server accepted")
        XCTAssertFalse(app.buttons["requests.incoming.0"].exists, "Nothing left to answer")
        signOut(app)

        signIn(app)
        XCTAssertTrue(app.tabBars.buttons["Requests"].waitForExistence(timeout: 30))
        app.tabBars.buttons["Requests"].tap()
        XCTAssertTrue(app.buttons["requests.decided"].waitForExistence(timeout: 20))
        app.buttons["requests.decided"].tap()
        XCTAssertTrue(app.staticTexts["Swap with Riley R."].waitForExistence(timeout: 10), "The swap is decided")
        snapshot("10g-decided-swap")
    }

    /// Can't work from the Home quick action: choose a shift, give a reason, send, then cancel it from Requests.
    func test6CantWorkFromHome() {
        let app = launch(reset: false)
        ensureSignedIn(app)
        XCTAssertTrue(app.buttons["home.shift"].waitForExistence(timeout: 30))
        app.buttons["home.quick.1"].tap()
        let rows = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'picker.shift.'"))
        XCTAssertTrue(rows.firstMatch.waitForExistence(timeout: 20), "Picker lists upcoming shifts")
        sleep(1) // Let the waiting requests mark their days.
        snapshot("11a-picker")
        let open = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'picker.shift.' AND isEnabled == true"))
        let chosen = open.element(boundBy: open.count - 1)
        // "8:00 AM – 4:00 PM, Saturday, Dec 12 · …" → "Dec 12", to find the same request in Requests later.
        let day = chosen.label.components(separatedBy: ", ").dropFirst(2).first?.components(separatedBy: " ·").first ?? ""
        XCTAssertFalse(day.isEmpty)
        chosen.tap()
        XCTAssertTrue(app.buttons["callout.reason.ILLNESS"].waitForExistence(timeout: 15))
        app.buttons["callout.reason.ILLNESS"].tap()
        snapshot("11b-callout-form")
        app.buttons["callout.send"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["shiftChange.sent"].waitForExistence(timeout: 20), "Server took the request")
        snapshot("11c-callout-sent")
        app.buttons["sent.done"].tap()
        app.tabBars.buttons["Requests"].tap()
        let row = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'requests.row.' AND label CONTAINS 'Can’t work' AND label CONTAINS %@", day)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20), "Can't work waits in Requests")
        snapshot("11d-requests-cant-work")
        row.tap()
        let cancel = app.buttons["shiftChange.CANCEL_CALLOUT"]
        XCTAssertTrue(cancel.waitForExistence(timeout: 15))
        cancel.tap()
        let confirm = app.buttons.matching(identifier: "Withdraw request").allElementsBoundByIndex.last!
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        waitForSheetToClose(app, "Detail closed after the server cancelled it")
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'requests.row.' AND label CONTAINS %@", day)).firstMatch.exists, "The cancelled request left Waiting")
        snapshot("11e-cancelled")
    }

    /// Forgot password with the real recovery email (captured locally by the QA backend), sign in with the new
    /// password, then Delete my account: a wrong password first, then the real request, then sign-in is refused.
    /// Needs TEST_RUNNER_NEVORA_MAIL_DIR and a fictional person who may be deleted (default AUDIT-LONG).
    func test7ForgotPasswordThenDeleteAccount() throws {
        let mailDir = try XCTUnwrap(env["NEVORA_MAIL_DIR"], "Set TEST_RUNNER_NEVORA_MAIL_DIR")
        let person = env["NEVORA_DELETE_ID"] ?? "AUDIT-LONG", email = env["NEVORA_DELETE_EMAIL"] ?? "audit-long@example.invalid"
        // However this ends, the next test starts signed out rather than as the person being deleted.
        addTeardownBlock { @MainActor in
            let app = XCUIApplication(); app.terminate()
            app.launchArguments = ["-nevora-debug-origin", ProcessInfo.processInfo.environment["NEVORA_ORIGIN"]!, "-nevora-reset-session"]
            app.launch(); app.terminate()
        }
        let newPassword = "Fict-" + UUID().uuidString
        let before = Set((try? FileManager.default.contentsOfDirectory(atPath: mailDir)) ?? [])
        let app = launch(reset: true)
        XCTAssertTrue(app.buttons["signIn.forgot"].waitForExistence(timeout: 20))
        app.buttons["signIn.forgot"].tap()
        let id = app.textFields["forgot.employeeId"]
        XCTAssertTrue(id.waitForExistence(timeout: 10))
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        id.typeText(person)
        app.textFields["forgot.email"].tap(); app.textFields["forgot.email"].typeText(email)
        snapshot("12a-forgot")
        app.buttons["forgot.send"].tap()
        let link = app.textFields["forgot.link"]
        XCTAssertTrue(link.waitForExistence(timeout: 20), "Check your email step")
        snapshot("12b-check-email")

        var proofLink: String?
        for _ in 0..<30 where proofLink == nil {
            let files = Set((try? FileManager.default.contentsOfDirectory(atPath: mailDir)) ?? []).subtracting(before)
            for file in files.sorted() {
                let raw = (try? String(contentsOfFile: mailDir + "/" + file, encoding: .utf8)) ?? ""
                let body = raw.replacingOccurrences(of: "=\r\n", with: "").replacingOccurrences(of: "=\n", with: "").replacingOccurrences(of: "=3D", with: "=")
                if body.contains(email), let r = body.range(of: #"https?://[^\s"<>]*reset-access#proof=[A-Za-z0-9_.-]+"#, options: .regularExpression) { proofLink = String(body[r]) }
            }
            if proofLink == nil { sleep(1) }
        }
        let url = try XCTUnwrap(proofLink, "The recovery email arrived")
        link.tap(); link.typeText(url)
        app.buttons["forgot.continue"].tap()
        let password = app.secureTextFields["forgot.password"]
        XCTAssertTrue(password.waitForExistence(timeout: 10), "New password step")
        password.tap(); password.typeText(newPassword)
        app.secureTextFields["forgot.again"].tap(); app.secureTextFields["forgot.again"].typeText(newPassword)
        snapshot("12c-new-password")
        app.buttons["forgot.reset"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["shiftChange.sent"].waitForExistence(timeout: 20), "Password changed")
        snapshot("12d-password-changed")
        app.buttons["sent.done"].tap()

        let signInId = app.textFields["signIn.employeeId"]
        XCTAssertTrue(signInId.waitForExistence(timeout: 10))
        replaceText(signInId, with: person)
        app.secureTextFields["signIn.password"].tap(); app.secureTextFields["signIn.password"].typeText(newPassword)
        app.buttons["signIn.submit"].tap()
        XCTAssertTrue(app.tabBars.buttons["More"].waitForExistence(timeout: 30), "Signed in with the new password")
        app.tabBars.buttons["More"].tap()
        app.openProfileFromMore()
        let delete = app.buttons["more.deleteAccount"]
        XCTAssertTrue(delete.waitForExistence(timeout: 10))
        delete.tap()
        let field = app.secureTextFields["delete.password"]
        XCTAssertTrue(field.waitForExistence(timeout: 15), "Delete my account loaded")
        snapshot("13a-delete")
        field.tap(); field.typeText("not-the-password")
        app.buttons["delete.submit"].tap()
        confirmDeletion(app)
        XCTAssertTrue(app.staticTexts["That password isn’t right."].waitForExistence(timeout: 15), "Wrong password is refused")
        snapshot("13b-wrong-password")
        field.tap(); field.press(forDuration: 1.0)
        if app.menuItems["Select All"].waitForExistence(timeout: 2) { app.menuItems["Select All"].tap() }
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20) + newPassword)
        app.buttons["delete.submit"].tap()
        confirmDeletion(app)
        let received = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'DEL-'")).firstMatch
        XCTAssertTrue(received.waitForExistence(timeout: 20), "Sign-in shows the deletion reference")
        snapshot("13c-deletion-received")
        XCTAssertEqual(signInId.value as? String ?? "", "", "A deleted account's ID isn't kept")

        replaceText(signInId, with: person)
        app.secureTextFields["signIn.password"].tap(); app.secureTextFields["signIn.password"].typeText(newPassword)
        app.buttons["signIn.submit"].tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'being deleted'")).firstMatch.waitForExistence(timeout: 20), "The deleted account can't sign in")
        snapshot("13d-sign-in-refused")
    }

    /// Owner: sign in to the Owner home, then More has the profile, Help and support, Privacy Policy, Terms of Use,
    /// Sign out and Delete my account. A Manager is refused at sign-in with the message naming the web.
    func test11OwnerHomeAndAccount() throws {
        let ownerId = env["NEVORA_OWNER_ID"] ?? "QAOWNER", managerId = env["NEVORA_MANAGER_ID"] ?? "AUDIT-M"
        let app = launch(reset: true)
        signIn(app, as: managerId)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Managers use NEVORA on the web'")).firstMatch.waitForExistence(timeout: 20),
                      "A Manager is refused with the web message")
        snapshot("14a-manager-refused")
        let id = app.textFields["signIn.employeeId"]
        id.tap(); id.press(forDuration: 1.0)
        if app.menuItems["Select All"].waitForExistence(timeout: 2) { app.menuItems["Select All"].tap() }
        id.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20) + ownerId)
        let password = app.secureTextFields["signIn.password"]
        password.tap(); password.typeText(env["NEVORA_PASSWORD"]!)
        app.buttons["signIn.submit"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["owner.today.strip"].waitForExistence(timeout: 30), "Owner home")
        // Owner tabs (Jose, Dec 6, 2026: "Add a Team tab"): Home · Schedule · Requests · Team · More, and no Time tab.
        XCTAssertEqual(app.tabBars.buttons.count, 5, "Five Owner tabs")
        XCTAssertTrue(app.tabBars.buttons["Team"].exists && !app.tabBars.buttons["Time"].exists, "Owner tabs, not Employee tabs")
        snapshot("14b-owner-home")

        app.terminate()
        let relaunched = launch(reset: false)
        XCTAssertTrue(relaunched.descendants(matching: .any)["owner.today.strip"].waitForExistence(timeout: 30), "Owner session survives a relaunch")
        relaunched.tabBars.buttons.element(boundBy: relaunched.tabBars.buttons.count - 1).tap()
        XCTAssertTrue(relaunched.descendants(matching: .any)["more.profile"].waitForExistence(timeout: 10))
        snapshot("14c-owner-more")
        let terms = relaunched.buttons["more.terms"]
        for _ in 0..<4 where !terms.isHittable { relaunched.swipeUp() }
        XCTAssertTrue(terms.isHittable && relaunched.buttons["more.privacy"].isHittable && relaunched.buttons["more.help"].exists)
        XCTAssertTrue(relaunched.buttons["more.emailSupport"].label.contains("support@thevelani.com"))
        snapshot("14d-owner-more-legal")
        relaunched.openProfileFromMore()
        snapshot("14d2-owner-profile")
        let delete = relaunched.buttons["more.deleteAccount"]
        for _ in 0..<4 where !delete.isHittable { relaunched.swipeUp() }
        delete.tap()
        XCTAssertTrue(relaunched.secureTextFields["delete.password"].waitForExistence(timeout: 15), "Owner can start Delete my account")
        snapshot("14e-owner-delete")
        relaunched.buttons["sheet.close"].tap()
        let signOutButton = relaunched.buttons["more.signOut"]
        XCTAssertTrue(signOutButton.waitForExistence(timeout: 10))
        signOutButton.tap()
        let confirm = relaunched.sheets.buttons["Sign out"].exists ? relaunched.sheets.buttons["Sign out"] : relaunched.buttons.matching(identifier: "Sign out").element(boundBy: 1)
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        XCTAssertTrue(relaunched.textFields["signIn.employeeId"].waitForExistence(timeout: 20), "Owner signed out")
    }

    /// Posts to the QA backend's native API as a fictional Employee, to put requests in the Owner's queue.
    private func employeeAPI(_ method: String, _ path: String, token: String?, body: [String: Any?]? = nil) throws -> [String: Any] {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + "/api/mobile/v1/" + path)!)
        request.httpMethod = method
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        request.setValue("NEVORA-Native/iOS/1", forHTTPHeaderField: "User-Agent")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body.mapValues { $0 ?? NSNull() }) }
        var result: [String: Any] = [:]
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { data, _, _ in
            result = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]) ?? [:]
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 20)
        return result
    }

    /// Each ‹ › tap turns exactly one week, straight after the Schedule opens and on every turn after that. A full run
    /// once saw one › tap scroll the pager to its last week.
    func test13SchedulePagerTurnsOneWeek() {
        let app = launch(reset: false)
        ensureSignedIn(app)
        XCTAssertTrue(app.buttons["home.shift"].waitForExistence(timeout: 30))
        app.tabBars.buttons["Schedule"].tap()
        // Check the week by its name, so the test holds whoever owns which shift after the other tests. "This week" is
        // part of the current page's combined header ("Back to this week" elsewhere); "Next week" is the list heading,
        // matched as text because the › button's label is also "Next week". Neighbouring pages are laid out too, so
        // onScreen() also asks for hittable.
        let thisWeek = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'This week'")).firstMatch
        let nextWeek = app.staticTexts["Next week"]
        XCTAssertTrue(app.buttons["schedule.next"].waitForExistence(timeout: 20))
        for turn in 1...6 {
            app.buttons["schedule.next"].tap()
            XCTAssertTrue(onScreen(nextWeek), "Turn \(turn): › shows next week")
            app.buttons["schedule.previous"].tap()
            XCTAssertTrue(onScreen(thisWeek), "Turn \(turn): ‹ shows this week")
        }
    }

    /// On screen, not just in the tree: the pager keeps neighbouring weeks laid out.
    private func onScreen(_ element: XCUIElement, timeout: TimeInterval = 10) -> Bool {
        let shown = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND hittable == true"), object: element)
        return XCTWaiter().wait(for: [shown], timeout: timeout) == .completed
    }

    /// The Owner's Today and Requests: a fictional Employee asks for two days off, the Owner sees them waiting,
    /// approves one and declines the other with a note, and the queue updates from the server.
    func test12OwnerTodayAndRequests() throws {
        let ownerId = env["NEVORA_OWNER_ID"] ?? "QAOWNER", asker = env["NEVORA_PARTNER_ID"] ?? "AUDIT-SWAP"
        let signedIn = try employeeAPI("POST", "auth/sign-in", token: nil, body: ["employeeId": asker, "password": env["NEVORA_PASSWORD"]!])
        let token = try XCTUnwrap(signedIn["token"] as? String, "The fictional Employee signed in to the API")
        let ids = [UUID().uuidString.lowercased(), UUID().uuidString.lowercased()]
        for (id, (day, note)) in zip(ids, [("2026-12-30", "UI test approve"), ("2026-12-31", "UI test decline")]) {
            let sent = try employeeAPI("POST", "employee/time-off", token: token, body: [
                "requestId": id, "startDate": day, "endDate": day, "startTime": nil, "endTime": nil, "note": note])
            XCTAssertEqual(sent["state"] as? String, "done", "Time off \(day) sent")
        }

        let app = launch(reset: true)
        signIn(app, as: ownerId)
        XCTAssertTrue(app.descendants(matching: .any)["owner.needs"].waitForExistence(timeout: 30), "Today loaded")
        XCTAssertTrue(app.descendants(matching: .any)["owner.today.strip"].exists)
        snapshot("15a-owner-today")
        if app.descendants(matching: .any)["owner.needs.missed"].exists {
            app.swipeUp()
            snapshot("15b-owner-today-missed")
        }

        app.tabBars.buttons.element(boundBy: 2).tap() // Home, Schedule, Requests, Team, More
        let card = app.descendants(matching: .any)["owner.requests.timeOff"]
        XCTAssertTrue(card.waitForExistence(timeout: 20), "Time off waits on the Owner")
        snapshot("15c-owner-requests")
        let approveRow = app.descendants(matching: .any)["owner.request.t-\(ids[0])"]
        XCTAssertTrue(approveRow.waitForExistence(timeout: 10))
        approveRow.tap()
        let approve = app.buttons["owner.decision.approve"]
        XCTAssertTrue(approve.waitForExistence(timeout: 10))
        snapshot("15d-owner-decision")
        approve.tap()
        let confirmApprove = app.buttons.matching(identifier: "Approve").allElementsBoundByIndex.last!
        XCTAssertTrue(confirmApprove.waitForExistence(timeout: 5))
        confirmApprove.tap()
        waitForSheetToClose(app, "Sheet closed after the server approved")
        XCTAssertTrue(app.descendants(matching: .any)["owner.requests.decided"].waitForExistence(timeout: 10), "Approval confirmed on the list")
        XCTAssertFalse(approveRow.exists, "The approved request left the queue")
        snapshot("15e-owner-approved")

        let declineRow = app.descendants(matching: .any)["owner.request.t-\(ids[1])"]
        XCTAssertTrue(declineRow.waitForExistence(timeout: 10))
        declineRow.tap()
        XCTAssertTrue(app.buttons["owner.decision.decline"].waitForExistence(timeout: 10))
        app.buttons["owner.decision.decline"].tap()
        let note = app.textFields["owner.decision.note"]
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        note.tap(); note.typeText("UI test: we need you that day")
        snapshot("15f-owner-decline-note")
        app.buttons["owner.decision.confirmDecline"].tap()
        let confirmDecline = app.buttons.matching(identifier: "Decline").allElementsBoundByIndex.last!
        XCTAssertTrue(confirmDecline.waitForExistence(timeout: 5))
        confirmDecline.tap()
        waitForSheetToClose(app, "Sheet closed after the server declined")
        XCTAssertFalse(declineRow.exists, "The declined request left the queue")
        snapshot("15g-owner-declined")

        let mine = try employeeAPI("GET", "employee/time-off", token: token)
        let decided = (mine["decided"] as? [[String: Any]]) ?? []
        XCTAssertTrue(decided.contains { $0["startDate"] as? String == "2026-12-30" && $0["status"] as? String == "APPROVED" }, "The Employee sees the approval")
        XCTAssertTrue(decided.contains { $0["startDate"] as? String == "2026-12-31" && $0["status"] as? String == "DENIED" && $0["declineNote"] as? String == "UI test: we need you that day" }, "The Employee sees the decline and its note")
        signOut(app)
    }

    /// Time and Availability: the week pager turns both ways, a finished punch gets a change request sent for review from
    /// its punch sheet and listed under Your change requests, and next week's availability saves. Needs recorded time for the employee (seed-extra).
    func test8TimeAndAvailability() {
        let app = launch(reset: false)
        ensureSignedIn(app)
        app.tabBars.buttons["Time"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["time.now"].waitForExistence(timeout: 30), "Right now card")
        let entry = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'time.entry.'")).firstMatch
        XCTAssertTrue(entry.waitForExistence(timeout: 20), "This week's punches")
        snapshot("14a-time-week")
        app.buttons["time.previous"].tap()
        XCTAssertTrue(app.buttons["time.thisWeek"].waitForExistence(timeout: 10), "Turned to last week")
        snapshot("14b-time-last-week")
        app.buttons["time.thisWeek"].tap()
        XCTAssertTrue(entry.waitForExistence(timeout: 10), "Back on this week")

        // The first punch whose sheet offers Ask to change these times (one with a change waiting doesn't).
        let ask = app.buttons["punch.ask"]
        let rows = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'time.entry.'"))
        for index in 0..<rows.count {
            rows.element(boundBy: index).tap()
            XCTAssertTrue(app.descendants(matching: .any)["punch.total"].waitForExistence(timeout: 10), "Punch \(index) opened")
            if ask.waitForExistence(timeout: 2) { break }
            app.buttons["sheet.close"].tap(); sleep(1)
        }
        XCTAssertTrue(ask.exists, "A punch that can be asked about")
        snapshot("14b2-punch-sheet")
        ask.tap()
        let reason = app.textFields["fix.reason"]
        XCTAssertTrue(reason.waitForExistence(timeout: 10), "Ask to change these times opened")
        snapshot("14c-ask-to-change")
        reason.tap(); reason.typeText("I left at 4:45, the tablet was busy")
        app.buttons["fix.send"].tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'These are already the recorded times.'")).firstMatch.waitForExistence(timeout: 5),
                      "The same times as recorded aren't sent")
        // Move the end to 4:45: the Ended row opens a time wheel under it, and a second tap closes it.
        app.buttons["fix.end"].tap()
        let minutes = app.pickerWheels.element(boundBy: 1)
        XCTAssertTrue(minutes.waitForExistence(timeout: 5), "Time wheels")
        minutes.adjust(toPickerWheelValue: "45")
        app.buttons["fix.end"].tap()
        snapshot("14c2-fix-edited")
        app.buttons["fix.send"].tap()
        XCTAssertTrue(app.descendants(matching: .any)["shiftChange.sent"].waitForExistence(timeout: 20), "Sent for review")
        snapshot("14d-fix-sent")
        app.buttons["sent.done"].tap()
        waitForSheetToClose(app, "The request sheet and the punch sheet close")
        let fixes = app.buttons["time.fix.0"]
        app.swipeUp()
        XCTAssertTrue(fixes.waitForExistence(timeout: 15), "Your change requests lists it")
        snapshot("14e-time-fixes")

        app.tabBars.buttons["More"].tap()
        let availability = app.buttons["more.availability"]
        XCTAssertTrue(availability.waitForExistence(timeout: 10))
        availability.tap()
        let saturday = app.switches["availability.day.6"]
        XCTAssertTrue(saturday.waitForExistence(timeout: 20), "Availability loaded")
        snapshot("15a-availability")
        app.swipeUp()
        if !saturday.isHittable { app.swipeUp() }
        saturday.switches.firstMatch.exists ? saturday.switches.firstMatch.tap() : saturday.tap()
        let save = app.buttons["availability.save"]
        XCTAssertTrue(save.waitForExistence(timeout: 5) && save.isEnabled, "A change enables Save")
        snapshot("15b-availability-edited")
        save.tap()
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Saved.'")).firstMatch.waitForExistence(timeout: 20), "Saved")
        snapshot("15c-availability-saved")
    }

    /// Every tab in Puerto Rico Spanish at the largest accessibility text size: nothing should crop or overlap.
    /// The screenshots are the evidence; the test fails only if a screen doesn't load.
    func test9SpanishAtLargestText() {
        let app = launch(reset: false, extra: ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                                               "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        ensureSignedIn(app)
        XCTAssertTrue(app.tabBars.buttons.element(boundBy: 0).waitForExistence(timeout: 30))
        for (index, name) in ["home", "schedule", "time", "requests", "more"].enumerated() {
            app.tabBars.buttons.element(boundBy: index).tap()
            sleep(3)
            snapshot("16-es-xxxl-\(index)-\(name)")
            app.swipeUp(); sleep(1)
            snapshot("16-es-xxxl-\(index)-\(name)-scrolled")
        }
        app.buttons["more.availability"].tap()
        XCTAssertTrue(app.switches["availability.day.1"].waitForExistence(timeout: 20))
        snapshot("16-es-xxxl-5-availability")
    }

    /// Apple's accessibility audit (contrast, element descriptions, hit regions, clipped and dynamic text) on each tab.
    func test10AccessibilityAudit() throws {
        let app = launch(reset: false)
        ensureSignedIn(app)
        XCTAssertTrue(app.tabBars.buttons.element(boundBy: 0).waitForExistence(timeout: 30))
        final class Found: @unchecked Sendable { var lines: [String] = [] }
        let found = Found()
        for (index, name) in ["Home", "Schedule", "Time", "Requests", "More"].enumerated() {
            app.tabBars.buttons.element(boundBy: index).tap()
            sleep(3)
            let bar = app.tabBars.firstMatch.frame, screen = app.windows.firstMatch.frame
            try app.performAccessibilityAudit { @Sendable issue in
                // Rows scrolled under the tab bar's material, or on a neighbouring page, are measured through the blur;
                // they're listed apart so the real findings stand out.
                if issue.auditType == .contrast, let frame = issue.element?.frame, frame.maxY > bar.minY || !screen.contains(frame) {
                    found.lines.append("\(name) (under the bar or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                    return true
                }
                found.lines.append("\(name): \(issue.auditType) · \(issue.compactDescription) · \(issue.element?.identifier ?? "") \(issue.element?.label ?? "")")
                return true
            }
        }
        let report = XCTAttachment(string: found.lines.joined(separator: "\n"))
        report.name = "accessibility-audit"
        report.lifetime = .keepAlways
        add(report)
        print("AUDIT-BEGIN\n" + found.lines.joined(separator: "\n") + "\nAUDIT-END")
    }
}
