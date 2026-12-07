import ActivityKit
import NevoraEmployeeKit

/// The "On shift" Live Activity (docs/native/phase-3-plan.md, feature 3). The server starts it with a push-to-start push
/// when the Clocker records the clock-in, naming this type in `attributes-type`, and updates it on breaks and clock-out.
/// Compiled into the app (token reporting) and the widget extension (the layouts).
struct OnShiftAttributes: ActivityAttributes {
    typealias ContentState = OnShiftState

    /// The location's name as the Clocker shows it. No address, no coordinates.
    let locationName: String
    /// The time entry the activity follows, so a late update for an older punch is ignored.
    let entryId: String
}
