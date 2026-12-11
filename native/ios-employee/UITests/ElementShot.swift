import XCTest

extension XCTestCase {
    /// A screenshot of one element only, for before-and-after evidence that must not show the rest of the screen (a
    /// setup link or code, say). Kept with the test's other attachments.
    func elementShot(_ element: XCUIElement, _ name: String) {
        guard element.exists else { return }
        let attachment = XCTAttachment(screenshot: element.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
