import SwiftUI
import UIKit
import NevoraEmployeeKit

/// What notifications are for, in the person's role. Said once before iOS asks, and again in More.
private func purpose(owner: Bool) -> Text {
    owner ? Text("NEVORA tells you when someone on your team asks for time off, a swap or cover.")
          : Text("NEVORA tells you when your schedule is published or changes, and when a request gets an answer.")
}

/// The one-time card before iOS's own question (Employee: on Schedule, after the week loads; Owner: on Home). Turn on
/// asks iOS; Not now hides the card for good, and More keeps the control.
struct PushPrompt: View {
    @Environment(PushStore.self) private var push
    @Environment(\.dynamicTypeSize) private var typeSize
    let owner: Bool

    var body: some View {
        if push.showsPrompt {
            VStack(alignment: .leading, spacing: 14) {
                Note(tone: .info, glyph: "notifications",
                     title: owner ? Text("Know when your team needs you") : Text("Know when your schedule changes"),
                     detail: purpose(owner: owner))
                if typeSize.isAccessibilitySize {
                    // The largest sizes: full width under the words, so "notificaciones" never breaks mid-word.
                    VStack(spacing: 10) { turnOn(wide: true); notNow(wide: true) }
                } else {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) { turnOn(wide: false); notNow(wide: false) }
                        VStack(alignment: .leading, spacing: 10) { turnOn(wide: false); notNow(wide: false) }
                    }
                    .padding(.leading, 48)
                }
            }
            .card(padding: 16)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("push.prompt")
            .transition(.inPlace)
        }
    }

    private func turnOn(wide: Bool) -> some View {
        Button { Task { await push.turnOn() } } label: {
            CommandLabel(phase: push.working ? .busy : .idle, tint: NV.Color.teal) { Text("Turn on notifications") }
                .frame(maxWidth: wide ? .infinity : nil)
        }
        .buttonStyle(SurfaceButtonStyle(tint: NV.Color.teal))
        .disabled(push.working)
        .accessibilityIdentifier("push.turnOn")
    }

    private func notNow(wide: Bool) -> some View {
        Button { withAnimation(Motion.arrive) { push.dismissPrompt() } } label: { Text("Not now").frame(maxWidth: wide ? .infinity : nil) }
            .buttonStyle(SurfaceButtonStyle())
            .disabled(push.working)
            .accessibilityIdentifier("push.notNow")
    }
}

/// More › Notifications: whether this iPhone gets NEVORA's notifications, and the one control that changes it.
struct NotificationsView: View {
    @Environment(PushStore.self) private var push
    @Environment(\.openURL) private var openURL
    @Environment(\.dynamicTypeSize) private var typeSize
    let owner: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let notice = push.notice { noticePanel(notice).dropIn() }
                VStack(alignment: .leading, spacing: 16) {
                    status
                    action
                }
                .card(padding: 16)
                Text("The bell on Home keeps all your notifications either way. Signing out turns them off for this iPhone.")
                    .font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Notifications"))
        .navigationBarTitleDisplayMode(typeSize.isAccessibilitySize ? .inline : .large)
        .toolbar(.visible, for: .navigationBar)
        .task { push.dismissNotice(); await push.refresh() }
        .motion(Motion.arrive, value: push.notice)
        .motion(Motion.arrive, value: push.state)
        .feedback(.done, trigger: push.notice) { _, now in now == .turnedOn }
        .feedback(.refused, trigger: push.notice) { _, now in [.noToken, .throttled, .offline, .failed].contains(now) }
        .accessibilityIdentifier("notifications")
    }

    @ViewBuilder private var status: some View {
        switch push.state {
        case .on:
            Note(tone: .success, title: Text("On for this iPhone"), detail: purpose(owner: owner))
        case .blocked:
            Note(tone: .warning, glyph: "notifications", title: Text("Off in iPhone Settings"),
                 detail: Text("To get them, open Settings, tap Notifications, then turn on Allow Notifications."))
        case .off:
            Note(tone: .info, glyph: "notifications", title: Text("Off for this iPhone"), detail: purpose(owner: owner))
        case .checking:
            RowsSkeleton(rows: 1)
        case .unavailable:
            Note(tone: .info, glyph: "notifications", title: Text("Not available yet"),
                 detail: Text("Your workplace can’t send notifications to iPhones yet. The bell on Home has them all."))
        }
    }

    @ViewBuilder private var action: some View {
        switch push.state {
        case .off:
            Button { Task { await push.turnOn() } } label: {
                CommandLabel(phase: push.working ? .busy : .idle) { Text("Turn on notifications") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: push.working))
            .disabled(push.working)
            .accessibilityIdentifier("notifications.turnOn")
            .transition(.inPlace)
        case .on:
            Button { Task { await push.turnOff() } } label: {
                CommandLabel(phase: push.working ? .busy : .idle, tint: NV.Color.ink) { Text("Turn off for this iPhone") }
            }
            .buttonStyle(SecondaryButtonStyle())
            .disabled(push.working)
            .accessibilityIdentifier("notifications.turnOff")
            .transition(.inPlace)
        case .blocked:
            Button {
                if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
            } label: { HStack(spacing: 8) { Text("Open Settings"); Icon("external", size: 16) } }
            .buttonStyle(SecondaryButtonStyle())
            .accessibilityIdentifier("notifications.settings")
            .transition(.inPlace)
        case .checking, .unavailable:
            EmptyView()
        }
    }

    private func noticePanel(_ notice: PushNotice) -> some View {
        switch notice {
        case .turnedOn:
            StatePanel(tone: .success, title: Text("Notifications are on"))
        case .turnedOff:
            StatePanel(tone: .info, icon: "notifications", title: Text("Notifications are off for this iPhone"))
        case .noToken:
            StatePanel(tone: .warning, title: Text("This iPhone couldn’t set up notifications"),
                       message: Text("Try again later. If it keeps happening, email \(AccountSections.supportEmail)."))
        case .throttled:
            StatePanel(tone: .warning, icon: "wait", title: Text("Too many tries"), message: Text("Wait a minute, then try again."))
        case .offline:
            StatePanel(tone: .warning, icon: "offline", title: Text("You’re offline"), message: Text("Check your connection, then try again."))
        case .failed:
            StatePanel(tone: .warning, title: Text("Notifications didn’t change"), message: Text("Try again in a moment."))
        }
    }
}

/// More's row: where notifications stand on this iPhone. Hidden while the workplace can't take registrations.
struct NotificationsRow: View {
    @Environment(PushStore.self) private var push
    let owner: Bool

    var body: some View {
        if push.state != .unavailable && push.state != .checking {
            NavigationLink { NotificationsView(owner: owner) } label: {
                CardRow(leading: { RowGlyph(name: "notifications", tone: push.state == .blocked ? .warning : nil) }, title: Text("Notifications"),
                        detail: detail, trailing: { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) })
            }
            .buttonStyle(RowPressStyle())
            .card(padding: 0)
            .accessibilityIdentifier("more.notifications")
        }
    }

    private var detail: Text {
        switch push.state {
        case .on: Text("On for this iPhone")
        case .blocked: Text("Off in iPhone Settings")
        default: Text("Off for this iPhone")
        }
    }
}
