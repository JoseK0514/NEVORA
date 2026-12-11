import SwiftUI
import StoreKit
import NevoraEmployeeKit

/// The Owner's plan, pushed from Home or More. The paused screen shows the same content inline.
struct PlanView: View {
    @Environment(BillingStore.self) private var billing
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) { PlanContent() }
                .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Plan"))
        .navigationBarTitleDisplayMode(typeSize.isAccessibilitySize ? .inline : .large)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await billing.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .accessibilityIdentifier("plan")
    }
}

/// Plans, prices and the App Store subscription (docs/native/pricing-and-subscription-contract.md). The App Store's own
/// price is shown next to each plan, the terms sit above Subscribe, and nothing here points to paying on the web.
struct PlanContent: View {
    @Environment(BillingStore.self) private var billing
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var picked: PlanKey?
    @State private var managing = false
    @State private var reading: LegalDocument.Slug?

    var body: some View {
        content
            .task { await billing.load() } // Every visit reads the server again: a plan may have changed elsewhere.
            .motion(Motion.arrive, value: billing.notice)
            .feedback(.done, trigger: billing.notice, condition: Self.succeeded)
            .feedback(.refused, trigger: billing.notice, condition: Self.refused)
            .manageSubscriptionsSheet(isPresented: $managing)
            .sheet(item: $reading) { LegalSheet(slug: $0) }
    }

    // Split out of `body` so the compiler type-checks each part on its own (CI's runner timed out on the whole chain).
    private static func succeeded(_ old: BillingNotice?, _ now: BillingNotice?) -> Bool {
        now == .subscribed || now == .restored
    }

    private static let refusals: [BillingNotice] = [.owned, .web, .held, .invalid, .unconfirmed, .storeUnavailable]

    private static func refused(_ old: BillingNotice?, _ now: BillingNotice?) -> Bool {
        guard let now else { return false }
        return refusals.contains(now)
    }

    @ViewBuilder
    private var content: some View {
        Group {
            if let notice = billing.notice { noticePanel(notice).dropIn() }
            switch billing.billing {
            case .idle, .loading(previous: nil):
                RowsSkeleton(rows: 3)
            case .failed(let error, previous: nil):
                LoadProblem(error: error, failed: Text("Your plan didn’t load.")) { await billing.load() }
            default:
                if let error = billing.billing.error { StaleNote(error: error, stale: Text("Your plan didn’t refresh.")) { await billing.load() } }
                if let value = billing.billing.value {
                    if let value { loaded(value) } else {
                        StatePanel(tone: .info, title: Text("There’s no plan to manage for this workplace."))
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func loaded(_ value: OwnerBilling) -> some View {
        let offer = value.offer()
        summary(value).arrive(0)
        switch offer {
        case .open, .subscribed:
            plans(value, offer: offer).arrive(1)
            terms.arrive(2)
            storeButtons(subscribed: offer == .subscribed).arrive(2)
        case .opensOn:
            plans(value, offer: offer).arrive(1)
            terms.arrive(2)
            storeButtons(subscribed: false).arrive(2)
        case .billedElsewhere:
            StatePanel(tone: .info, title: Text("Your plan is billed outside the App Store"),
                       message: Text("Changes to it are made there too. Your team and records stay the same in the app."))
        case .quote:
            StatePanel(tone: .info, title: Text("Your team has \(value.activeEmployees) people"),
                       message: Text("Plans in the app cover up to 50. Email \(SupportSections.supportEmail) and we’ll set up a plan that fits."),
                       actionTitle: "Email support") { await mail() }
        case .unavailable:
            StatePanel(tone: .warning, title: Text("You can’t subscribe in the app right now"),
                       message: Text("Email \(SupportSections.supportEmail) and we’ll help. Your records are kept."),
                       actionTitle: "Email support") { await mail() }
        }
    }

    // MARK: Where the company stands

    private func summary(_ value: OwnerBilling) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Your plan"))
            Group {
                if let current = value.current, value.source != nil {
                    CardRow(leading: { RowGlyph(name: "checkCircle") }, title: Self.name(current, employees: value.employeeLimit),
                            detail: currentDetail(value), trailing: { EmptyView() })
                } else if let ends = value.trialEndsAt, ends > .now {
                    CardRow(leading: { RowGlyph(name: "hourglass") }, title: Text("Free trial"),
                            detail: Text("Ends \(Self.day(ends, in: zone)). Covers up to \(value.employeeLimit) employees."), trailing: { EmptyView() })
                } else {
                    CardRow(leading: { RowGlyph(name: "lock") }, title: Text("No plan"),
                            detail: Text("Nothing is charged until you subscribe."), trailing: { EmptyView() })
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("plan.current")
            RowDivider(inset: NV.Space.inset + 48)
            CardRow(leading: { RowGlyph(name: "profile") }, title: Text("Your team"),
                    detail: value.activeEmployees == 1 ? Text("1 active employee. You aren’t counted.") : Text("\(value.activeEmployees) active employees. You aren’t counted."),
                    trailing: { EmptyView() })
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("plan.headcount")
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
    }

    private func currentDetail(_ value: OwnerBilling) -> Text {
        let through = value.paidThrough.map { Self.day($0, in: zone) }
        switch (value.source, through) {
        case (.apple, let day?): return Text("Through the App Store. Renews \(day) unless you cancel.")
        case (.apple, nil): return Text("Through the App Store.")
        case (_, let day?): return Text("Billed outside the App Store. Paid through \(day).")
        default: return Text("Billed outside the App Store.")
        }
    }

    // MARK: Plans

    private func plans(_ value: OwnerBilling, offer: PlanOffer) -> some View {
        let open = offer == .open || offer == .subscribed
        let choice = selection(value, offer: offer)
        return VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: offer == .subscribed ? Text("Change plan") : Text("Choose a plan"))
            if case .opensOn(let day) = offer {
                Notice(icon: "calendar", text: Text("You can subscribe from \(Self.day(day, in: zone)), 7 days before your trial ends. Subscribing before the trial ends starts billing that day."))
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 4)
                    .accessibilityIdentifier("plan.opens")
            }
            ForEach(Array(value.plans.enumerated()), id: \.element.id) { index, plan in
                if index > 0 { RowDivider(inset: NV.Space.inset + 48) }
                PlanRow(plan: plan, price: billing.price(plan), fits: value.fits(plan), current: value.source == .apple && value.current == plan.key,
                        recommended: value.recommended == plan.key && value.current != plan.key, team: value.activeEmployees,
                        selectable: open, selected: open && choice?.key == plan.key) { picked = plan.key }
            }
            if open {
                Group {
                    // In the trial's last 7 days Apple still charges on the day of purchase, so say so before the button.
                    if offer == .open, value.source == nil, let ends = value.trialEndsAt, ends > .now {
                        Notice(icon: "calendar", text: Text("Your trial ends \(Self.day(ends, in: zone)). If you subscribe now, billing starts today: Apple charges you today and your first month starts today. The trial days left aren’t added on."))
                            .padding(.bottom, 10)
                            .accessibilityIdentifier("plan.early")
                    }
                    if let choice {
                        Button { Task { await billing.buy(choice) } } label: {
                            CommandLabel(phase: billing.buying == nil ? .idle : .busy) {
                                if offer == .subscribed { Text("Switch to this plan") }
                                else if let price = billing.price(choice) { Text("Subscribe for \(price) a month") }
                                else { Text("Subscribe") }
                            }
                        }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(billing.buying != nil || billing.restoring || billing.price(choice) == nil)
                        .accessibilityIdentifier("plan.subscribe")
                    } else if offer == .subscribed, value.plans.contains(where: { value.fits($0) && $0.key != value.current }) {
                        Text("Pick another plan to switch.").font(NV.Font.bodySmall).foregroundStyle(NV.Color.grey)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .padding(.horizontal, NV.Space.inset).padding(.top, 10).padding(.bottom, 16)
            } else {
                Spacer().frame(height: 6)
            }
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("plan.list")
    }

    /// The Owner's pick, else the recommended plan; for a subscriber, only a plan other than the current one.
    private func selection(_ value: OwnerBilling, offer: PlanOffer) -> OwnerBilling.Plan? {
        let candidates = value.plans.filter { value.fits($0) && !(offer == .subscribed && $0.key == value.current) }
        if let picked, let plan = candidates.first(where: { $0.key == picked }) { return plan }
        guard offer != .subscribed else { return nil }
        return candidates.first { $0.key == value.recommended } ?? candidates.first
    }

    // MARK: Terms and the App Store

    /// Apple Guideline 3.1.2: length, price, renewal and how to cancel, with the Terms of Use and Privacy Policy.
    private var terms: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Monthly subscription. Apple charges your Apple Account when you confirm. It renews each month at the same price until you cancel at least 24 hours before the renewal date, in iPhone Settings, under your name, then Subscriptions.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
            FlowRow(spacing: 20, lineGap: 0) { link("Terms of Use", .terms, "plan.terms"); link("Privacy Policy", .privacy, "plan.privacy") }
        }
        .padding(.horizontal, 4)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("plan.termsText")
    }

    private func link(_ title: LocalizedStringKey, _ slug: LegalDocument.Slug, _ id: String) -> some View {
        Button { reading = slug } label: {
            Text(title).font(NV.Font.inter(14, .semibold, relativeTo: .footnote)).foregroundStyle(NV.Color.teal)
                .frame(minHeight: NV.target).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(id)
    }

    private func storeButtons(subscribed: Bool) -> some View {
        VStack(spacing: 4) {
            if subscribed {
                Button { managing = true } label: { Text("Manage subscription") }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("plan.manage")
            }
            Button { Task { await billing.restore() } } label: {
                ZStack {
                    Text("Restore purchases").opacity(billing.restoring ? 0 : 1)
                    if billing.restoring { ProgressView().controlSize(.small).tint(NV.Color.teal) }
                }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal).frame(maxWidth: .infinity, minHeight: NV.target)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(billing.restoring || billing.buying != nil)
            .accessibilityLabel(Text("Restore purchases"))
            .accessibilityIdentifier("plan.restore")
        }
    }

    // MARK: Answers

    private func noticePanel(_ notice: BillingNotice) -> some View {
        let settings = Text("Manage it in iPhone Settings, under your name, then Subscriptions.")
        let panel: StatePanel
        switch notice {
        case .subscribed:
            panel = StatePanel(tone: .success, title: Text("You’re subscribed"), message: Text("NEVORA is open for your team."))
        case .pending:
            panel = StatePanel(tone: .info, icon: "wait", title: Text("Apple is finishing your purchase"),
                               message: Text("NEVORA opens once Apple confirms it. You don’t need to buy again."))
        case .restored:
            panel = StatePanel(tone: .success, title: Text("Your subscription is up to date"))
        case .nothingToRestore:
            panel = StatePanel(tone: .info, title: Text("No NEVORA subscription on this Apple Account"),
                               message: Text("If you subscribed with another Apple Account, sign in with it in iPhone Settings, then try again."))
        case .owned:
            panel = StatePanel(tone: .warning, title: Text("This subscription belongs to another workplace"),
                               message: Text("Your Apple Account already pays for another NEVORA workplace. \(settings)"))
        case .web:
            panel = StatePanel(tone: .warning, title: Text("Your workplace already has a plan"),
                               message: Text("It’s billed outside the App Store. To avoid paying twice, cancel the App Store subscription. \(settings)"))
        case .held:
            panel = StatePanel(tone: .warning, title: Text("Your workplace already has an App Store subscription"),
                               message: Text("Someone subscribed with another Apple Account. To avoid paying twice, cancel this one. \(settings)"))
        case .invalid:
            panel = StatePanel(tone: .warning, title: Text("We couldn’t confirm this purchase"),
                               message: Text("Tap Restore purchases to try again. If it keeps happening, email \(SupportSections.supportEmail)."))
        case .unconfirmed:
            panel = StatePanel(tone: .warning, title: Text("We couldn’t confirm your purchase yet"),
                               message: Text("Apple has it, and NEVORA checks again the next time you open the app. You don’t need to buy again."))
        case .storeUnavailable:
            panel = StatePanel(tone: .warning, icon: "offline", title: Text("We couldn’t reach the App Store"),
                               message: Text("Check your connection, then try again."))
        }
        return panel.accessibilityIdentifier("plan.notice")
    }

    private func mail() async {
        if let url = URL(string: "mailto:\(SupportSections.supportEmail)") { openURL(url) }
    }

    /// A day in the company's zone, as the web shows it, whatever zone the phone is in.
    static func day(_ date: Date, in zone: TimeZone) -> String {
        var style = Date.FormatStyle.dateTime.month(.wide).day().year()
        style.timeZone = zone
        return date.formatted(style)
    }

    private var zone: TimeZone { TimeZone(identifier: app.owner?.profile.timeZone ?? "") ?? .current }

    /// The plan names the web uses too.
    static func name(_ key: PlanKey, employees: Int) -> Text {
        switch key {
        case .small: Text("Small")
        case .team: Text("Team")
        }
    }
}

/// One plan: who it covers, the App Store price, and whether the team fits.
private struct PlanRow: View {
    let plan: OwnerBilling.Plan
    let price: String?
    let fits: Bool
    let current: Bool
    let recommended: Bool
    let team: Int
    let selectable: Bool
    let selected: Bool
    let pick: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        Button(action: pick) {
            CardRow(leading: {
                if selectable && fits && !current { RadioMark(selected: selected).frame(width: 36, height: 36) }
                else { RowGlyph(name: current ? "checkCircle" : "profile", tone: current ? .success : nil) }
            }, title: title, detail: detail, stacksTrailing: true) {
                // A status: dot and words, no pill. At accessibility sizes it sits under the price and wraps, so a long
                // translation never pushes the screen wider than the phone (release audit, Dec 11, 2026: Spanish at the
                // largest size on an iPhone SE).
                if recommended && fits && !current {
                    StatusChip(text: "Fits your team", tone: .info).fixedSize(horizontal: !typeSize.isAccessibilitySize, vertical: true)
                }
            }
            // No fade on a plan the team outgrew (audit, Dec 11, 2026): at 60% the reason fell under 4.5:1. The name
            // goes grey, the radio gives way to a glyph, and the reason reads in full on its own line.
        }
        .buttonStyle(BareButtonStyle())
        .disabled(!selectable || !fits || current)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier("plan.\(plan.key.rawValue)")
        .feedback(.selection, trigger: selected) { _, now in now }
    }

    private var title: Text {
        let name = PlanContent.name(plan.key, employees: plan.employees)
        return fits ? name : name.foregroundStyle(NV.Color.grey)
    }

    private var detail: Text {
        let cost = price.map { Text("\($0) a month") } ?? Text("Price loading")
        let covers = Text("Up to \(plan.employees) employees · \(cost)")
        if current { return Text("\(covers) · Your plan") }
        if !fits {
            let reason = Text("Your team has \(team) people, more than this plan covers.").foregroundStyle(NV.Color.ink2)
            return Text("\(covers)\n\(reason)")
        }
        return covers
    }
}
