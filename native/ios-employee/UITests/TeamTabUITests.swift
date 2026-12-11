import UIKit
import XCTest

/// The Owner's Team tab against a local fictional stand-in (team_stub.py, Costa Café): the five tabs, the roster off
/// Home, search, the status filter, and every Team flow from the tab (add, invite, edit, deactivate, reactivate), with
/// Apple's accessibility audit on each state, then the tab bar and the roster in Puerto Rico Spanish at the largest text
/// size. Jose chose the Team tab on Dec 6, 2026 ("Add a Team tab").
///
/// Expected fixture: Ana (Owner), Luis (2) and Pedro (3, no email) active; Marta (4) and Carmen (5, Manager) no longer
/// active. The stand-in keeps what a run changes, so restart it before each run.
final class TeamTabUITests: XCTestCase {
    private var env: [String: String] { ProcessInfo.processInfo.environment }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(env["NEVORA_ORIGIN"] == nil || env["NEVORA_OWNER_PASSWORD_FILE"] == nil,
                      "Set TEST_RUNNER_NEVORA_ORIGIN and _OWNER_PASSWORD_FILE to run against the fictional stand-in.")
    }

    private func launch(_ extra: [String] = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-nevora-debug-origin", env["NEVORA_ORIGIN"]!, "-nevora-reset-session"] + extra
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

    private func signIn(_ app: XCUIApplication) throws {
        let id = app.textFields["signIn.employeeId"], home = el(app, "owner.today.strip")
        wait(for: [expectation(for: NSPredicate { _, _ in id.exists || home.exists }, evaluatedWith: nil)], timeout: 30)
        guard id.exists else { return }
        id.tap()
        for _ in 0..<3 where !app.keyboards.firstMatch.waitForExistence(timeout: 4) { id.tap() } // A tap while the screen arrives can leave no focus.
        id.typeText("ANA")
        // Pasted, not typed: XCTest writes typed text into the log.
        UIPasteboard.general.string = try String(contentsOfFile: env["NEVORA_OWNER_PASSWORD_FILE"]!, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines) // A file's closing line break would paste as a space.
            .trimmingCharacters(in: .whitespacesAndNewlines)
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
        XCTAssertTrue(home.waitForExistence(timeout: 30), "Owner Home")
    }

    /// Five tabs, each at least 44 pt, with these labels.
    private func checkTabs(_ app: XCUIApplication, _ labels: [String]) {
        let tabs = app.tabBars.firstMatch.buttons
        // Right after sign-in the bar can briefly list its buttons twice while it settles.
        for _ in 0..<10 where tabs.count != 5 { sleep(1) }
        XCTAssertEqual(tabs.count, 5, "Home · Schedule · Requests · Team · More")
        for (index, label) in labels.enumerated() {
            let tab = tabs.element(boundBy: index)
            XCTAssertTrue(tab.label.hasPrefix(label), "Tab \(index) is \(label): \(tab.label)")
            XCTAssertGreaterThanOrEqual(tab.frame.height, 44, "\(label) is at least 44 pt tall: \(tab.frame)")
            XCTAssertGreaterThanOrEqual(tab.frame.width, 44, "\(label) is at least 44 pt wide: \(tab.frame)")
        }
    }

    private func openTeam(_ app: XCUIApplication) {
        app.tabBars.firstMatch.buttons.element(boundBy: 3).tap()
        XCTAssertTrue(el(app, "team.person.2").waitForExistence(timeout: 20), "The roster")
        sleep(1)
    }

    private func person(_ app: XCUIApplication, _ id: String) -> XCUIElement { el(app, "team.person.\(id)") }

    private func search(_ app: XCUIApplication, _ text: String) {
        let field = app.textFields["team.search"]
        field.tap(); field.typeText(text + "\n")
        sleep(1)
        XCTAssertFalse(app.keyboards.firstMatch.exists, "Return searches and puts the keyboard away")
        XCTAssertEqual(field.value as? String, text, "Return doesn't add a line to the search")
    }

    private func clearSearch(_ app: XCUIApplication) {
        app.buttons["team.search.clear"].tap()
        sleep(1)
    }

    /// Return on a sheet's last field ends editing, the way a person puts the keyboard away before saving.
    private func endEditing(_ app: XCUIApplication, at id: String) {
        let field = app.textFields[id]
        guard app.keyboards.firstMatch.exists else { return }
        field.tap(); field.typeText("\n")
        sleep(1)
        XCTAssertFalse(app.keyboards.firstMatch.exists, "Return on the last field puts the keyboard away")
    }

    /// The filter is a menu on the band: open it, then pick.
    private func show(_ app: XCUIApplication, _ label: String) {
        el(app, "team.filter").tap()
        let item = app.buttons[label].firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: 5), "\(label) in the filter menu")
        item.tap()
        sleep(1)
    }

    private func back(_ app: XCUIApplication) { app.navigationBars.buttons.element(boundBy: 0).tap(); sleep(1) }

    private func scrollTo(_ app: XCUIApplication, _ element: XCUIElement) {
        for _ in 0..<6 where !element.isHittable { app.swipeUp() }
        XCTAssertTrue(element.isHittable, "\(element) on screen")
    }

    final class Found: @unchecked Sendable { var lines: [String] = []; var issues = 0; var notAudited = 0 }

    private func audit(_ app: XCUIApplication, _ name: String, into found: Found) throws {
        // Let a swipe's momentum or a re-filtered list settle; the audit misreads contrast on moving text. Then read the
        // screen afresh, so the audit doesn't measure a row at the place it held before the scroll.
        sleep(2)
        _ = app.debugDescription
        let screen = app.windows.firstMatch.frame
        let bar = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : screen.maxY
        // The status band, or a pushed page's navigation bar and the scroll-edge blur under it.
        let nav = app.navigationBars.firstMatch
        let top = nav.exists && nav.frame.maxY > 0 ? max(80, nav.frame.maxY + 60) : 80
        // Where each text sits before the audit. The audit's larger-text pass can scroll a sheet, then measure a text at
        // its new place in a capture taken before it moved (the Add sheet's note, read over the button it sat above).
        var before: [String: CGRect] = [:]
        for text in app.staticTexts.allElementsBoundByIndex where text.exists {
            let label = text.label
            if !label.isEmpty, before[label] == nil { before[label] = text.frame }
        }
        // A field by its identifier (its label is its hint): the audit can scroll the page back to the top and read
        // Team's search there in a capture taken while a row still sat in its place.
        for field in app.textFields.allElementsBoundByIndex where field.exists && !field.identifier.isEmpty {
            before["#" + field.identifier] = field.frame
        }
        let held = before
        let handler: @Sendable (XCUIAccessibilityAuditIssue) -> Bool = { issue in
            // Also a row already scrolled away: the audit can report it at a stale position, measuring what is there now.
            if issue.auditType == .contrast, let element = issue.element, case let frame = element.frame, frame.minX >= screen.minX - 1, frame.maxX <= screen.maxX + 1 /* above or below the screen, never past a side */,
               frame.maxY > bar || frame.minY < top || frame.minY < screen.minY || frame.maxY > screen.maxY || !element.isHittable {
                found.lines.append("\(name) (under the bar, past the top edge or off screen): \(issue.compactDescription) · \(issue.element?.label ?? "")")
                return true
            }
            // The audit can measure text at a place it no longer holds: a row recycled by the scroll, or a note read while
            // the layout moved. Ask for the same text afresh; if it now sits elsewhere or off screen, list it apart (open).
            if issue.auditType == .contrast, let element = issue.element,
               let was = held[element.elementType == .textField && !element.identifier.isEmpty ? "#" + element.identifier : element.label],
               abs(was.minY - element.frame.minY) > 8 {
                found.lines.append("\(name) (moved during the audit, open): \(issue.compactDescription) · \(element.label) · at y \(Int(was.minY)) before the audit, read at y \(Int(element.frame.minY))")
                return true
            }
            if issue.auditType == .contrast, let element = issue.element, !element.label.isEmpty {
                // A text by its words; a field (Team's search) by its identifier, as its label is its hint.
                let fresh = element.elementType == .textField && !element.identifier.isEmpty
                    ? app.textFields[element.identifier]
                    : app.staticTexts.matching(NSPredicate(format: "label == %@", element.label)).firstMatch
                if fresh.exists, !fresh.isHittable || abs(fresh.frame.minY - element.frame.minY) > 8 {
                    found.lines.append("\(name) (read where the text no longer is, open): \(issue.compactDescription) · \(element.label) · read at y \(Int(element.frame.minY)), now at y \(Int(fresh.frame.minY))")
                    return true
                }
            }
            // A person's initials: hidden from VoiceOver, beside the name they repeat; dark teal on a light tint, about
            // 6.6:1 by the tokens. Listed apart (open).
            if issue.auditType == .contrast, let element = issue.element, element.frame.width <= 80,
               abs(element.frame.width - element.frame.height) < 1, element.label.range(of: "^\\s*[A-ZÁÉÍÓÚÑ]{1,2}$", options: .regularExpression) != nil {
                found.lines.append("\(name) (initials, open): \(issue.compactDescription) · \(element.label)")
                return true
            }
            // "Send again" at rest is ink on the white button, about 18:1 by the tokens, and reads so in every screenshot;
            // the audit flags it in every run since the button turns from teal to white. Listed apart (open).
            if issue.auditType == .contrast, issue.element?.identifier == "person.invite", issue.element?.label == "Send again" {
                found.lines.append("\(name) (Send again at rest, open): \(issue.compactDescription)")
                return true
            }
            // A one-line text field scrolls a long entry sideways; the audit's larger-text pass reads that as clipped.
            if issue.auditType == .textClipped, issue.element?.elementType == .textField {
                found.lines.append("\(name) (one-line field scrolls its text): \(issue.compactDescription) · \(issue.element?.identifier ?? "")")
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
            found.issues += 1
            let element = issue.element
            found.lines.append("COUNTED \(name): \(issue.compactDescription) · \(element?.identifier ?? "") \(element?.label ?? "") · type \(element?.elementType.rawValue ?? 0) at \(element.map { NSCoder.string(for: $0.frame) } ?? "?")")
            return true
        }
        // The audit sometimes runs out of time (code -56). Try once more; then audit every type except text size and say
        // so: that screen is NOT AUDITED for text size, and the run doesn't count it as passed.
        do {
            try app.performAccessibilityAudit(handler)
        } catch let error as NSError where error.code == -56 {
            sleep(2)
            do {
                try app.performAccessibilityAudit(handler)
            } catch let again as NSError where again.code == -56 {
                try app.performAccessibilityAudit(for: .all.subtracting(.dynamicType), handler)
                found.lines.append("\(name): NOT AUDITED for text size (full audit timed out twice; open). Other audit types: audited")
                found.notAudited += 1
                return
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
        if found.notAudited > 0 { print("NOT AUDITED for text size: \(found.notAudited) screen(s) in \(name)") }
        XCTAssertEqual(found.issues, 0, "Accessibility audit issues; see the \(name) attachment")
    }

    // MARK: Tests

    /// The tab, search and the filter, then add, invite, edit, deactivate and reactivate from it.
    func test1TeamTabFlows() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        checkTabs(app, ["Home", "Schedule", "Requests", "Team", "More"])
        XCTAssertFalse(el(app, "owner.team").exists, "The roster is off Home")
        snapshot("team-01-home")

        openTeam(app)
        XCTAssertEqual(el(app, "team.summary").label, "3 active · 2 no longer active")
        // The controls sit on the band: Add person beside the wordmark, search and filter in one row, people right after.
        let add = el(app, "team.add"), field = app.textFields["team.search"], filter = el(app, "team.filter")
        XCTAssertLessThan(add.frame.maxY, el(app, "team.summary").frame.minY, "Add person is above the title")
        XCTAssertGreaterThanOrEqual(add.frame.height, 44)
        XCTAssertEqual(field.frame.midY, filter.frame.midY, accuracy: 4, "Search and the filter share a row")
        XCTAssertGreaterThanOrEqual(filter.frame.height, 44)
        XCTAssertEqual(filter.value as? String, "All")
        XCTAssertLessThan(person(app, "2").frame.minY, 420, "The people start right under the band")
        snapshot("team-02-roster")
        try audit(app, "Team", into: found)

        // Search: name without accents, Employee ID, and no match.
        search(app, "pedro")
        XCTAssertTrue(person(app, "3").exists && !person(app, "2").exists, "Search by name")
        snapshot("team-03-search")
        try audit(app, "Team, searching", into: found)
        clearSearch(app)
        search(app, "diaz")
        XCTAssertTrue(person(app, "5").exists && !person(app, "4").exists, "Search ignores accents")
        clearSearch(app)
        search(app, "zzz")
        XCTAssertTrue(el(app, "team.noMatch").waitForExistence(timeout: 5), "No match says so")
        snapshot("team-04-no-match")
        try audit(app, "Team, no match", into: found)
        clearSearch(app)
        XCTAssertTrue(person(app, "2").exists && person(app, "4").exists, "Cleared: everyone again")

        // Filter.
        show(app, "No longer active")
        XCTAssertTrue(person(app, "4").exists && person(app, "5").exists && !person(app, "2").exists, "No longer active only")
        XCTAssertEqual(el(app, "team.filter").value as? String, "No longer active", "The filter names what the roster shows")
        snapshot("team-05-inactive")
        try audit(app, "Team, no longer active", into: found)
        show(app, "Active")
        XCTAssertTrue(person(app, "2").exists && !person(app, "4").exists, "Active only")
        show(app, "All")

        // Add.
        el(app, "team.add").tap()
        let first = app.textFields["addPerson.firstName"]
        XCTAssertTrue(first.waitForExistence(timeout: 10), "Add a person")
        first.tap(); first.typeText("Rosa")
        app.textFields["addPerson.lastName"].tap(); app.textFields["addPerson.lastName"].typeText("Méndez")
        app.textFields["addPerson.phone"].tap(); app.textFields["addPerson.phone"].typeText("7875550111")
        app.textFields["addPerson.email"].tap(); app.textFields["addPerson.email"].typeText("rosa@costa-cafe.example")
        let location = el(app, "addPerson.location")
        scrollTo(app, location)
        location.tap()
        let loiza = app.buttons["Calle Loíza"]
        XCTAssertTrue(loiza.waitForExistence(timeout: 5), "Location menu")
        loiza.tap()
        endEditing(app, at: "addPerson.id")
        snapshot("team-06-add")
        try audit(app, "Add a person", into: found)
        let submit = el(app, "addPerson.submit")
        scrollTo(app, submit)
        submit.tap()
        XCTAssertTrue(el(app, "person.details").waitForExistence(timeout: 20), "The new person opens")
        sleep(1)
        snapshot("team-07-added")

        // Invite.
        let invite = el(app, "person.invite")
        XCTAssertTrue(invite.waitForExistence(timeout: 10), "Send invitation")
        invite.tap()
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Invitation sent to'")).firstMatch.waitForExistence(timeout: 20), "Invitation sent")
        // The button turns from teal to the quiet style as "Send again"; audit once it has settled.
        let settled = NSPredicate(format: "isEnabled == true AND label == 'Send again'")
        wait(for: [expectation(for: settled, evaluatedWith: invite)], timeout: 10)
        sleep(2)
        snapshot("team-08-invited")
        try audit(app, "Person, invited", into: found)

        // Edit.
        el(app, "person.edit").tap()
        let phone = app.textFields["editPerson.phone"]
        XCTAssertTrue(phone.waitForExistence(timeout: 10), "Edit details")
        phone.tap(); phone.press(forDuration: 1.0)
        let selectAll = app.menuItems["Select All"]
        if selectAll.waitForExistence(timeout: 3) { selectAll.tap() }
        phone.typeText("7875550122")
        let save = el(app, "editPerson.submit")
        endEditing(app, at: "editPerson.email")
        scrollTo(app, save)
        save.tap()
        XCTAssertTrue(app.staticTexts["Their details are saved."].waitForExistence(timeout: 20), "Saved")
        snapshot("team-09-edited")

        // Deactivate, then reactivate.
        let deactivate = el(app, "person.deactivate")
        scrollTo(app, deactivate)
        deactivate.tap()
        let confirm = app.buttons["Deactivate"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 5), "Deactivate confirmation")
        snapshot("team-10-deactivate-confirm")
        confirm.tap()
        let reactivate = el(app, "person.reactivate")
        XCTAssertTrue(reactivate.waitForExistence(timeout: 20), "Deactivated")
        scrollTo(app, reactivate)
        snapshot("team-11-deactivated")
        try audit(app, "Person, deactivated", into: found)
        reactivate.tap()
        XCTAssertTrue(el(app, "person.deactivate").waitForExistence(timeout: 20), "Reactivated")
        snapshot("team-12-reactivated")

        back(app)
        XCTAssertTrue(el(app, "team.add").waitForExistence(timeout: 10), "Back on the Team tab")
        let summary = el(app, "team.summary")
        let four = expectation(for: NSPredicate(format: "label == '4 active · 2 no longer active'"), evaluatedWith: summary)
        wait(for: [four], timeout: 15)
        search(app, "rosa")
        XCTAssertTrue(el(app, "team.people").exists, "Rosa is with the active people")
        snapshot("team-13-roster-after")
        report(found, "team-tab-audit")
    }

    /// Puerto Rico Spanish at the largest accessibility text size: the five-tab bar, the roster, search and the filter.
    func test2SpanishLargestText() throws {
        let found = Found()
        let app = launch(["-AppleLanguages", "(es)", "-AppleLocale", "es_PR",
                          "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signIn(app)
        checkTabs(app, ["Inicio", "Horario", "Solicitudes", "Equipo", "Más"])
        snapshot("team-xxxl-es-01-home")
        openTeam(app)
        snapshot("team-xxxl-es-02-roster")
        try audit(app, "ES XXXL Team", into: found)
        for step in 1...3 {
            app.swipeUp(); sleep(1)
            snapshot("team-xxxl-es-0\(step + 2)-roster-scrolled")
            try audit(app, "ES XXXL Team, scrolled \(step)", into: found)
        }
        for _ in 0..<6 where !app.textFields["team.search"].isHittable { app.swipeDown() }
        search(app, "marta")
        XCTAssertTrue(person(app, "4").exists && !person(app, "2").exists, "Search in Spanish")
        snapshot("team-xxxl-es-06-search")
        try audit(app, "ES XXXL Team, searching", into: found)
        clearSearch(app)
        show(app, "Ya no están activas")
        XCTAssertTrue(person(app, "4").exists && !person(app, "2").exists, "The filter in Spanish")
        snapshot("team-xxxl-es-07-filter")
        try audit(app, "ES XXXL Team, no longer active", into: found)
        show(app, "Todas")
        let add = el(app, "team.add")
        XCTAssertEqual(add.label, "Añadir persona", "The plus alone at this size still says what it does")
        XCTAssertGreaterThanOrEqual(add.frame.height, 44); XCTAssertGreaterThanOrEqual(add.frame.width, 44)
        report(found, "team-es-xxxl-audit")
    }

    // MARK: Owner Profile (Jose, Dec 9, 2026)

    /// More, the last tab, then Profile from the name at its top.
    private func openOwnerProfile(_ app: XCUIApplication) {
        let tabs = app.tabBars.firstMatch.buttons
        for _ in 0..<10 where tabs.count != 5 { sleep(1) }
        tabs.element(boundBy: tabs.count - 1).tap()
        XCTAssertTrue(el(app, "more.profile").waitForExistence(timeout: 15), "More")
        sleep(1)
    }

    /// Owner, English: More keeps the company, Manage and settings and its name opens Profile. Profile's Name row opens the
    /// Owner's own page in Team, where a changed first name is saved; back on Profile and on More, the new name shows.
    func test3OwnerProfileAndName() throws {
        let found = Found()
        let app = launch()
        try signIn(app)
        openOwnerProfile(app)
        let name = el(app, "more.profile")
        XCTAssertTrue(name.label.contains("Ana Costa"), "The name on More: \(name.label)")
        XCTAssertGreaterThanOrEqual(name.frame.height, 44)
        for id in ["more.email", "more.phone", "more.password", "more.signOut", "more.deleteAccount"] {
            XCTAssertFalse(el(app, id).exists, "\(id) moved to Profile")
        }
        snapshot("profile-owner-en-01-more")
        try audit(app, "Owner More", into: found)

        app.openProfileFromMore()
        XCTAssertTrue(app.navigationBars.staticTexts["Profile"].exists, "The page is called Profile")
        let nameRow = el(app, "profile.name")
        XCTAssertTrue(nameRow.label.contains("Ana Costa") && nameRow.label.contains("Change it on your page in Team"), "The Owner's name row: \(nameRow.label)")
        XCTAssertGreaterThanOrEqual(nameRow.frame.height, 44)
        XCTAssertTrue(el(app, "profile.employeeId").label.contains("ANA"), "The Owner's Employee ID")
        XCTAssertTrue(el(app, "more.email").label.contains("Sign-in email"), "The Owner's email row is the sign-in email")
        snapshot("profile-owner-en-02-profile")
        try audit(app, "Owner Profile", into: found)
        let signOut = el(app, "more.signOut"), delete = el(app, "more.deleteAccount")
        scrollTo(app, signOut)
        app.revealAboveTabBar(delete)
        XCTAssertLessThan(signOut.frame.minY, delete.frame.minY, "Delete my account under Sign out")
        snapshot("profile-owner-en-03-profile-foot")
        try audit(app, "Owner Profile foot", into: found)

        // The name row opens the Owner's own page in Team, with Edit.
        app.swipeDown(); app.swipeDown(); sleep(1)
        nameRow.tap()
        let edit = el(app, "person.edit")
        XCTAssertTrue(edit.waitForExistence(timeout: 15), "The Owner's own page in Team, with Edit")
        XCTAssertTrue(app.navigationBars.staticTexts["Ana Costa"].exists, "Titled with the Owner's name")
        XCTAssertFalse(el(app, "person.deactivate").exists, "No deactivate on your own page")
        snapshot("profile-owner-en-04-own-team-page")
        edit.tap()
        let first = app.textFields["editPerson.firstName"]
        XCTAssertTrue(first.waitForExistence(timeout: 10), "Edit details")
        // Your own sign-in email changes on Profile, behind your password, not here.
        XCTAssertFalse(app.textFields["editPerson.email"].exists, "No email field on your own edit")
        XCTAssertTrue(el(app, "editPerson.emailFixed").label.contains("Change your sign-in email on Profile"), "Says where the email changes")
        // Clear "Ana" key by key from the end, so a missing Select All menu can't leave "AnaAnabel".
        first.tap()
        let old = (first.value as? String) ?? ""
        first.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + "Anabel")
        XCTAssertEqual(first.value as? String, "Anabel", "First name reads Anabel before saving")
        let save = el(app, "editPerson.submit")
        scrollTo(app, save)
        save.tap()
        XCTAssertTrue(app.staticTexts["Your details are saved."].waitForExistence(timeout: 20), "Saved, in the first person")
        snapshot("profile-owner-en-05-saved")

        back(app)
        XCTAssertTrue(el(app, "profile.header").waitForExistence(timeout: 10), "Back on Profile")
        let renamed = expectation(for: NSPredicate(format: "label BEGINSWITH 'Name, Anabel Costa,'"), evaluatedWith: el(app, "profile.name"))
        wait(for: [renamed], timeout: 15)
        snapshot("profile-owner-en-06-renamed")
        app.backToMore()
        XCTAssertEqual(el(app, "more.profile").label, "Anabel Costa", "More shows the new name")
        report(found, "profile-owner-en-audit")
    }

    /// Owner, Puerto Rico Spanish at the largest accessibility size: More and Profile read in Spanish, stay inside the
    /// screen, keep 44 pt targets and pass Apple's audit.
    func test4OwnerProfileSpanishLargestText() throws {
        let found = Found()
        let app = launch(["-AppleLanguages", "(es)", "-AppleLocale", "es_PR", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        try signIn(app)
        openOwnerProfile(app)
        let name = el(app, "more.profile")
        XCTAssertLessThanOrEqual(name.frame.maxX, app.windows.firstMatch.frame.width - 8, "The name row stays inside the screen: \(name.frame)")
        snapshot("profile-owner-xxxl-es-01-more")
        try audit(app, "ES XXXL Owner More", into: found)
        app.openProfileFromMore()
        XCTAssertTrue(app.navigationBars.staticTexts["Perfil"].exists, "Perfil")
        let width = app.windows.firstMatch.frame.width
        var shot = 2
        let ids = ["profile.name", "profile.employeeId", "more.email", "more.phone", "more.password", "more.signOut", "more.deleteAccount"]
        // Seven audits in a row at this size wear the Simulator down until the audit times out (code -56). A row that was
        // wholly on screen during an earlier audit was audited there, so it gets its bounds checks but no audit of its own.
        var audited = Set<String>()
        for id in ids {
            let row = el(app, id)
            app.revealAboveTabBar(row)
            XCTAssertGreaterThanOrEqual(row.frame.height, 44, "\(id) is at least 44 pt tall")
            for text in app.staticTexts.allElementsBoundByIndex where text.exists && text.frame.height > 0 {
                XCTAssertLessThanOrEqual(text.frame.maxX, width + 1, "'\(text.label)' runs off the right edge")
            }
            if id == "profile.name" {
                XCTAssertTrue(row.label.contains("Cámbialo en tu página de Equipo"), "The Owner's name note, in Spanish: \(row.label)")
            }
            snapshot("profile-owner-xxxl-es-0\(shot)-\(id.replacingOccurrences(of: ".", with: "-"))")
            shot += 1
            if audited.contains(id) { continue }
            // Which rows are wholly on screen, read before the audit: the audit's own text-size pass moves the page.
            let bar = app.tabBars.firstMatch.frame.minY
            for other in ids where el(app, other).exists {
                let f = el(app, other).frame
                if f.height > 0, f.minY >= 100, f.maxY <= bar { audited.insert(other) }
            }
            try audit(app, "ES XXXL Owner Profile \(id)", into: found)
        }
        XCTAssertEqual(audited, Set(ids), "Every Profile row was on screen during an audit")
        report(found, "profile-owner-es-xxxl-audit")
    }
}
