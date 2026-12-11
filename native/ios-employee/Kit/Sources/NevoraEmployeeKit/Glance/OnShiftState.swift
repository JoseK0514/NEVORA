import Foundation

/// The "On shift" Live Activity's content state, and the open punch in the glance snapshot. The server sends the same
/// shape in its Live Activity pushes, so the wire format is fixed:
///
///     {"phase":"working","clockedInAt":1796642520,"breakSeconds":0}
///     {"phase":"onBreak","clockedInAt":1796642520,"breakSeconds":0,"breakStartedAt":1796656920,"breakName":"Lunch"}
///     {"phase":"ended","clockedInAt":1796642520,"breakSeconds":1800,"clockedOutAt":1796671320}
///
/// Times are Unix seconds. ActivityKit decodes pushes with a plain JSONDecoder, whose default reads a Date as seconds
/// since 2001, so the state carries numbers and exposes Dates. No pay, ever.
public struct OnShiftState: Codable, Hashable, Sendable {
    public enum Phase: String, Codable, Sendable { case working, onBreak, ended }

    public let phase: Phase
    let clockedInAtSeconds: Double
    /// Finished breaks, in seconds. Breaks are shown, never deducted (the same rule as Time).
    public let breakSeconds: Int
    let breakStartedAtSeconds: Double?
    public let breakName: String?
    let clockedOutAtSeconds: Double?

    enum CodingKeys: String, CodingKey {
        case phase, breakSeconds, breakName
        case clockedInAtSeconds = "clockedInAt", breakStartedAtSeconds = "breakStartedAt", clockedOutAtSeconds = "clockedOutAt"
    }

    public init(phase: Phase, clockedInAt: Date, breakSeconds: Int = 0, breakStartedAt: Date? = nil, breakName: String? = nil,
                clockedOutAt: Date? = nil) {
        self.phase = phase
        clockedInAtSeconds = clockedInAt.timeIntervalSince1970
        self.breakSeconds = max(0, breakSeconds)
        breakStartedAtSeconds = phase == .onBreak ? breakStartedAt?.timeIntervalSince1970 : nil
        self.breakName = phase == .onBreak ? breakName : nil
        clockedOutAtSeconds = phase == .ended ? clockedOutAt?.timeIntervalSince1970 : nil
    }

    public var clockedInAt: Date { Date(timeIntervalSince1970: clockedInAtSeconds) }
    public var breakStartedAt: Date? { breakStartedAtSeconds.map(Date.init(timeIntervalSince1970:)) }
    public var clockedOutAt: Date? { clockedOutAtSeconds.map(Date.init(timeIntervalSince1970:)) }

    /// The open punch from Hours now; nil once it has a clock-out.
    public init?(entry: HoursEntry) {
        guard entry.endAt == nil else { return nil }
        let open = entry.breaks.last { $0.endAt == nil }
        let finished = entry.breaks.reduce(0) { total, item in
            guard let end = item.endAt, end > item.startAt else { return total }
            return total + Int(end.timeIntervalSince(item.startAt))
        }
        self.init(phase: open == nil ? .working : .onBreak, clockedInAt: entry.startAt, breakSeconds: finished,
                  breakStartedAt: open?.startAt, breakName: open?.name)
    }

    /// The range a counting timer shows on the device: from clock-in, to clock-out once ended. A running shift uses
    /// `runningLimit` as the far end, so the timer keeps counting without updates.
    public var timerInterval: ClosedRange<Date> {
        clockedInAt...(clockedOutAt ?? clockedInAt.addingTimeInterval(Self.runningLimit))
    }

    /// The break timer's range while on a break.
    public var breakInterval: ClosedRange<Date>? {
        breakStartedAt.map { $0...$0.addingTimeInterval(Self.runningLimit) }
    }

    /// Time on shift at `now`, or the final total once ended. Breaks are included, as on Time.
    public func elapsed(at now: Date) -> TimeInterval {
        max(0, (clockedOutAt ?? now).timeIntervalSince(clockedInAt))
    }

    /// iOS keeps a Live Activity active for up to 8 hours; past that the layout says to open the app for the hours.
    public static let liveActivityLimit: TimeInterval = 8 * 3600
    /// A timer's far end for a shift still running: longer than any shift.
    static let runningLimit: TimeInterval = 24 * 3600

    public func pastLiveActivityLimit(at now: Date) -> Bool {
        phase != .ended && now.timeIntervalSince(clockedInAt) >= Self.liveActivityLimit
    }
}
