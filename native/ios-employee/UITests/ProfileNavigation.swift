import XCTest

extension XCUIApplication {
    /// Opens Profile from More by tapping the name at the top (Jose, Dec 9, 2026). Profile holds the details, Change
    /// password, Face ID, Sign out and Delete my account; More keeps the rest. More must be the tab on screen. Returns
    /// at once when Profile is already open.
    @discardableResult
    func openProfileFromMore(file: StaticString = #filePath, line: UInt = #line) -> Bool {
        let page = descendants(matching: .any).matching(identifier: "profile.header").firstMatch
        if page.exists { return true }
        let name = descendants(matching: .any).matching(identifier: "more.profile").firstMatch
        guard name.waitForExistence(timeout: 15) else {
            XCTFail("More's name row is on screen", file: file, line: line)
            return false
        }
        // The name sits at the top of More: drag back up in the left margin, outside every card, if the page moved.
        let window = windows.firstMatch
        for _ in 0..<5 where !name.isHittable {
            window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: 0.3))
                .press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: 0.75)))
            usleep(500_000)
        }
        name.tap()
        let opened = page.waitForExistence(timeout: 10)
        XCTAssertTrue(opened, "Profile opened from the name on More", file: file, line: line)
        if opened { sleep(1) }
        return opened
    }

    /// Back from Profile to More with the navigation bar's back button.
    func backToMore(file: StaticString = #filePath, line: UInt = #line) {
        let back = navigationBars.firstMatch.buttons.element(boundBy: 0)
        XCTAssertTrue(back.waitForExistence(timeout: 5), "Profile's back button", file: file, line: line)
        back.tap()
        XCTAssertTrue(descendants(matching: .any).matching(identifier: "more.profile").firstMatch.waitForExistence(timeout: 10),
                      "Back on More", file: file, line: line)
        sleep(1)
    }

    /// Drags the page up in the left margin until `element` sits fully above the tab bar (a row under the bar's material
    /// reports itself hittable, so hittable alone doesn't prove a person sees it), and asserts it does.
    func revealAboveTabBar(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        let window = windows.firstMatch
        let bar = tabBars.firstMatch
        let limit = { bar.exists && bar.isHittable ? bar.frame.minY : window.frame.maxY }
        for _ in 0..<10 where !(element.exists && element.frame.maxY <= limit() && element.frame.minY >= 100) {
            let up = !element.exists || element.frame.maxY > limit()
            window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: up ? 0.7 : 0.3))
                .press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.015, dy: up ? 0.35 : 0.65)))
            usleep(700_000)
        }
        XCTAssertTrue(element.exists && element.frame.maxY <= limit(), "\(element.identifier) sits above the tab bar: \(element.frame), bar at \(limit())",
                      file: file, line: line)
    }
}
