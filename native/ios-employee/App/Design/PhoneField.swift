import SwiftUI
import UIKit
import NevoraEmployeeKit

/// The phone number field, formatted as the person types: "(787) 555-0199" (Jose, Dec 6, 2026). It formats each keystroke
/// before it lands, in UIKit's own text delegate, so fast typing and pasting can't leave a half-formatted number and the
/// cursor stays where the person is editing. Inter at the body size, scaled with Dynamic Type, like the other fields.
struct PhoneField: UIViewRepresentable {
    @Binding var text: String
    /// Asks for the keyboard when it turns true; the field reports its own focus back through `focused`.
    let wantsFocus: Bool
    let label: String
    let identifier: String
    var focused: (Bool) -> Void = { _ in }

    func makeUIView(context: Context) -> UITextField {
        let field = UITextField()
        field.delegate = context.coordinator
        field.keyboardType = .phonePad
        field.textContentType = .telephoneNumber
        let inter = UIFont(name: "Inter", size: 15.5) ?? .systemFont(ofSize: 15.5)
        field.font = UIFontMetrics(forTextStyle: .body).scaledFont(for: inter)
        field.adjustsFontForContentSizeCategory = true
        field.textColor = UIColor(NV.Color.ink)
        field.tintColor = UIColor(NV.Color.teal)
        field.accessibilityLabel = label
        field.accessibilityIdentifier = identifier
        field.setContentHuggingPriority(.defaultLow, for: .horizontal)
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        field.text = text
        return field
    }

    func updateUIView(_ field: UITextField, context: Context) {
        context.coordinator.parent = self
        // A redraw can arrive with a value the field itself sent a few keystrokes ago; only a value the screen set (a
        // load, a save, Load latest) replaces what's in the field.
        let coordinator = context.coordinator
        if field.text == text { coordinator.sent.removeAll() }
        else if !coordinator.sent.contains(text) { field.text = text; coordinator.sent.removeAll() }
        if wantsFocus, !context.coordinator.asked, !field.isFirstResponder {
            context.coordinator.asked = true
            DispatchQueue.main.async { field.becomeFirstResponder() }
        } else if !wantsFocus {
            context.coordinator.asked = false
        }
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextField, context: Context) -> CGSize? {
        CGSize(width: proposal.width ?? uiView.intrinsicContentSize.width, height: uiView.intrinsicContentSize.height)
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UITextFieldDelegate {
        var parent: PhoneField
        var asked = false
        /// Values sent to the screen since a redraw last matched the field.
        var sent: [String] = []
        init(_ parent: PhoneField) { self.parent = parent }

        func textField(_ field: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String) -> Bool {
            let edit = PhoneEntry.edit(field.text ?? "", range: range, replacement: string)
            field.text = edit.text
            if let position = field.position(from: field.beginningOfDocument, offset: edit.cursor) {
                field.selectedTextRange = field.textRange(from: position, to: position)
            }
            sent.append(edit.text)
            parent.text = edit.text
            return false
        }

        func textFieldDidBeginEditing(_ field: UITextField) { parent.focused(true) }
        func textFieldDidEndEditing(_ field: UITextField) { parent.focused(false) }
    }
}
