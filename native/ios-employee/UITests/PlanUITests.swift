import UIKit
import XCTest

/// The Owner's plan screen (Jose, Dec 6, 2026: Small $19 for up to 30 employees, Team $29 for up to 50, the trial up to
/// 50, the Owner not counted; larger teams get a quote) against a local fictional stand-in and the Debug stand-in App Store (`-nevora-test-store`). Each test picks
/// the company's billing state with POST /__scenario and runs Apple's accessibility audit on every state; one runs in
/// Puerto Rico Spanish at the largest accessibility text size.
///
/// Expected fixture (billing_stub.py): Costa Café, Ana the Owner, two active employees.
final class PlanUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against a fictional backend.")
        post("/__reset", "{}")
    }

    // A test stopped by a failure skips its own defer; without this the Simulator stays dark for the next suite.
    override func tearDown() {
        XCUIDevice.shared.appearance = .light
        super.tearDown()
    }

    private func post(_ path: String, _ body: String) {
        var request = URLRequest(url: URL(string: env["NEVORA_ORIGIN"]! + path)!)
        request.httpMethod = "POST"; request.httpBody = Data(body.utf8)
        let done = expectation(description: path)
        URLSession.shared.dataTask(with: request) { _, response, _ in
            XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, "The fictional stand-in must offer \(path)")
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 10)
    }

    private func scenario(_ name: String) { post("/__scenario", #"{"name":"\#(name)"}"#) }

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

    /// Pastes the fictional Owner password, so it never reaches the test log.
    private func pastePassword(_ app: XCUIApplication, into field: XCUIElement) throws {
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
        defer { UIPasteboard.general.string = "" }
        reveal(app, field)
        field.tap()
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
        sleep(1); reveal(app, field)
        let paste = app.menuItems.matching(NSPredicate(format: "label IN {'Paste', 'Pegar'}")).firstMatch
        field.press(forDuration: 1.0)
        if !paste.waitForExistence(timeout: 3) { field.tap(); sleep(1); field.press(forDuration: 1.0) }
        XCTAssertTrue(paste.waitForExistence(timeout: 5), "Paste menu")
        paste.tap()
    }

    /// Owner Home's facts moved to More: open the last tab, then the company card's trial or plan row.
    private func openPlan(_ app: XCUIApplication, _ id: String) {
        // Owner Home's strip shows as the tabs swap in; let the tab bar settle before counting its buttons.
        sleep(1)
        app.tabBars.firstMatch.buttons.element(boundBy: app.tabBars.firstMatch.buttons.count - 1).tap()
        XCTAssertTrue(el(app, "owner.company").waitForExistence(timeout: 15), "Your company on More")
        tap(app, id)
    }

    /// Signs in as Ana and waits for `landing` (the paused screen or Owner Home).
    private func signIn(_ app: XCUIApplication, landing: String) throws {
        let id = app.textFields["signIn.employeeId"], signedIn = el(app, "more.signOut"), home = el(app, "owner.today.strip")
        wait(for: [expectation(for: NSPredicate { _, _ in id.exists || home.exists || signedIn.exists }, evaluatedWith: nil)], timeout: 30)
        if !id.exists { signOut(app) }
        XCTAssertTrue(id.waitForExistence(timeout: 20), "Sign-in")
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        if let typed = id.value as? String, !typed.isEmpty, typed != id.placeholderValue {
            id.press(forDuration: 1.0)
            let all = app.menuItems.matching(NSPredicate(format: "label IN {'Select All', 'Seleccionar todo'}")).firstMatch
            if all.waitForExistence(timeout: 3) { all.tap(); id.typeText(XCUIKeyboardKey.delete.rawValue) }
        }
        // Remember me fills in the kept ID. If the edit menu didn't select it (Spanish at the largest text size), put
        // the cursor at the end and delete what's left, so the ID isn't typed twice.
        if let left = id.value as? String, !left.isEmpty, left != id.placeholderValue {
            id.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
            id.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: left.count + 2))
        }
        id.typeText("ANA")
        try pastePassword(app, into: app.secureTextFields["signIn.password"])
        el(app, "signIn.submit").tap()
        XCTAssertTrue(el(app, landing).waitForExistence(timeout: 30), "Landed on \(landing)")
    }

    /// Signs out from wherever the last run left the app, so each test starts from sign-in with its own scenario.
    private func signOut(_ app: XCUIApplication) {
        if !el(app, "more.signOut").exists, app.tabBars.buttons.count > 0 {
            app.tabBars.firstMatch.buttons.element(boundBy: app.tabBars.firstMatch.buttons.count - 1).tap()
            app.openProfileFromMore() // Sign out is on Profile; the paused screen keeps its own.
        }
        tap(app, "more.signOut")
        let confirm = app.buttons.matching(NSPredicate(format: "label IN {'Sign out', 'Cerrar sesión'} AND NOT (identifier == 'more.signOut')")).firstMatch
        if confirm.waitForExistence(timeout: 5) { confirm.tap() }
    }

    private func reveal(_ app: XCUIApplication, _ element: XCUIElement) {
        var tries = 0
        let keyboard = app.keyboards.firstMatch
        let bottom = keyboard.exists ? keyboard.frame.minY - 20 : app.frame.height - 100
        while (!element.isHittable || element.frame.maxY > bottom) && tries < 10 {
            app.swipeUp(velocity: .slow); tries += 1
        }
    }

    private func tap(_ app: XCUIApplication, _ id: String) {
        let element = el(app, id)
        if !element.waitForExistence(timeout: 15) {
            add(XCTAttachment(string: app.debugDescription))
            XCTFail(id); return
        }
        reveal(app, element)
        element.tap()
    }

    private func top(_ app: XCUIApplication) {
        for _ in 0..<6 { app.swipeDown(velocity: .fast) }
    }

    typealias Found = AuditTally

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        try triagedAudit(app, name, into: found)
        snapshot(name)
    }

    private func report(_ found: Found, _ name: String) { assertAudited(found, name) }

    private func launch(spanishLargest: Bool = false) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session", "-nevora-test-store"] + (spanishLargest
            ? ["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
            : ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"])
        app.launch()
        return app
    }

    /// Day 31: the trial ended, the Owner subscribes on the paused screen, and NEVORA opens.
    func test1PausedOwnerSubscribes() throws {
        scenario("paused")
        let app = launch(), found = Found()
        try signIn(app, landing: "paused")
        XCTAssertTrue(el(app, "plan.list").waitForExistence(timeout: 15), "Plans on the paused screen")
        XCTAssertTrue(text(app, containing: "2 active employees").exists, "Headcount without the Owner")
        XCTAssertTrue(el(app, "plan.small").isSelected, "Small is picked for a team of 2")
        XCTAssertTrue(text(app, containing: "Up to 30 employees · $19.00 a month").exists)
        XCTAssertTrue(text(app, containing: "Up to 50 employees · $29.00 a month").exists)
        try audit(app, "1-paused-plans", into: found)
        tap(app, "plan.team")
        XCTAssertTrue(el(app, "plan.team").isSelected)
        XCTAssertTrue(el(app, "plan.subscribe").label.contains("$29.00"), "Subscribe names the price: \(el(app, "plan.subscribe").label)")
        XCTAssertTrue(el(app, "plan.termsText").exists && el(app, "plan.terms").exists && el(app, "plan.privacy").exists, "Terms beside Subscribe")
        try audit(app, "2-picked-team", into: found)
        tap(app, "plan.subscribe")
        XCTAssertTrue(el(app, "owner.today.strip").waitForExistence(timeout: 20), "NEVORA opens once the server records the purchase")
        try audit(app, "3-open-after-subscribe", into: found)
        openPlan(app, "owner.plan")
        XCTAssertTrue(el(app, "plan.current").waitForExistence(timeout: 15))
        XCTAssertTrue(el(app, "plan.current").label.contains("Team"), el(app, "plan.current").label)
        XCTAssertTrue(el(app, "plan.current").label.contains("App Store"), el(app, "plan.current").label)
        XCTAssertTrue(el(app, "plan.manage").exists || { reveal(app, el(app, "plan.manage")); return el(app, "plan.manage").exists }(), "Manage subscription")
        top(app)
        try audit(app, "4-subscribed-plan", into: found)
        report(found, "plan-paused-en")
    }

    /// During the trial the plans show, and Subscribe opens 7 days before the trial ends.
    func test2TrialBeforeTheWindow() throws {
        scenario("trial")
        let app = launch(), found = Found()
        try signIn(app, landing: "owner.today.strip")
        openPlan(app, "owner.trial")
        XCTAssertTrue(el(app, "plan.opens").waitForExistence(timeout: 15), "When Subscribe opens")
        XCTAssertFalse(el(app, "plan.subscribe").exists, "No Subscribe before the window")
        XCTAssertTrue(text(app, containing: "Free trial").exists)
        XCTAssertTrue(text(app, containing: "Covers up to 50 employees").exists, "The trial covers 50")
        XCTAssertTrue(text(app, containing: "Subscribing before the trial ends starts billing that day").exists, "Early billing said up front")
        XCTAssertFalse(el(app, "plan.early").exists)
        try audit(app, "1-trial-window", into: found)
        report(found, "plan-trial-en")
    }

    /// A team of 31 can't pick Small (up to 30); the paused screen says why.
    func test3TeamLargerThanThePlan() throws {
        try teamLargerThanThePlan(.light)
    }

    /// The same 31-person team with the iPhone in Dark and Automatic picked (audit, Dec 11, 2026: Small's reason fell
    /// under 4.5:1 at 60% opacity).
    func test9TeamLargerThanThePlanDark() throws {
        try teamLargerThanThePlan(.iPhoneDark)
    }

    /// The iPhone in Light and the app's own Dark picked on the paused screen (release audit, Dec 11, 2026).
    func test10TeamLargerThanThePlanAppDark() throws {
        try teamLargerThanThePlan(.appDark)
    }

    /// Puerto Rico Spanish at the largest accessibility size, light and dark.
    func test11TeamLargerThanThePlanSpanishLargest() throws {
        try teamLargerThanThePlan(.light, spanishLargest: true)
    }

    func test12TeamLargerThanThePlanSpanishLargestDark() throws {
        try teamLargerThanThePlan(.iPhoneDark, spanishLargest: true)
    }

    enum Look { case light, iPhoneDark, appDark }

    /// The canvas at the screen's bottom-left corner, outside the cards: near black in dark mode, near white in light.
    private func screenIsDark() -> Bool {
        guard let image = XCUIScreen.main.screenshot().image.cgImage, let data = image.dataProvider?.data,
              let bytes = CFDataGetBytePtr(data) else { return false }
        let step = image.bitsPerPixel / 8, x = 12, y = image.height - 12
        let at = y * image.bytesPerRow + x * step
        return (Int(bytes[at]) + Int(bytes[at + 1]) + Int(bytes[at + 2])) / 3 < 100
    }

    private func screenTurns(dark: Bool, within seconds: TimeInterval) -> Bool {
        let end = Date().addingTimeInterval(seconds)
        repeat {
            if screenIsDark() == dark { return true }
            usleep(400_000)
        } while Date() < end
        return screenIsDark() == dark
    }

    /// Puts the iPhone in Dark. On iOS 27 Simulators one XCUIDevice change is sometimes dropped and the device stays
    /// Light (release audit, Dec 11, 2026: the light screen came from the device, not the app), so this asks again,
    /// up to three times. An app that ignored the iPhone's setting still fails the check that follows.
    private func iPhoneDark() {
        for _ in 0..<3 {
            XCUIDevice.shared.appearance = .light
            XCUIDevice.shared.appearance = .dark
            if screenTurns(dark: true, within: 5) { return }
        }
    }

    private func teamLargerThanThePlan(_ look: Look, spanishLargest: Bool = false) throws {
        scenario("big")
        let app = launch(spanishLargest: spanishLargest), found = Found()
        try signIn(app, landing: "paused")
        XCTAssertTrue(el(app, "plan.list").waitForExistence(timeout: 15))
        switch look {
        case .light: break
        case .iPhoneDark: iPhoneDark()
        case .appDark:
            // The paused screen keeps Appearance, so the Owner can pick Dark here.
            let row = el(app, "more.appearance")
            reveal(app, row)
            row.tap()
            XCTAssertTrue(app.buttons["Dark"].waitForExistence(timeout: 10), "The three choices")
            app.buttons["Dark"].tap()
            XCTAssertTrue(row.waitForExistence(timeout: 5) && row.label.contains("Dark"), "The row names Dark: \(row.label)")
            top(app)
        }
        let dark = look != .light
        XCTAssertTrue(screenTurns(dark: dark, within: 5), dark ? "The screen is in dark mode" : "The screen is in light mode")
        XCTAssertFalse(el(app, "plan.small").isEnabled, "Too small for the team")
        let reason = spanishLargest ? "Tu equipo tiene 31 personas, más de las que cubre este plan." : "Your team has 31 people, more than this plan covers."
        XCTAssertTrue(text(app, containing: reason).exists, "Small says why")
        XCTAssertTrue(el(app, "plan.team").isEnabled, "Team can be picked")
        XCTAssertTrue(el(app, "plan.team").isSelected, "Team is picked")
        let screen = app.windows.firstMatch.frame
        for id in ["plan.small", "plan.team"] {
            XCTAssertLessThanOrEqual(el(app, id).frame.maxX, screen.maxX + 0.5, "\(id) stays inside the screen: \(el(app, id).frame)")
        }
        let name = (spanishLargest ? "es-" : "") + (look == .light ? "light" : look == .iPhoneDark ? "iphone-dark" : "app-dark")
        try audit(app, "1-too-big-" + name, into: found)
        // The eligibility rows from the top of Small, its reason first; at the largest sizes Team may sit below.
        let small = el(app, "plan.small")
        for _ in 0..<12 where small.frame.minY > 140 { app.swipeUp(velocity: .slow) }
        for _ in 0..<4 where small.frame.minY < 60 { app.swipeDown(velocity: .slow) }
        XCTAssertEqual(screenIsDark(), dark, "Still in the same appearance after scrolling")
        snapshot("2-eligibility-" + name)
        report(found, "plan-big-" + name)
    }

    /// Billed outside the App Store: shown, nothing sold. 51 or more people: support quotes a plan.
    func test4WebBilledAndQuote() throws {
        scenario("web")
        let app = launch(), found = Found()
        try signIn(app, landing: "owner.today.strip")
        openPlan(app, "owner.plan")
        XCTAssertTrue(text(app, containing: "billed outside the App Store").waitForExistence(timeout: 15))
        XCTAssertFalse(el(app, "plan.subscribe").exists)
        XCTAssertFalse(el(app, "plan.restore").exists)
        try audit(app, "1-web", into: found)
        scenario("quote")
        app.navigationBars.buttons.firstMatch.tap()
        tap(app, "owner.plan")
        XCTAssertTrue(text(app, containing: "51 people").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, containing: "up to 50").exists, "The quote names the largest plan")
        XCTAssertFalse(el(app, "plan.subscribe").exists)
        try audit(app, "2-quote", into: found)
        report(found, "plan-web-quote-en")
    }

    /// An App Store subscriber closing the company is told to cancel the subscription, with Manage subscription.
    func test5ClosingWithAnAppStoreSubscription() throws {
        scenario("apple")
        let app = launch(), found = Found()
        try signIn(app, landing: "owner.today.strip")
        app.tabBars.firstMatch.buttons.element(boundBy: app.tabBars.firstMatch.buttons.count - 1).tap()
        app.openProfileFromMore()
        tap(app, "more.deleteAccount")
        tap(app, "exit.close")
        XCTAssertTrue(el(app, "close.manageSubscription").waitForExistence(timeout: 15), "Manage subscription while closing")
        XCTAssertTrue(text(app, containing: "Cancel your App Store subscription").exists)
        try audit(app, "1-close-apple", into: found)
        report(found, "plan-close-apple-en")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: the paused plan screen, a pick, and the purchase.
    func test6SpanishLargest() throws {
        scenario("paused")
        let app = launch(spanishLargest: true), found = Found()
        try signIn(app, landing: "paused")
        XCTAssertTrue(el(app, "plan.list").waitForExistence(timeout: 15))
        XCTAssertTrue(text(app, containing: "Hasta 30 empleados").exists, "Pequeño cubre hasta 30")
        XCTAssertTrue(text(app, containing: "Hasta 50 empleados").exists, "Equipo cubre hasta 50")
        try audit(app, "1-es-paused", into: found)
        tap(app, "plan.team")
        let subscribe = el(app, "plan.subscribe")
        reveal(app, subscribe)
        XCTAssertTrue(subscribe.label.contains("29"), subscribe.label)
        try audit(app, "2-es-picked", into: found)
        tap(app, "plan.subscribe")
        XCTAssertTrue(el(app, "owner.today.strip").waitForExistence(timeout: 20), "Abierto")
        report(found, "plan-es-xxxl")
    }

    /// The trial's last 7 days: Subscribe is open, and the screen says that subscribing now starts billing today.
    func test7TrialLastWeekSaysBillingStartsToday() throws {
        scenario("trialopen")
        let app = launch(), found = Found()
        try signIn(app, landing: "owner.today.strip")
        openPlan(app, "owner.trial")
        let early = el(app, "plan.early")
        XCTAssertTrue(early.waitForExistence(timeout: 15), "The early-billing notice")
        reveal(app, el(app, "plan.subscribe"))
        XCTAssertTrue(text(app, containing: "billing starts today").exists, early.label)
        XCTAssertTrue(text(app, containing: "The trial days left aren’t added on").exists, early.label)
        XCTAssertTrue(el(app, "plan.subscribe").exists, "Subscribe is open in the last week")
        XCTAssertLessThan(early.frame.maxY, el(app, "plan.subscribe").frame.minY, "The notice comes before the button")
        try audit(app, "1-trial-last-week", into: found)
        report(found, "plan-trial-last-week-en")
    }

    /// The same notice in Puerto Rico Spanish at the largest accessibility text size.
    func test8TrialLastWeekSpanishLargest() throws {
        scenario("trialopen")
        let app = launch(spanishLargest: true), found = Found()
        try signIn(app, landing: "owner.today.strip")
        openPlan(app, "owner.trial")
        let early = el(app, "plan.early")
        XCTAssertTrue(early.waitForExistence(timeout: 15))
        reveal(app, early)
        XCTAssertTrue(text(app, containing: "el cobro empieza hoy").exists, early.label)
        try audit(app, "1-es-trial-last-week", into: found)
        report(found, "plan-trial-last-week-es-xxxl")
    }
}
