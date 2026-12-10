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
        let stacked = typeSize.isAccessibilitySize
        (stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(spacing: 12))) {
            VStack(alignment: .leading, spacing: 2) {
                label.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                if let detail { detail.font(NV.Font.meta).foregroundStyle(NV.Color.grey).fixedSize(horizontal: false, vertical: true) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .layoutPriority(1)
            HStack(spacing: 6) {
                stepButton("minus", by: -1, enabled: value > range.lowerBound)
                Text(verbatim: shown).font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
                    .contentTransition(.numericText()).frame(minWidth: 44)
                stepButton("plus", by: 1, enabled: value < range.upperBound)
            }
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
