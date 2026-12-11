import SwiftUI
import UIKit
import NevoraEmployeeKit

// Small pieces the Owner's setup screens share (Dec 10, 2026): shift times, staffing, locations and coverage.

/// A time of day in quarter hours, as the web's Shift times picker offers: the system's compact time control with a
/// 15-minute wheel. `minutes` is from midnight. As an end time, midnight reads as the end of the day (1440).
struct QuarterHourPicker: UIViewRepresentable {
    @Binding var minutes: Int
    var end = false
    let label: String
    let identifier: String

    func makeUIView(context: Context) -> UIDatePicker {
        let picker = UIDatePicker()
        picker.datePickerMode = .time
        picker.preferredDatePickerStyle = .compact
        picker.minuteInterval = 15
        picker.timeZone = TimeZone(identifier: "UTC")
        picker.locale = Locale.autoupdatingCurrent
        picker.tintColor = UIColor(NV.Color.teal)
        picker.accessibilityLabel = label
        picker.accessibilityIdentifier = identifier
        picker.addTarget(context.coordinator, action: #selector(Coordinator.changed(_:)), for: .valueChanged)
        picker.setContentHuggingPriority(.required, for: .horizontal)
        picker.setContentCompressionResistancePriority(.required, for: .horizontal)
        return picker
    }

    func updateUIView(_ picker: UIDatePicker, context: Context) {
        context.coordinator.parent = self
        let date = Date(timeIntervalSince1970: TimeInterval((minutes % 1440) * 60))
        if picker.date != date { picker.setDate(date, animated: false) }
        picker.accessibilityLabel = label
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject {
        var parent: QuarterHourPicker
        init(_ parent: QuarterHourPicker) { self.parent = parent }
        @objc func changed(_ picker: UIDatePicker) {
            let raw = (Int(picker.date.timeIntervalSince1970) / 60 % 1440 + 1440) % 1440
            let rounded = (raw + 7) / 15 * 15 % 1440
            parent.minutes = parent.end && rounded == 0 ? 1440 : rounded
        }
    }
}

enum Clock {
    /// "06:00" from minutes after midnight; 1440 is "24:00".
    static func hhmm(_ minutes: Int) -> String { String(format: "%02d:%02d", minutes / 60, minutes % 60) }
    static func minutes(_ hhmm: String) -> Int { ShiftTimeDraft.minutes(hhmm) ?? 0 }
    /// "6:00 AM – 2:30 PM"; an end at midnight reads as midnight, not as the start of the day.
    static func range(_ start: String, _ end: String) -> String {
        let endText = end == "24:00" ? String(localized: "Midnight") : Format.time(end)
        return "\(Format.time(start))\(Format.rangeDash)\(endText)"
    }
}

/// A count from `range` with minus and plus beside the number: 44 pt targets, adjustable for VoiceOver.
struct CountStepper: View {
    let label: Text
    var detail: Text? = nil
    @Binding var value: Int
    let range: ClosedRange<Int>
    let identifier: String
    /// How far one tap moves the value (5 for break minutes, 15 for a full day).
    var step = 1
    /// The value as shown and spoken, such as "15 min" or "7.75 h". Defaults to the number.
    var display: ((Int) -> String)? = nil
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        StepperRow(alwaysStacked: typeSize.isAccessibilitySize) {
            VStack(alignment: .leading, spacing: 2) {
                label.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                if let detail { detail.font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 10) {
                stepButton("minus", by: -1, enabled: value > range.lowerBound)
                // One line ("7.75 h" never breaks between the number and its unit), in a slot as wide as the widest value,
                // so − and + stay put while the value changes.
                ZStack {
                    Text(verbatim: widest).hidden()
                    Text(verbatim: shown).contentTransition(.numericText())
                }
                .font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit().lineLimit(1)
                .frame(minWidth: 44)
                stepButton("plus", by: 1, enabled: value < range.upperBound)
            }
            // The stepper keeps its full width; the label beside it wraps instead (Jose, Dec 10, 2026: "15 min" ran under
            // the + button).
            .fixedSize()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(label)
            .accessibilityValue(Text(verbatim: shown))
            .accessibilityAdjustableAction { direction in
                switch direction {
                case .increment: value = min(range.upperBound, value + step)
                case .decrement: value = max(range.lowerBound, value - step)
                @unknown default: break
                }
            }
            .accessibilityIdentifier(identifier)
        }
        .sensoryFeedback(.selection, trigger: value)
    }

    private var shown: String { display?(value) ?? "\(value)" }
    private var widest: String {
        [range.lowerBound, range.upperBound, value].map { display?($0) ?? "\($0)" }.max { $0.count < $1.count } ?? shown
    }

    private func stepButton(_ icon: String, by delta: Int, enabled: Bool) -> some View {
        Button { withMotion(Motion.swap) { value = min(range.upperBound, max(range.lowerBound, value + delta * step)) } } label: {
            // 20 pt wide inside the style's 18 pt sides: a 56 × 44 target that leaves the label its width.
            Icon(icon, size: 16).frame(width: 20, height: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(SurfaceButtonStyle(compact: true, tint: NV.Color.teal))
        .disabled(!enabled)
        .accessibilityIdentifier("\(identifier).\(delta > 0 ? "more" : "fewer")")
    }
}

/// A stepper's row: the label, then − value + at its full width on the right. When the label wouldn't fit on one line
/// beside it and would have under 120 pt to wrap in (a small iPhone, large text), or at accessibility sizes, the stepper
/// goes under the label instead, so neither the label breaks into slivers nor the value runs under a button.
private struct StepperRow: Layout {
    var alwaysStacked: Bool
    private let gap: CGFloat = 12, rowGap: CGFloat = 10, labelMinimum: CGFloat = 120

    private func plan(_ width: CGFloat?, _ subviews: Subviews) -> (stacked: Bool, label: CGSize, stepper: CGSize) {
        let stepper = subviews[1].sizeThatFits(.unspecified)
        guard let width, width.isFinite else {
            let label = subviews[0].sizeThatFits(.unspecified)
            return (alwaysStacked, label, stepper)
        }
        let room = width - stepper.width - gap
        // Side by side when the label fits on one line in the room left ("Length"), or still has 120 pt to wrap in.
        let labelOneLine = subviews[0].sizeThatFits(.unspecified).width
        if !alwaysStacked && room >= min(labelOneLine, labelMinimum) {
            return (false, subviews[0].sizeThatFits(.init(width: room, height: nil)), stepper)
        }
        return (true, subviews[0].sizeThatFits(.init(width: width, height: nil)), stepper)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count == 2 else { return .zero }
        let p = plan(proposal.width, subviews)
        if p.stacked { return CGSize(width: proposal.width ?? max(p.label.width, p.stepper.width), height: p.label.height + rowGap + p.stepper.height) }
        return CGSize(width: proposal.width ?? p.label.width + gap + p.stepper.width, height: max(p.label.height, p.stepper.height))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { return }
        let p = plan(bounds.width, subviews)
        if p.stacked {
            subviews[0].place(at: CGPoint(x: bounds.minX, y: bounds.minY), proposal: .init(width: bounds.width, height: p.label.height))
            subviews[1].place(at: CGPoint(x: bounds.minX, y: bounds.minY + p.label.height + rowGap), proposal: .init(p.stepper))
        } else {
            subviews[0].place(at: CGPoint(x: bounds.minX, y: bounds.midY), anchor: .leading,
                              proposal: .init(width: bounds.width - p.stepper.width - gap, height: p.label.height))
            subviews[1].place(at: CGPoint(x: bounds.maxX, y: bounds.midY), anchor: .trailing, proposal: .init(p.stepper))
        }
    }
}

/// The days of the week, Monday first, each a 44 pt row with a check box. Server day numbers: 0 is Sunday.
struct DayChecklist: View {
    @Binding var days: Set<Int>
    let identifier: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 16) {
                Text("Days").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                quick(Text("Every day"), [0, 1, 2, 3, 4, 5, 6], id: "all")
                quick(Text("Mon to Fri"), [1, 2, 3, 4, 5], id: "weekdays")
            }
            .padding(.bottom, 4)
            ForEach(ShiftTimeDraft.mondayFirst, id: \.self) { day in
                let on = days.contains(day)
                Button { withMotion(Motion.swap) { if on { days.remove(day) } else { days.insert(day) } } } label: {
                    HStack(spacing: 12) {
                        CheckBox(checked: on)
                        Text(verbatim: Format.dayName(day)).font(NV.Font.body).foregroundStyle(NV.Color.ink)
                        Spacer(minLength: 0)
                    }
                    .frame(minHeight: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .accessibilityLabel(Text(verbatim: Format.dayName(day)))
                .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
                .accessibilityIdentifier("\(identifier).\(day)")
            }
        }
        .sensoryFeedback(.selection, trigger: days)
    }

    private func quick(_ title: Text, _ set: Set<Int>, id: String) -> some View {
        Button { withMotion(Motion.swap) { days = set } } label: {
            title.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal).fixedSize(horizontal: false, vertical: true)
                .frame(minHeight: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .accessibilityIdentifier("\(identifier).\(id)")
    }
}

enum DayText {
    /// "Mon to Fri", "Every day", "Mon, Wed, Fri": runs of three or more days read as a range, Monday first.
    static func summary(_ days: [Int]) -> String {
        let ordered = ShiftTimeDraft.mondayFirst.filter(days.contains)
        if ordered.count == 7 { return String(localized: "Every day") }
        let short: (Int) -> String = { Format.dayName($0).prefix(3).capitalized(with: Format.locale) }
        var parts: [String] = []
        var i = 0
        while i < ordered.count {
            var j = i
            while j + 1 < ordered.count, ShiftTimeDraft.mondayFirst.firstIndex(of: ordered[j + 1])! == ShiftTimeDraft.mondayFirst.firstIndex(of: ordered[j])! + 1 { j += 1 }
            if j - i >= 2 { parts.append(String(localized: "\(short(ordered[i])) to \(short(ordered[j]))")) }
            else { for k in i...j { parts.append(short(ordered[k])) } }
            i = j + 1
        }
        return parts.joined(separator: ", ")
    }
}

/// A row in a setup list: a glyph, a title and what it holds, and a chevron. Opens its destination.
struct SetupLinkRow<Destination: View>: View {
    let icon: String
    let title: Text
    let detail: Text?
    let identifier: String
    @ViewBuilder var destination: () -> Destination

    var body: some View {
        NavigationLink { destination() } label: {
            CardRow(leading: { RowGlyph(name: icon) }, title: title, detail: detail) {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            }
        }
        .buttonStyle(RowPressStyle())
        .accessibilityIdentifier(identifier)
    }
}
