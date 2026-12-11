import SwiftUI

// Owner-local layouts that replace ViewThatFits around text. Text is never shrunk or cut: each layout measures the
// views' natural widths and either keeps them on one line or stacks them.

/// Buttons side by side in equal widths when every label fits its share on one line; otherwise one above the other,
/// each full width.
struct PairOrStack: Layout {
    var spacing: CGFloat = 10

    private func inline(_ subviews: Subviews, width: CGFloat?) -> Bool {
        guard subviews.count > 1, let width else { return true }
        let share = (width - spacing * CGFloat(subviews.count - 1)) / CGFloat(subviews.count)
        return subviews.allSatisfy { $0.sizeThatFits(.unspecified).width <= share }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard !subviews.isEmpty else { return .zero }
        let width = proposal.width
        if inline(subviews, width: width) {
            let count = CGFloat(subviews.count)
            let share = width.map { ($0 - spacing * (count - 1)) / count }
            let heights = subviews.map { $0.sizeThatFits(ProposedViewSize(width: share, height: nil)).height }
            let natural = subviews.reduce(0) { $0 + $1.sizeThatFits(.unspecified).width } + spacing * (count - 1)
            return CGSize(width: width ?? natural, height: heights.max() ?? 0)
        }
        let column = ProposedViewSize(width: width, height: nil)
        let sizes = subviews.map { $0.sizeThatFits(column) }
        return CGSize(width: width ?? sizes.map(\.width).max() ?? 0,
                      height: sizes.reduce(0) { $0 + $1.height } + spacing * CGFloat(sizes.count - 1))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard !subviews.isEmpty else { return }
        if inline(subviews, width: bounds.width) {
            let count = CGFloat(subviews.count)
            let share = (bounds.width - spacing * (count - 1)) / count
            for (i, view) in subviews.enumerated() {
                view.place(at: CGPoint(x: bounds.minX + CGFloat(i) * (share + spacing), y: bounds.minY),
                           proposal: ProposedViewSize(width: share, height: bounds.height))
            }
        } else {
            let column = ProposedViewSize(width: bounds.width, height: nil)
            var y = bounds.minY
            for view in subviews {
                let size = view.sizeThatFits(column)
                view.place(at: CGPoint(x: bounds.minX, y: y), proposal: column)
                y += size.height + spacing
            }
        }
    }
}

/// Views left to right at their natural width, wrapping onto the next line when the line is full. A view wider than the
/// line gets the whole line and wraps its own text. Centred lines when `centered`.
struct FlowRow: Layout {
    var spacing: CGFloat = 8
    var lineGap: CGFloat = 4
    var centered = false

    private struct Line { var items: [(index: Int, size: CGSize)] = []; var width: CGFloat = 0; var height: CGFloat = 0 }

    private func lines(_ subviews: Subviews, width: CGFloat?) -> [Line] {
        var all: [Line] = [], line = Line()
        for (i, view) in subviews.enumerated() {
            var size = view.sizeThatFits(.unspecified)
            if let width, size.width > width { size = view.sizeThatFits(ProposedViewSize(width: width, height: nil)); size.width = width }
            let needed = line.items.isEmpty ? size.width : line.width + spacing + size.width
            if let width, needed > width, !line.items.isEmpty {
                all.append(line); line = Line()
            }
            line.width = line.items.isEmpty ? size.width : line.width + spacing + size.width
            line.height = max(line.height, size.height)
            line.items.append((i, size))
        }
        if !line.items.isEmpty { all.append(line) }
        return all
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let all = lines(subviews, width: proposal.width)
        guard !all.isEmpty else { return .zero }
        return CGSize(width: proposal.width ?? all.map(\.width).max() ?? 0,
                      height: all.reduce(0) { $0 + $1.height } + lineGap * CGFloat(all.count - 1))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for line in lines(subviews, width: bounds.width) {
            var x = centered ? bounds.minX + (bounds.width - line.width) / 2 : bounds.minX
            for item in line.items {
                subviews[item.index].place(at: CGPoint(x: x, y: y + (line.height - item.size.height) / 2),
                                           proposal: ProposedViewSize(width: item.size.width, height: item.size.height))
                x += item.size.width + spacing
            }
            y += line.height + lineGap
        }
    }
}

// MARK: Unsaved changes

extension EnvironmentValues {
    /// While a sheet's command is still sending: its Close mark is off, so the answer isn't lost (independent review,
    /// Dec 9, 2026). Set by `discardGuard`'s `busy`.
    @Entry var sheetCloseHeld = false
}

extension View {
    /// A form sheet with typed changes: swipe-down is off, and Close (which sets `asking`) asks before throwing the
    /// changes away. While `busy` (a command still sending) neither swipe-down nor Close ends the sheet.
    func discardGuard(dirty: Bool, busy: Bool = false, asking: Binding<Bool>, discard: @escaping () -> Void) -> some View {
        self
            .environment(\.sheetCloseHeld, busy)
            .interactiveDismissDisabled(dirty || busy)
            .confirmation("Discard your changes?", isPresented: asking) {
                Button("Discard changes", role: .destructive, action: discard)
                Button("Keep editing", role: .cancel) {}
            } message: {
                Text("What you entered here won’t be saved.")
            }
    }
}

extension View {
    /// The Owner week card's surface on the band: a darker well where the hero glass is lighter. The glass's white fill
    /// lifted the band under the white day numbers below 4.5:1 once the card scrolled into the band's lighter top; a dark
    /// tint keeps them readable at every size and in every light. Same edge as the glass.
    func weekWell<S: InsettableShape>(_ shape: S) -> some View {
        background(shape.fill(Color.black.opacity(0.16)))
            .overlay(shape.strokeBorder(Color.white.opacity(0.16), lineWidth: 1))
    }
}
