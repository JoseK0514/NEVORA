import SwiftUI
import NevoraEmployeeKit

/// Help (Phase 2, Dec 7, 2026): how to do the common things in this app, for the person's own role, in the app's own
/// words (each step names the button on screen). The answers to common questions and how to reach support stay on the
/// published Support page, one row below. Steps are drawn from the Employee and Owner guides (docs/guides/web), cut
/// down to what this app does; anything the app doesn't do says to use the web.
struct HelpView: View {
    enum Role: String, Identifiable { case employee, owner; var id: String { rawValue } }
    let role: Role
    /// The topic opened from a tab's Help button: it starts open and in view.
    let topic: String?
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var open: String?
    @State private var reading: LegalDocument.Slug?

    init(role: Role, topic: String? = nil) {
        self.role = role
        self.topic = topic
        _open = State(initialValue: topic)
    }

    struct Topic: Identifiable {
        let id: String
        let title: LocalizedStringKey
        let glyph: String
        let steps: [LocalizedStringKey]
    }

    static let employee: [Topic] = [
        // The everyday job first. The phone has no clock-in, so this says where it happens (usability audit, Dec 8, 2026).
        Topic(id: "clock", title: "Clock in, take a break, clock out", glyph: "clock", steps: [
            "Use the Clocker at work to clock in, start and end your break, and clock out.",
            "Open Time to see what was recorded. It updates after each punch.",
            "If a punch is missing, open Time and choose Fix my time. If one is wrong, choose that punch.",
        ]),
        Topic(id: "confirm", title: "Confirm your week", glyph: "calendar", steps: [
            "Open Schedule and go to the week.",
            "Read your shifts. New and changed shifts stay marked until you’ve seen them.",
            "Choose Confirm this week. It tells your manager you saw this version.",
        ]),
        Topic(id: "timeOff", title: "Ask for time off", glyph: "timeOff", steps: [
            "Open Requests and choose Request time off.",
            "Choose the days, and add a note for your manager if you want.",
            "Choose Send request. The answer shows in Requests. While it waits, you can withdraw it.",
        ]),
        Topic(id: "swap", title: "Swap or give away a shift", glyph: "swap", steps: [
            "On Home, choose Swap shift. If you can’t make it at all, choose Can’t work.",
            "Choose the shift and follow the steps.",
            "The shift stays yours until your manager approves the change.",
        ]),
        Topic(id: "pickUp", title: "Pick up a shift", glyph: "pickUp", steps: [
            "Open Schedule or Requests and choose Shifts to pick up.",
            "Shifts from teammates come first: choose one, then Pick up. For a shift the owner posted, choose Claim, then Claim shift.",
            "The app says whether it’s yours right away or waits for your manager to confirm it.",
        ]),
        Topic(id: "fixTime", title: "Fix my time", glyph: "fixTime", steps: [
            "For time that wasn’t recorded, choose Fix my time on Home or Time. For a wrong punch, open Time, choose the punch, then Fix these times.",
            "Say what happened, for example that you forgot to clock out.",
            "Choose Send for review. Your time stays as recorded until your manager approves the time fix.",
        ]),
        Topic(id: "availability", title: "Change when you can work", glyph: "availability", steps: [
            "Open More, then Availability.",
            "Choose One week or Usual week, then set the hours for each day.",
            "Choose Save availability. Your manager sees it when making the schedule.",
        ]),
        Topic(id: "calendar", title: "Add shifts to your calendar", glyph: "calendar", steps: [
            "Open More, then Add shifts to your calendar.",
            "Choose Create calendar link, then Subscribe in Calendar. For Google or Outlook, copy the link instead.",
            "Your calendar keeps your published shifts up to date. Keep the link to yourself.",
        ]),
        Topic(id: "password", title: "Change your password", glyph: "lock", steps: [
            "Open More, then Change password.",
            "Enter your current password and a new one, then choose Change password.",
        ]),
    ]

    static let ownerTopics: [Topic] = [
        Topic(id: "publish", title: "Review and publish a week", glyph: "calendar", steps: [
            "Open Schedule and go to the week.",
            "Add or change shifts. Your team doesn’t see them until you publish.",
            "Choose Review and publish, check the changes, then choose Publish schedule.",
        ]),
        Topic(id: "requests", title: "Review team requests", glyph: "requests", steps: [
            "Open Requests. Requests waiting for you come first.",
            "Choose Approve or Decline. The person gets a notification with your answer.",
        ]),
        Topic(id: "team", title: "Add an employee", glyph: "profile", steps: [
            "Open Team and choose Add person.", // The Owner's Team tab (Phase 1 merge, deda7a8b6).
            "Enter their name and how to reach them, then choose Add person.",
            "They get an invitation to sign in with their own Employee ID.",
        ]),
        Topic(id: "fill", title: "Fill the week", glyph: "calendar", steps: [
            "Open Schedule, go to the week, then choose Fill the week.",
            "Choose Fill open spots to keep every shift, or Build the whole week to plan the draft again.",
            "Review the draft, then choose Review and publish. Nothing is published until you do.",
        ]),
        Topic(id: "openShifts", title: "Post an open shift", glyph: "swap", steps: [
            "Open Schedule, then Open shifts, and choose Post a shift.",
            "Choose the place, day and hours, then choose Post shift.",
            "People who can work it claim it. Their claims show on Home under For you today.",
        ]),
        Topic(id: "timecards", title: "Approve timecards", glyph: "clock", steps: [
            "On Home, choose Approve timecards. Or open More, then Timecards, and go to the week.",
            "Fix anything under Fix before approving. Choose Fix time on a shift to change its times.",
            "Choose Approve week for one person, or Approve all clean for everyone with nothing to fix.",
            "Payroll is on the web. Sign in to NEVORA on a computer to run it.",
        ]),
        Topic(id: "checklists", title: "Set up a checklist", glyph: "checklist", steps: [
            "Open More, then Checklists, and choose New checklist.",
            "Name it, choose the place, who does it, the days and the time it’s due, then add the items.",
            "Late checklists show on Home under For you today.",
        ]),
        Topic(id: "clocker", title: "Add a Clocker tablet", glyph: "tablet", steps: [
            "Open More, then Add a Clocker tablet.",
            "Name the tablet, choose its location, then choose Get setup code.",
            "Scan the code with the tablet. The code works one time.",
        ]),
        Topic(id: "invite", title: "Invite someone with a QR code", glyph: "qrCode", steps: [
            "Open Team and choose someone who hasn’t set up their account yet.",
            "Choose Show a QR code, and let them scan it with their phone’s camera.",
            "The code works once, for 15 minutes. It hides while your screen is shared.",
        ]),
        Topic(id: "password", title: "Change your password", glyph: "lock", steps: [
            "Open More, then Change password.",
            "Enter your current password and a new one, then choose Change password.",
        ]),
    ]

    var body: some View {
        // The app's sheet frame (title and a Close button that grow with text), like Accessibility and Delete my account.
        SheetScaffold(title: Text("Help"), close: { dismiss() }, oneLineTitle: true) {
            ScrollViewReader { scroller in
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                VStack(alignment: .leading, spacing: 0) {
                    CardHeader(title: Text("How to"))
                    let topics = role == .owner ? Self.ownerTopics : Self.employee
                    ForEach(Array(topics.enumerated()), id: \.element.id) { index, topic in
                        if index > 0 { RowDivider(inset: textEdge) }
                        topicRow(topic)
                    }
                }
                .card(padding: 0)
                Button { reading = .support } label: {
                    CardRow(leading: { RowGlyph(name: "help") }, title: Text("Common questions and support"),
                            detail: Text("Sign-in help, problems and how to reach us"), trailing: {
                        Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
                    })
                }
                .buttonStyle(RowPressStyle())
                .card(padding: 0)
                .accessibilityIdentifier("help.support")
            }
            // At large text the opened topic can sit below the fold; scroll only as far as it takes to show it, so the
            // title and Close stay in view when it already fits.
            .onAppear { if let topic { scroller.scrollTo(topic) } }
            }
        }
        .sheet(item: $reading) { LegalSheet(slug: $0) }
        .accessibilityIdentifier("help")
    }

    /// A topic opens in place to its numbered steps; one is open at a time.
    /// Where a topic's title starts: beside the glyph, or under it at accessibility sizes. Steps and dividers line up there.
    private var textEdge: CGFloat { typeSize.isAccessibilitySize ? NV.Space.inset : NV.Space.inset + 48 }

    private func topicRow(_ topic: Topic) -> some View {
        let isOpen = open == topic.id
        let toggle = { withMotion(Motion.swap) { open = isOpen ? nil : topic.id } }
        return VStack(alignment: .leading, spacing: 0) {
            // CardRow's layout, with the glyph outside the button: the button is the title and the caret, so Apple's
            // contrast audit reads the words, not the pale glyph circle beside a short title. Tapping the glyph opens
            // the topic too.
            (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))) {
                RowGlyph(name: topic.glyph).accessibilityHidden(true).onTapGesture(perform: toggle)
                Button(action: toggle) {
                    HStack(spacing: 12) {
                        Text(topic.title).font(NV.Font.rowTitle).foregroundStyle(NV.Color.ink)
                            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                        // The caret is the only sign a topic is open, so it takes grey (4.96:1), not the lighter chevron.
                        Icon("caretDown", size: 14).foregroundStyle(NV.Color.grey).rotationEffect(.degrees(isOpen ? 180 : 0))
                    }
                    .frame(minHeight: NV.target)
                    .contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .accessibilityValue(isOpen ? Text("Expanded") : Text("Collapsed"))
                .accessibilityIdentifier("help.\(topic.id)")
            }
            .padding(.horizontal, NV.Space.inset).padding(.vertical, 10)
            .frame(minHeight: 64)
            .id(topic.id)
            if isOpen {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(Array(topic.steps.enumerated()), id: \.offset) { number, step in
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Text(verbatim: "\(number + 1).").font(NV.Font.bodySmallStrong).monospacedDigit().foregroundStyle(NV.Color.teal)
                                .accessibilityHidden(true)
                            Text(step).font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                .padding(.leading, textEdge).padding(.trailing, NV.Space.inset).padding(.bottom, 16)
                .transition(.inPlace)
                .accessibilityIdentifier("help.\(topic.id).steps")
            }
        }
    }
}

// MARK: - Help from every tab

/// Opens Help from a tab's top bar (usability pass, Dec 8, 2026). The tabs set it; where nothing does, no button shows.
private struct OpenHelpKey: EnvironmentKey { static let defaultValue: (@MainActor @Sendable (String) -> Void)? = nil }

extension EnvironmentValues {
    var openHelp: (@MainActor @Sendable (String) -> Void)? {
        get { self[OpenHelpKey.self] }
        set { self[OpenHelpKey.self] = newValue }
    }
}

/// Which Help sheet is open: the topic it opens to ("" for none).
struct HelpRequest: Identifiable { let id: String }

/// The question mark in a tab's top bar: Help, opened to the topic for that tab.
struct HelpButton: View {
    let topic: String
    @Environment(\.openHelp) private var openHelp
    var body: some View {
        if let openHelp {
            Button { openHelp(topic) } label: {
                Icon("help", size: 18).foregroundStyle(.white)
                    .frame(width: 36, height: 36).heroGlass(Circle())
                    .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
            }
            .buttonStyle(PressableStyle())
            .accessibilityLabel(Text("Help"))
            .accessibilityIdentifier("tab.help")
        }
    }
}
