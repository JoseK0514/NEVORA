import SwiftUI
import UIKit
import NevoraEmployeeKit

/// Add shifts to your calendar (Phase 2, Dec 7, 2026): a private link a calendar app subscribes to, so the person's
/// published shifts stay in sync with no calendar permission. It's the web's own link (same token, scope and wording),
/// shown once: Subscribe in Calendar hands it to iOS Calendar, Copy is for Google or Outlook, and it's hidden again
/// as soon as the app leaves the screen. Get a new link replaces it; Turn off link stops it.
struct CalendarLinkView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var store: CalendarLinkStore?
    @State private var note: Outcome?
    @State private var confirming: CalendarLinkCommand?

    enum Outcome: Equatable { case copied, hidden, earlier, changed, unknown, off, noLocations, failed(APIError) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 2) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Add shifts to your calendar"))
        .navigationBarTitleDisplayMode(typeSize.isAccessibilitySize ? .inline : .large)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await store?.load() }
        .task {
            if store == nil { store = CalendarLinkStore(app: app) }
            await store?.load()
        }
        // The link is shown once: leaving the screen or the app hides it for good.
        .onChange(of: scenePhase) { _, phase in if phase != .active, store?.shown != nil { store?.hide(); note = .hidden } }
        .onDisappear { store?.hide() }
        .motion(Motion.arrive, value: note)
        .feedback(.done, trigger: note) { _, now in now == .copied || now == .off }
        .confirmation(Text("Get a new calendar link?"), isPresented: Binding(get: { confirming == .rotate }, set: { if !$0 { confirming = nil } })) {
            Button("Get a new link") { run(.rotate) }
            Button("Keep current link", role: .cancel) {}
        } message: { Text("The old link stops working right away. Copy the new link and add it to your calendar app again.") }
        .confirmation(Text("Turn off your calendar link?"), isPresented: Binding(get: { confirming == .revoke }, set: { if !$0 { confirming = nil } })) {
            Button("Turn off link", role: .destructive) { run(.revoke) }
            Button("Keep current link", role: .cancel) {}
        } message: { Text("Your calendar app will no longer receive shifts through this link. Events already copied may remain in the app.") }
        .accessibilityIdentifier("calendar")
    }

    @ViewBuilder
    private func content(_ store: CalendarLinkStore) -> some View {
        switch store.state {
        case .idle, .loading(previous: nil):
            RowsSkeleton(rows: 2)
        case .failed(let error, previous: nil):
            LoadProblem(error: error, failed: Text("Calendar settings could not be checked. Try again to see the current status.")) { await store.load() }
        default:
            if let error = store.state.error {
                StaleNote(error: error, stale: Text("Calendar settings could not be checked. Try again to see the current status.")) { await store.load() }
            }
            if let note { noteView(note, store).dropIn() }
            if let status = store.state.value {
                linkCard(status, store)
                // Destructive and secondary, under the card in More's Sign out style (red outline, not a solid fill).
                if status.link == .on {
                    Button(role: .destructive) { confirming = .revoke } label: { Text("Turn off link") }
                    .buttonStyle(SecondaryButtonStyle(tint: NV.Color.red, edge: NV.Color.red.opacity(0.22)))
                    .disabled(store.working || store.unconfirmed != nil)
                    .accessibilityIdentifier("calendar.revoke")
                    .transition(.inPlace)
                }
            }
            Note(tone: .info, glyph: "lock", title: Text("Keep the link to yourself"),
                 detail: Text("Anyone with it can see your shift times and locations."))
                .card(padding: 16)
            Text("Your calendar app may take time to show changes.")
                .font(NV.Font.caption).foregroundStyle(NV.Color.ink2).padding(.horizontal, 4)
        }
    }

    @ViewBuilder
    private func linkChip(_ link: CalendarLinkStatus.Link) -> some View {
        // Never had a link: no chip, because "Create calendar link" below already says there's none.
        switch link {
        case .on: StatusChip(text: "Turned on", tone: .done)
        case .off: StatusChip(text: "Turned off", tone: .stop)
        case .none: EmptyView()
        }
    }

    private func linkCard(_ status: CalendarLinkStatus, _ store: CalendarLinkStore) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            // At accessibility sizes the status goes under the title, so the title keeps the width and never breaks
            // inside a word ("calenda-rio" in Spanish).
            if typeSize.isAccessibilitySize {
                CardHeader(title: Text("Your calendar link"))
                linkChip(status.link).padding(.horizontal, NV.Space.inset).padding(.bottom, 6)
            } else {
                CardHeader(title: Text("Your calendar link")) { linkChip(status.link) }
            }
            VStack(alignment: .leading, spacing: 12) {
                if let feed = store.shown {
                    shownLink(feed).transition(.inPlace)
                } else if status.link == .on {
                    // The note above already says it when the link was just hidden or went through earlier.
                    if note != .hidden, note != .earlier {
                        Text("For your privacy the link is shown only once. Get a new link if you need to copy it again.")
                            .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                            .transition(.inPlace)
                    }
                } else if !status.canIssue {
                    Text("No eligible work location is currently available. Ask your manager to review your access.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                        .transition(.inPlace)
                } else {
                    Text("Keep your shifts in the calendar you already use")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
                        .transition(.inPlace)
                    Button { run(.issue) } label: {
                        CommandLabel(phase: store.working ? .busy : .idle, tint: .white) { Text("Create calendar link") }
                    }
                    .buttonStyle(PrimaryButtonStyle(busy: store.working))
                    .disabled(store.working || store.unconfirmed != nil)
                    .accessibilityIdentifier("calendar.create")
                    .transition(.inPlace)
                }
            }
            .padding(.horizontal, NV.Space.inset).padding(.bottom, status.link == .on ? 8 : 16)
            if status.link == .on {
                RowDivider(inset: NV.Space.inset)
                Button { confirming = .rotate } label: {
                    CardRow(leading: { RowGlyph(name: "refresh") }, title: Text("Get a new link"),
                            detail: Text("If you lost it, shared it or started at another location"), trailing: { EmptyView() })
                }
                .buttonStyle(RowPressStyle()).disabled(store.working || store.unconfirmed != nil)
                .accessibilityIdentifier("calendar.rotate")
                .transition(.inPlace)
            }
        }
        .card(padding: 0)
    }

    /// The one-time link: Subscribe in Calendar first (iOS asks to subscribe; no permission), then Copy for other apps.
    @ViewBuilder
    private func shownLink(_ feed: URL) -> some View {
        if let webcal = feed.webcal {
            Button { openURL(webcal) } label: { Text("Subscribe in Calendar") }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier("calendar.subscribe")
        }
        Button {
            UIPasteboard.general.setItems([[UIPasteboard.typeAutomatic: feed.absoluteString]],
                                          options: [.expirationDate: Date().addingTimeInterval(600), .localOnly: true])
            note = .copied
        } label: { Text("Copy calendar link") }
            .buttonStyle(SecondaryButtonStyle())
            .accessibilityIdentifier("calendar.copy")
        VStack(alignment: .leading, spacing: 4) {
            Text("Private link").font(NV.Font.caption.weight(.semibold)).foregroundStyle(NV.Color.ink2)
            Text(verbatim: feed.absoluteString)
                .font(NV.Font.caption.monospaced()).foregroundStyle(NV.Color.ink)
                .textSelection(.enabled).lineLimit(3).truncationMode(.middle)
                .accessibilityLabel(Text("Private link"))
                .accessibilityValue(Text(verbatim: feed.absoluteString))
                .accessibilityIdentifier("calendar.link")
            Text("Shown once. Copy it now. If you lose it, get a new link.")
                .font(NV.Font.caption).foregroundStyle(NV.Color.ink2).fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private func noteView(_ note: Outcome, _ store: CalendarLinkStore) -> some View {
        switch note {
        case .copied: StatePanel(tone: .success, title: Text("Link copied."))
        case .hidden: StatePanel(tone: .info, title: Text("For your privacy the link is hidden now. Get a new link if you didn’t copy it."))
        case .earlier: StatePanel(tone: .info, title: Text("Your earlier request went through, but the private link can’t be shown again. Get a new link if you still need to copy it."))
        case .changed: StatePanel(tone: .warning, title: Text("The link or your access changed. Review the current status before continuing."))
        case .off: StatePanel(tone: .success, title: Text("Link turned off. Calendar apps can’t get your shifts through it anymore."))
        case .noLocations: StatePanel(tone: .warning, title: Text("No eligible work location is currently available. Ask your manager to review your access."))
        case .unknown:
            StatePanel(tone: .warning, title: Text("The result is unknown. Retry the original request to finish checking it. No new request will be created."),
                       actionTitle: "Retry original request") { await finish(await store.retry()) }
        case .failed(let error):
            if error == .offline, store.unconfirmed != nil {
                StatePanel(tone: .info, icon: "offline", title: Text("You’re offline."),
                           message: Text("Your earlier request may not have arrived. Retry it when you’re back online; no new request will be created."),
                           actionTitle: "Retry original request") { await finish(await store.retry()) }
            } else {
                LoadProblem(error: error, failed: Text("Calendar settings could not be checked. Try again to see the current status.")) { await store.load() }
            }
        }
    }

    private func run(_ command: CalendarLinkCommand) {
        guard let store else { return }
        note = nil
        Task { await finish(await store.change(command)) }
    }

    private func finish(_ result: Result<CalendarLinkOutcome, APIError>?) async {
        switch result {
        case .success(.created): note = nil
        case .success(.shownBefore): note = .earlier
        case .success(.off): note = .off
        case .success(.changed): note = .changed
        case .success(.noLocations): note = .noLocations
        case .success(.unknown): note = .unknown
        case .failure(let error): note = .failed(error)
        case nil: break
        }
    }
}

/// More → Add shifts to your calendar.
struct CalendarLinkRow: View {
    var body: some View {
        NavigationLink { CalendarLinkView() } label: {
            CardRow(leading: { RowGlyph(name: "calendar") }, title: Text("Add shifts to your calendar"), detail: Text("Apple, Google or Outlook"), trailing: {
                Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron)
            })
        }
        .buttonStyle(RowPressStyle())
        .card(padding: 0)
        .accessibilityIdentifier("more.calendar")
    }
}
