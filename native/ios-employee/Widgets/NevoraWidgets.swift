import SwiftUI
import WidgetKit

/// NEVORA's widget extension (docs/native/phase-3-plan.md, features 2 and 3).
@main
struct NevoraWidgets: WidgetBundle {
    var body: some Widget {
        NextShiftWidget()
        OnNowWidget()
        NeedsYouWidget()
        OnShiftLiveActivity()
    }
}

#if DEBUG
#Preview("Next shift", as: .systemSmall) { NextShiftWidget() } timeline: { GlanceProvider.sample(now: .now) }
#Preview("Next shift, medium", as: .systemMedium) { NextShiftWidget() } timeline: { GlanceProvider.sample(now: .now) }
#Preview("Next shift, Lock Screen", as: .accessoryRectangular) { NextShiftWidget() } timeline: { GlanceProvider.sample(now: .now) }
#Preview("On now", as: .systemMedium) { OnNowWidget() } timeline: { GlanceProvider.sample(now: .now) }
#Preview("Needs you", as: .systemSmall) { NeedsYouWidget() } timeline: { GlanceProvider.sample(now: .now) }
#endif
