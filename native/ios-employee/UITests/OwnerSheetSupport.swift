import XCTest

extension XCUIApplication {
    /// Closes the sheet in front. A form with typed changes asks before discarding them (Dec 8, 2026); this answers
    /// Discard changes, so a test that edited a field and then closes gets the same result as before.
    /// UI tests run on the main thread; callers here are both isolated and not.
    nonisolated func closeSheet() {
        MainActor.assumeIsolated {
            descendants(matching: .any)["sheet.close"].firstMatch.tap()
            let discard = buttons.matching(NSPredicate(format: "label IN {'Discard changes', 'Descartar cambios'}")).firstMatch
            if discard.waitForExistence(timeout: 1.5) { discard.tap() }
        }
    }
}
