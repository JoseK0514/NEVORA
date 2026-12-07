import SwiftUI
import NevoraEmployeeKit

/// Started / Ended in a request (Jose, Dec 7: no grey system pills). Each time is one full-width row: the label, then the
/// time in teal with a chevron. A tap opens a time wheel under the row; only one row is open at a time. "Change day" in
/// the open area adds the day to the wheel, for a shift that crosses midnight. The time shows alone when it's on the
/// recorded day, otherwise with its day ("Thu, Dec 10 · 11:30 PM"), never the year. Times are in the company's zone.
struct TimeRow: View {
    let label: LocalizedStringKey
    @Binding var date: Date
    let range: ClosedRange<Date>
    /// The business day the request is about ("2026-12-11"), in the company's zone.
    let day: String
    let timeZone: String
    let id: String
    @Binding var open: String?
    /// A day without a time (Adjust's "Counts from"): the day shows as "Thu, Dec 10" and the wheel picks days.
    var dateOnly = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var withDay = false

    private var isOpen: Bool { open == id }
    private var value: String {
        if dateOnly { return Format.instantDayLong(date, timeZone: timeZone) }
        let clock = Format.clock(date, timeZone: timeZone)
        return Format.instantISODay(date, timeZone: timeZone) == day ? clock : "\(Format.instantDayLong(date, timeZone: timeZone)) · \(clock)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { withMotion(Motion.arrive) { open = isOpen ? nil : id } } label: { row }
                .buttonStyle(RowPressStyle())
                .accessibilityLabel(Text(label))
                .accessibilityValue(Text(verbatim: value))
                .accessibilityHint(isOpen ? (dateOnly ? Text("Closes the date picker") : Text("Closes the time picker"))
                                          : (dateOnly ? Text("Opens the date picker") : Text("Opens the time picker")))
                .accessibilityIdentifier(id)
            if isOpen && typeSize.isAccessibilitySize {
                stepper.transition(.opacity)
            } else if isOpen {
                VStack(alignment: .trailing, spacing: 0) {
                    DatePicker(selection: $date, in: range, displayedComponents: dateOnly ? [.date] : withDay ? [.date, .hourAndMinute] : [.hourAndMinute]) { Text(label) }
                        .datePickerStyle(.wheel)
                        .labelsHidden()
                        .frame(maxWidth: .infinity)
                        .accessibilityIdentifier("\(id).wheel")
                    if !withDay && !dateOnly {
                        Button { withMotion(Motion.swap) { withDay = true } } label: {
                            Text("Change day").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                                .padding(.horizontal, 4).frame(minHeight: NV.target).contentShape(Rectangle())
                        }
                        .buttonStyle(PressableStyle())
                        .accessibilityHint(Text("For a shift that crosses midnight"))
                        .accessibilityIdentifier("\(id).day")
                    }
                }
                .transition(.opacity)
            }
        }
        .onChange(of: isOpen) { _, now in if !now { withDay = false } }
    }

    /// At accessibility text sizes the system wheel's numbers don't grow, so the open area is a stepper instead: the
    /// time in scaled text, then Earlier and Later in 15-minute steps (a day at a time for a date). VoiceOver can also
    /// swipe up or down on the time. Stepping past midnight moves the day, so Change day isn't needed here.
    private var stepper: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: value).font(NV.Font.figure).foregroundStyle(NV.Color.ink).monospacedDigit()
                .fixedSize(horizontal: false, vertical: true)
                .contentTransition(.numericText())
                .accessibilityLabel(Text(label))
                .accessibilityValue(Text(verbatim: value))
                .accessibilityAdjustableAction { direction in
                    switch direction {
                    case .increment: step(1)
                    case .decrement: step(-1)
                    @unknown default: break
                    }
                }
                .accessibilityIdentifier("\(id).value")
            stepButton(-1)
            stepButton(1)
        }
        .padding(.bottom, 8)
    }

    private func stepButton(_ direction: Int) -> some View {
        let earlier = direction < 0
        let next = moved(direction)
        return Button { step(direction) } label: {
            HStack(spacing: 8) {
                Icon(earlier ? "caretLeft" : "caretRight", size: 16)
                Text(earlier ? "Earlier" : "Later").fixedSize(horizontal: false, vertical: true)
            }
            .font(NV.Font.bodySmallStrong).foregroundStyle(next == nil ? NV.Color.grey : NV.Color.teal)
            .frame(maxWidth: .infinity, minHeight: NV.target, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle())
        .disabled(next == nil)
        .accessibilityLabel(dateOnly ? (earlier ? Text("1 day earlier") : Text("1 day later"))
                                     : (earlier ? Text("15 minutes earlier") : Text("15 minutes later")))
        .accessibilityIdentifier("\(id).\(earlier ? "earlier" : "later")")
    }

    /// The time one step away, or nil past the allowed range.
    private func moved(_ direction: Int) -> Date? {
        let next = date.addingTimeInterval(Double(direction) * (dateOnly ? 86_400 : 900))
        return range.contains(next) ? next : nil
    }

    private func step(_ direction: Int) {
        guard let next = moved(direction) else { return }
        withMotion(Motion.settle) { date = next }
    }

    private var row: some View {
        HStack(alignment: .center, spacing: 10) {
            (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 12))) {
                Text(label).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                    .fixedSize(horizontal: false, vertical: true)
                if !typeSize.isAccessibilitySize { Spacer(minLength: 8) }
                Text(verbatim: value).font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal).monospacedDigit()
                    .multilineTextAlignment(typeSize.isAccessibilitySize ? .leading : .trailing)
                    .fixedSize(horizontal: false, vertical: true)
                    .contentTransition(.numericText())
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron)
                .rotationEffect(.degrees(isOpen ? 180 : 0))
        }
        .padding(.vertical, 10)
        .frame(minHeight: NV.target)
        .contentShape(Rectangle())
    }
}
