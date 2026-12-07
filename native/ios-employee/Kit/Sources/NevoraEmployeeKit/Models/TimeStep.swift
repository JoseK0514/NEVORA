import Foundation

/// The rule behind the time stepper ("Earlier" / "Later") that replaces the wheel at accessibility text sizes.
/// One tap moves one minute, so any minute a timecard needs (left at 4:47) can be reached, as on the wheel. Holding
/// repeats the step, and after about a second each step is 5 minutes. A date moves a day at a time. A step never goes
/// past the allowed range: it stops on the range's edge, and there is no step once the time is on it.
public enum TimeStep {
    /// How long a press is held before each step becomes 5 minutes.
    public static let holdBeforeFaster: TimeInterval = 1

    public static func seconds(dateOnly: Bool, heldFor: TimeInterval) -> TimeInterval {
        if dateOnly { return 86_400 }
        return heldFor >= holdBeforeFaster ? 300 : 60
    }

    /// The time one step from `date` (`direction` below zero is earlier), or nil when it can't move that way.
    public static func next(_ date: Date, direction: Int, in range: ClosedRange<Date>, dateOnly: Bool = false,
                            heldFor: TimeInterval = 0) -> Date? {
        guard direction != 0 else { return nil }
        let moved = date.addingTimeInterval(Double(direction.signum()) * seconds(dateOnly: dateOnly, heldFor: heldFor))
        let clamped = min(max(moved, range.lowerBound), range.upperBound)
        return clamped == date ? nil : clamped
    }
}
