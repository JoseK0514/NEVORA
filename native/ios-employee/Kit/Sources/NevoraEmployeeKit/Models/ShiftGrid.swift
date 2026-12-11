import Foundation

// The Owner's Day grid (docs/native/phase-4-plan.md): where each shift sits, and what a drag does to it. Pure maths,
// so every rule here is unit tested. The server still checks and saves every change.

/// A shift's times as minutes from the start of its day. `end` runs past 1440 when the shift ends the next day.
public struct ShiftSpan: Equatable, Sendable, Hashable {
    /// The grid's step, in minutes. A drag lands on it.
    public static let step = 15
    /// The shortest shift a drag makes. The editor still allows shorter ones.
    public static let minimum = 30
    /// The longest: under a full day, because a shift that ends when it starts has no length.
    public static let maximum = 1440 - step
    /// The latest a shift can start: it starts on its own day.
    public static let latestStart = 1440 - step

    public let start: Int
    public let end: Int

    public init(start: Int, end: Int) { self.start = start; self.end = end }

    /// From the web's "HH:mm" values. An end at or before the start is the next day, as on the web.
    public init(startTime: String, endTime: String) {
        let start = Self.minutes(startTime)
        self.init(start: start, end: start + ShiftDraft.minutes(startTime, endTime))
    }

    public var length: Int { end - start }
    /// Ends at or after midnight, so the end belongs to the next day.
    public var endsNextDay: Bool { end >= 1440 }
    public var startTime: String { Self.hhmm(start) }
    public var endTime: String { Self.hhmm(end) }

    /// What a drag changes.
    public enum Handle: Sendable, Hashable { case move, start, end }

    /// The span after dragging `handle` by `delta` minutes: snapped to the step, kept on its day, and kept between the
    /// minimum and maximum length. A move keeps the length. A drag shorter than half a step changes nothing, so a shift
    /// that starts off the step (9:07) only moves when the finger does.
    public func dragged(_ handle: Handle, by delta: Int) -> ShiftSpan {
        guard abs(delta) * 2 >= Self.step else { return self }
        switch handle {
        case .move:
            let start = Self.clamp(Self.snap(start + delta), 0, Self.latestStart)
            return ShiftSpan(start: start, end: start + length)
        case .start:
            let lowest = max(0, end - Self.maximum)
            let highest = min(Self.latestStart, end - Self.minimum)
            let moved = Self.clamp(Self.snap(start + delta), lowest, highest)
            // A shift already shorter than the minimum never moves against the finger.
            return (moved - start).signum() == -delta.signum() ? self : ShiftSpan(start: moved, end: end)
        case .end:
            let moved = Self.clamp(Self.snap(end + delta), start + Self.minimum, start + Self.maximum)
            return (moved - end).signum() == -delta.signum() ? self : ShiftSpan(start: start, end: moved)
        }
    }

    /// The nearest step: 9:07 is 9:00, 9:08 is 9:15.
    public static func snap(_ minutes: Int) -> Int {
        minutes >= 0 ? (minutes + step / 2) / step * step : -snap(-minutes)
    }

    public static func minutes(_ hhmm: String) -> Int {
        let parts = hhmm.prefix(5).split(separator: ":").compactMap { Int($0) }
        return parts.count == 2 ? parts[0] * 60 + parts[1] : 0
    }

    public static func hhmm(_ minutes: Int) -> String {
        let value = ((minutes % 1440) + 1440) % 1440
        return String(format: "%02d:%02d", value / 60, value % 60)
    }

    static func clamp(_ value: Int, _ low: Int, _ high: Int) -> Int { min(max(value, low), high) }
}

/// The Day grid's layout: which hours it shows and which column each shift takes.
public enum DayGrid {
    /// The hours to show: an hour before the first shift to an hour after the last, never less than 8 AM to 6 PM, and
    /// past midnight only as far as a shift runs into the next day.
    public static func hours(for spans: [ShiftSpan]) -> ClosedRange<Int> {
        let first = spans.map(\.start).min().map { $0 / 60 - 1 } ?? 8
        let last = spans.map(\.end).max().map { ($0 + 59) / 60 + 1 } ?? 18
        let from = max(0, min(8, first))
        let to = min(48, max(18, last, from + 1))
        return from...to
    }

    /// Columns for shifts that overlap: each shift takes the first column free at its start. `columns` is how many
    /// columns its group of overlapping shifts needs, so they share the width evenly.
    public struct Place: Equatable, Sendable {
        public let column: Int
        public let columns: Int
        public init(column: Int, columns: Int) { self.column = column; self.columns = columns }
    }

    public static func places(_ spans: [(id: String, span: ShiftSpan)]) -> [String: Place] {
        let ordered = spans.sorted { ($0.span.start, -$0.span.length, $0.id) < ($1.span.start, -$1.span.length, $1.id) }
        var result: [String: Place] = [:]
        var group: [(id: String, column: Int)] = []
        var columnEnds: [Int] = []
        var groupEnd = Int.min
        func close() {
            for item in group { result[item.id] = Place(column: item.column, columns: columnEnds.count) }
            group = []; columnEnds = []
        }
        for item in ordered {
            if item.span.start >= groupEnd { close(); groupEnd = Int.min }
            let column = columnEnds.firstIndex { $0 <= item.span.start } ?? columnEnds.count
            if column == columnEnds.count { columnEnds.append(item.span.end) } else { columnEnds[column] = item.span.end }
            group.append((item.id, column))
            groupEnd = max(groupEnd, item.span.end)
        }
        close()
        return result
    }
}
