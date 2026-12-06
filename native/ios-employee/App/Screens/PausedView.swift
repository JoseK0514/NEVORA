import SwiftUI
import NevoraEmployeeKit

/// The company's workspace is paused: the free trial ended, a payment failed, or the plan was cancelled. The server
/// keeps every record and refuses everyday work; this screen says what happened and what to do. Owners choose a plan
/// right here; Employees are told to ask their Owner. Both keep Help, the policies, Delete my account and Sign out.
struct PausedView: View {
    let access: WorkspaceAccess
    let workspace: String
    let employeeId: String
    let owner: Bool
    @Environment(AppModel.self) private var app

    var body: some View {
        HeroScreen(refresh: { await app.confirm() }) {
            HeroTopBar()
            HeroTitle(eyebrow: Text(verbatim: workspace), title: Text("NEVORA is paused"))
                .padding(.top, 10)
        } content: {
            StatePanel(tone: .info, icon: owner ? "lock" : "info", title: headline, message: detail,
                       actionTitle: "Check again") { await app.confirm() }
                .accessibilityIdentifier("paused.note")
            if owner { PlanContent() }
            AccountSections(employeeId: employeeId)
        }
        .accessibilityIdentifier("paused")
    }

    private var headline: Text {
        guard owner else { return Text("Your workplace needs to renew its plan") }
        switch access.reason {
        case "trial_ended": return Text("Your free trial ended")
        case "payment_failed": return Text("Your last payment didn’t go through")
        case "subscription_canceled": return Text("Your plan was cancelled")
        case "employee_limit_exceeded": return Text("Your team is larger than your plan")
        default: return Text("NEVORA is paused for your company")
        }
    }

    private var detail: Text {
        guard owner else { return Text("Ask your Owner to renew. Your records are kept, and you can still manage your account here.") }
        switch access.reason {
        case "trial_ended":
            if let ended = access.trialEndsAt?.formatted(.dateTime.month(.wide).day().year()) {
                return Text("It ended on \(ended). Choose a plan below to reopen NEVORA for your team. Your records are kept.")
            }
            return Text("Choose a plan below to reopen NEVORA for your team. Your records are kept.")
        case "payment_failed": return Text("Update your payment method, or choose a plan below, to reopen NEVORA. Your records are kept.")
        case "employee_limit_exceeded": return Text("Choose a plan below that covers your whole team to reopen NEVORA. Your records are kept.")
        default: return Text("Choose a plan below to reopen NEVORA for your team. Your records are kept.")
        }
    }
}

/// NEVORA couldn't confirm the company's plan for the last request. Screens keep what they already show.
struct BillingUnavailableNote: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        StatePanel(tone: .warning, title: Text("We couldn’t check your company’s plan"),
                   message: Text("Nothing you sent was lost. Try again in a moment."), actionTitle: "Try again") { await app.confirm() }
            .accessibilityIdentifier("billing.unavailable")
    }
}
