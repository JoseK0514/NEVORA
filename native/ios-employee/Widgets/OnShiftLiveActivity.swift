import ActivityKit
import SwiftUI
import WidgetKit
import NevoraEmployeeKit

/// "On shift" (Employee): Lock Screen and Dynamic Island. Timers count on the device, so the server pushes only at
/// clock-in, break start, break end and clock-out. No pay, no punch buttons: punches stay on the Clocker.
struct OnShiftLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: OnShiftAttributes.self) { context in
            OnShiftBanner(location: context.attributes.locationName, state: context.state)
                .activityBackgroundTint(GlanceStyle.teal)
                .activitySystemActionForegroundColor(.white)
                .widgetURL(GlanceLink.time.url)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label { Text(context.attributes.locationName).lineLimit(1) } icon: { GlanceIcon(name: "clock", size: 16) }
                        .font(GlanceStyle.bodyStrong).foregroundStyle(.white)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    OnShiftTimer(state: context.state).font(GlanceStyle.title).foregroundStyle(.white)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    OnShiftDetail(state: context.state).font(GlanceStyle.meta).foregroundStyle(.white.opacity(0.85))
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                GlanceIcon(name: context.state.phase == .onBreak ? "timer" : "clock", size: 16).foregroundStyle(GlanceStyle.glow)
            } compactTrailing: {
                OnShiftTimer(state: context.state).font(.system(size: 14, weight: .semibold)).foregroundStyle(.white).frame(maxWidth: 56)
            } minimal: {
                GlanceIcon(name: "clock", size: 14).foregroundStyle(GlanceStyle.glow)
            }
            .widgetURL(GlanceLink.time.url)
            .keylineTint(GlanceStyle.teal)
        }
    }
}

/// The Lock Screen banner, on the app's hero: the live dot and what is running, the place on its own line (so a long
/// name is never cut behind a prefix), since when, and the timer as the one large figure.
struct OnShiftBanner: View {
    let location: String
    let state: OnShiftState

    var body: some View {
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 3) {
                GlanceEyebrow(live: state.phase != .ended, title: eyebrow)
                Text(verbatim: location).font(GlanceStyle.title).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.85)
                OnShiftDetail(state: state).font(GlanceStyle.meta).foregroundStyle(.white).lineLimit(2)
            }
            Spacer(minLength: 8)
            OnShiftTimer(state: state).font(GlanceStyle.heroTimer).tracking(-1.2).foregroundStyle(.white)
                .lineLimit(1).minimumScaleFactor(0.6).multilineTextAlignment(.trailing)
        }
        .padding(.horizontal, 20).padding(.vertical, 18)
        .background(GlanceHero())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    var eyebrow: LocalizedStringResource {
        switch state.phase {
        case .working: "On shift"
        case .onBreak: "On break"
        case .ended: "Clocked out"
        }
    }

    var spoken: Text {
        let since = state.clockedInAt.formatted(date: .omitted, time: .shortened)
        switch state.phase {
        case .working: return Text("On shift at \(location) since \(since)")
        case .onBreak: return Text("On break at \(location). On shift since \(since)")
        case .ended:
            let end = (state.clockedOutAt ?? state.clockedInAt).formatted(date: .omitted, time: .shortened)
            return Text("Clocked out at \(end) at \(location)")
        }
    }
}

/// The counting timer: time on shift, the break's own time during a break, or the final total once clocked out.
struct OnShiftTimer: View {
    let state: OnShiftState
    var body: some View {
        switch state.phase {
        case .working:
            Text(timerInterval: state.timerInterval, countsDown: false).monospacedDigit()
        case .onBreak:
            if let range = state.breakInterval { Text(timerInterval: range, countsDown: false).monospacedDigit() }
        case .ended:
            Text(Duration.seconds(state.elapsed(at: .now)).formatted(.units(allowed: [.hours, .minutes], width: .narrow)))
        }
    }
}

/// The second line: since when, the break's name, or that the shift outlasted what iOS keeps live.
struct OnShiftDetail: View {
    let state: OnShiftState
    var body: some View {
        let since = state.clockedInAt.formatted(date: .omitted, time: .shortened)
        switch state.phase {
        case .working:
            if state.pastLiveActivityLimit(at: .now) {
                Text("Still on shift since \(since). Open NEVORA for your hours.")
            } else {
                Text("Since \(since)")
            }
        case .onBreak:
            if let name = state.breakName { Text("\(name) · since \(since)") } else { Text("On break · since \(since)") }
        case .ended:
            Text("\(since) – \((state.clockedOutAt ?? state.clockedInAt).formatted(date: .omitted, time: .shortened))")
        }
    }
}
