import SwiftUI
import UIKit

/// Keeps the field being typed in clear of what sits over a sheet's scrolling form: the keyboard, the pinned action
/// (Send, Save) and the fade above it. SwiftUI's own keyboard scrolling can leave a multi-line field (axis: .vertical)
/// behind the pinned bar, so someone types without seeing the words (Time, Ask to change these times, Dec 9, 2026).
///
/// Placed in a ScrollView's content. When the keyboard shows, a field gets focus, or its text changes, it scrolls that scroll
/// view just enough to bring the field's bottom above the covered area, never past the field's top. When the next field
/// sits right below, its first line comes up too, so it can be tapped without scrolling first: on an iPhone SE the
/// Message field of Write an update hid behind Send while the title was typed (release audit, Dec 12, 2026).
struct KeepFocusedFieldVisible: UIViewRepresentable {
    /// Room kept between the field and the covered area: the pinned bar's fade, plus a little air.
    var clearance: CGFloat
    /// Scrolls the content to this offset from its top, through the ScrollView's scroll position.
    var scrollTo: (CGFloat) -> Void

    func makeUIView(context: Context) -> Probe {
        let probe = Probe()
        probe.clearance = clearance
        probe.scrollTo = scrollTo
        probe.isUserInteractionEnabled = false
        probe.isAccessibilityElement = false
        probe.accessibilityElementsHidden = true
        return probe
    }

    func updateUIView(_ probe: Probe, context: Context) { probe.clearance = clearance; probe.scrollTo = scrollTo }

    final class Probe: UIView {
        var clearance: CGFloat = 0
        var scrollTo: (CGFloat) -> Void = { _ in }
        private var observers: [NSObjectProtocol] = []

        override func didMoveToWindow() {
            super.didMoveToWindow()
            observers.forEach { NotificationCenter.default.removeObserver($0) }
            observers = []
            guard window != nil else { return }
            // The keyboard opening, moving to another field while it's up, and typing (a multi-line field grows).
            let names = [UIResponder.keyboardDidShowNotification, UITextField.textDidBeginEditingNotification,
                         UITextView.textDidBeginEditingNotification, UITextView.textDidChangeNotification,
                         UITextField.textDidChangeNotification]
            for name in names {
                observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                    MainActor.assumeIsolated { self?.reveal() }
                })
            }
        }

        private func reveal() {
            guard let scroll = sequence(first: superview, next: { $0?.superview }).lazy.compactMap({ $0 as? UIScrollView }).first,
                  let field = Self.firstResponder(in: scroll) else { return }
            let rect = field.convert(field.bounds, to: scroll)
            let insets = scroll.adjustedContentInset
            let offset = scroll.contentOffset.y
            // The part of the content that shows: under the top inset, above the keyboard and the pinned bar.
            let visibleBottom = offset + scroll.bounds.height - insets.bottom - clearance
            // The next field, when it follows within a label's reach: its first line (up to 52 pt) comes up as well.
            var wanted = rect.maxY
            if let next = Self.fields(in: scroll).map({ $0.convert($0.bounds, to: scroll) })
                .filter({ $0.minY >= rect.maxY - 1 }).min(by: { $0.minY < $1.minY }), next.minY - rect.maxY < 80 {
                wanted = next.minY + min(next.height, 52)
            }
            guard wanted > visibleBottom else { return }
            var target = offset + (wanted - visibleBottom)
            target = min(target, rect.minY - insets.top - 8) // The field being typed in keeps its first line in view.
            let maxOffset = max(scroll.contentSize.height + insets.bottom - scroll.bounds.height, -insets.top)
            target = min(max(target, -insets.top), maxOffset)
            guard target > offset + 0.5 else { return }
            // Through SwiftUI's own scroll position: it owns the offset and puts back one set behind its back (Dec 9, 2026).
            scrollTo(target)
        }

        /// The text fields and text views that can take typing and show, in any order. Only read for where the next
        /// one sits; focus never moves.
        private static func fields(in view: UIView) -> [UIView] {
            view.subviews.flatMap { sub -> [UIView] in
                guard !sub.isHidden, sub.alpha > 0.01, sub.bounds.width > 0, sub.bounds.height > 0 else { return [] }
                let editable = (sub as? UITextField)?.isEnabled ?? (sub as? UITextView)?.isEditable ?? false
                return (editable && sub.isUserInteractionEnabled ? [sub] : []) + fields(in: sub)
            }
        }

        private static func firstResponder(in view: UIView) -> UIView? {
            if view.isFirstResponder { return view }
            for sub in view.subviews { if let found = firstResponder(in: sub) { return found } }
            return nil
        }
    }
}
