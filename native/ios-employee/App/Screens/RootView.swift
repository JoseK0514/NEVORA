import SwiftUI
import NevoraEmployeeKit

struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            switch app.phase {
            case .launching:
                LaunchView()
            case .signedOut(let reason):
                SignInView(reason: reason)
                    .transition(.opacity)
            case .signedIn(let me):
                MainTabs(me: me)
                    .id(me.employee.id)
                    .transition(.opacity)
            case .unreachable:
                UnreachableView()
            }
            // App-switcher privacy: schedule and request details are covered while the app is not active.
            if scenePhase != .active, app.me != nil {
                LaunchView().transition(.opacity)
            }
        }
        .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: phaseKey)
    }

    private var phaseKey: String {
        switch app.phase {
        case .launching: "launching"
        case .signedOut: "signedOut"
        case .signedIn(let me): "in-\(me.employee.id)"
        case .unreachable: "unreachable"
        }
    }
}

struct LaunchView: View {
    var body: some View {
        ZStack {
            NV.Color.band.ignoresSafeArea()
            Text(verbatim: "NEVORA")
                .font(.custom("Inter", size: 28).weight(.bold))
                .tracking(4)
                .foregroundStyle(.white)
                .accessibilityLabel(Text(verbatim: "NEVORA"))
        }
    }
}

struct UnreachableView: View {
    @Environment(AppModel.self) private var app
    @State private var retrying = false

    var body: some View {
        VStack(spacing: 16) {
            IconBadge(name: "offline", tint: NV.Color.amber, fill: NV.Color.amber50)
            Text("Can’t reach NEVORA").font(NV.Font.title).foregroundStyle(NV.Color.ink)
            Text("Check your connection. You’re still signed in.")
                .font(NV.Font.body).foregroundStyle(NV.Color.ink2).multilineTextAlignment(.center)
            Button {
                retrying = true
                Task { await app.confirm(); retrying = false }
            } label: {
                if retrying { ProgressView().tint(.white) } else { Text("Try again") }
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(retrying)
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NV.Color.canvas)
    }
}
