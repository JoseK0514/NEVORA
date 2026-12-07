import Foundation
import Testing
@testable import NevoraEmployeeKit

struct PhoneEntryTests {
    /// Types `keys` at the cursor, one at a time, as the field would.
    func type(_ keys: String, into start: String = "") -> String {
        var text = start
        for key in keys {
            let end = (text as NSString).length
            text = PhoneEntry.edit(text, range: NSRange(location: end, length: 0), replacement: String(key)).text
        }
        return text
    }

    func backspace(_ text: String, at location: Int? = nil) -> (text: String, cursor: Int) {
        let end = location ?? (text as NSString).length
        return PhoneEntry.edit(text, range: NSRange(location: end - 1, length: 1), replacement: "")
    }

    @Test func formatsAsThePersonTypes() {
        var steps: [String] = []
        var shown = ""
        for key in "7875550199" { shown = type(String(key), into: shown); steps.append(shown) }
        #expect(steps == ["7", "78", "787", "(787) 5", "(787) 55", "(787) 555", "(787) 555-0", "(787) 555-01", "(787) 555-019", "(787) 555-0199"])
        #expect(type("9", into: "(787) 555-0199") == "(787) 555-0199")
        #expect(type("#*+", into: "(787) 555") == "(787) 555")
    }

    @Test func backspaceOverPunctuationRemovesTheDigitBeforeIt() {
        #expect(backspace("(787) 555-0199").text == "(787) 555-019")
        #expect(backspace("(787) 555-0").text == "(787) 555")
        #expect(backspace("(787) 5").text == "787")
        #expect(backspace("7").text == "")
        // The "-" in "(787) 555-0199" sits at 9: deleting it takes the 5 before it, and the cursor stays there.
        let mid = backspace("(787) 555-0199", at: 10)
        #expect(mid.text == "(787) 550-199")
        #expect(mid.cursor == 8)
    }

    @Test func pastedAndStoredNumbersSettle() {
        #expect(PhoneEntry.format("+1 787-555-0199") == "(787) 555-0199")
        #expect(PhoneEntry.format("787.555.0199") == "(787) 555-0199")
        #expect(PhoneEntry.format("7875550102") == "(787) 555-0102")
        #expect(PhoneEntry.edit("", range: NSRange(location: 0, length: 0), replacement: "+1 (787) 555-0199").text == "(787) 555-0199")
        #expect(PhoneEntry.format("７８７５５５０１９９") == "")
    }
}
