import SwiftUI
import NevoraEmployeeKit

enum HistoryRoute: Hashable { case history }

/// Decided requests, newest first, searched by person and filtered by type. Read only; private notes never reach the
/// phone. An approved can't-work whose shift is still ahead opens Find cover.
struct OwnerHistoryView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var store: HistoryStore?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store {
                    @Bindable var store = store
                    HistorySearchField(query: $store.query).arrive(0)
                    HistoryKindPicker(kind: $store.kind).arrive(0)
                    content(store)
                } else {
                    RowsSkeleton(rows: 4)
                }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("History"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.swap, value: store?.kind)
        .navigationDestination(for: CoverRoute.self) { OwnerCoverView(calloutId: $0.calloutId, timeZone: $0.timeZone) }
        .task {
            if store == nil { store = HistoryStore(app: app) }
            if store?.history.value == nil { await store?.load() }
        }
        .accessibilityIdentifier("owner.history")
    }

    @ViewBuilder private func content(_ store: HistoryStore) -> some View {
        if let history = store.history.value {
            if let error = store.history.error {
                StaleNote(error: error, stale: Text("History didn’t refresh.")) { await store.load() }
            }
            if history.isUnavailable(store.kind) {
                InsetNote(icon: "warning", tone: .warning, title: Text("Couldn’t load this part of history."), detail: Text("Pull down to try again."))
                    .card(padding: 0).accessibilityIdentifier("owner.history.unavailable")
            }
            let results = store.results
            if results.isEmpty {
                if !history.isUnavailable(store.kind) || store.kind == nil {
                    StatePanel(tone: .info, icon: "search",
                               title: store.query.trimmingCharacters(in: .whitespaces).isEmpty ? Text("Nothing decided yet") : Text("No one by that name"),
                               message: store.query.trimmingCharacters(in: .whitespaces).isEmpty ? nil : Text("Check the spelling, or choose All."))
                        .accessibilityIdentifier("owner.history.empty")
                }
            } else {
                list(results, timeZone: history.timeZone).arrive(1).transition(.inPlace)
            }
            if history.olderTimeOffOnWeb && (store.kind == nil || store.kind == .timeOff) {
                Button { openURL(app.client.webOrigin.endpoint("/app/requests/hub")) } label: {
                    CardRow(leading: { RowGlyph(name: "external") }, title: Text("Older time off is on the web."), trailing: {
                        Icon("external", size: 15).foregroundStyle(NV.Color.chevron)
                    })
                }
                .buttonStyle(RowPressStyle())
                .card(padding: 0)
                .accessibilityHint(Text("Opens in Safari"))
                .accessibilityIdentifier("owner.history.web")
                .transition(.inPlace)
            }
        } else if let error = store.history.error {
            LoadProblem(error: error, failed: Text("History didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 5)
        }
    }

    private func list(_ items: [OwnerHistory.Item], timeZone: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Decided")) { CountPill(count: items.count) }
            // Long histories stay light: rows are built as they scroll in.
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                    if HistoryText.opensCover(item, timeZone: timeZone) {
                        NavigationLink(value: CoverRoute(calloutId: item.id, timeZone: timeZone)) {
                            HistoryRow(item: item, timeZone: timeZone, opens: true)
                        }
                        .buttonStyle(RowPressStyle())
                        .accessibilityHint(Text("Opens Find cover"))
                        .transition(.inPlace)
                    } else {
                        HistoryRow(item: item, timeZone: timeZone, opens: false)
                    }
                }
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.history.list")
    }
}

struct CoverRoute: Hashable { let calloutId: String; let timeZone: String }

/// One decided request: date, who, what, and how it ended.
struct HistoryRow: View {
    let item: OwnerHistory.Item
    let timeZone: String
    let opens: Bool

    var body: some View {
        CardRow(leading: { DateKey(iso: item.shift?.date ?? item.startDate) }, title: Text(verbatim: title), detail: Text(verbatim: detail), stacksTrailing: true, trailing: {
            HStack(spacing: 8) {
                StatusChip(text: HistoryText.outcome(item.outcome), tone: HistoryText.tone(item.outcome))
                if opens { Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron) }
            }
        })
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("owner.history.item.\(item.id)")
    }

    private var title: String {
        switch item.kind {
        case .swap, .cover: item.otherName.map { "\(item.name) → \($0)" } ?? item.name
        default: item.name
        }
    }

    private var detail: String {
        let what: String = switch item.kind {
        case .timeOff:
            Dotted.join([String(localized: "Time off"), Format.dateRange(item.startDate, item.endDate),
                         item.startTime.flatMap { s in item.endTime.map { Format.shiftRange(s, $0) } }])
        case .swap: Dotted.join([String(localized: "Swap"), item.shift.map { Format.shiftRange($0.startTime, $0.endTime) }])
        case .cover: Dotted.join([String(localized: "Cover"), item.shift.map { Format.shiftRange($0.startTime, $0.endTime) }])
        case .cantWork: Dotted.join([String(localized: "Can’t work"), item.shift.map { Format.shiftRange($0.startTime, $0.endTime) }])
        case .other: String(localized: "Request")
        }
        let decided: String? = switch (item.ownChange, item.decidedAt, item.decidedBy) {
        // The Owner's own change was approved as they saved it.
        case (true, let at?, _): String(localized: "Your own change, \(Format.instantDay(at, timeZone: timeZone))")
        case (true, nil, _): String(localized: "Your own change")
        case (false, let at?, let by?): String(localized: "Decided \(Format.instantDay(at, timeZone: timeZone)) by \(by)")
        case (false, let at?, nil): String(localized: "Decided \(Format.instantDay(at, timeZone: timeZone))")
        case (false, nil, let by?): String(localized: "Decided by \(by)")
        case (false, nil, nil): nil
        }
        return [what, decided].compactMap { $0 }.joined(separator: "\n")
    }
}

enum HistoryText {
    static func outcome(_ outcome: OwnerHistory.Outcome) -> LocalizedStringKey {
        switch outcome {
        case .approved: "Approved"
        case .declined: "Declined"
        case .cancelled: "Cancelled"
        case .expired: "Expired"
        case .other: "Closed"
        }
    }

    static func tone(_ outcome: OwnerHistory.Outcome) -> StatusChip.Tone {
        switch outcome { case .approved: .done; case .declined: .stop; default: .info }
    }

    static func kind(_ kind: OwnerHistory.Kind?) -> LocalizedStringKey {
        switch kind {
        case nil: "All"
        case .timeOff?: "Time off"
        case .swap?: "Swaps"
        case .cover?: "Cover"
        case .cantWork?: "Can’t work"
        case .other?: "Other"
        }
    }

    /// An approved can't-work whose day hasn't passed: Find cover may still be open for it. The cover screen reads the
    /// server's answer and says so if it isn't.
    static func opensCover(_ item: OwnerHistory.Item, timeZone: String) -> Bool {
        guard item.kind == .cantWork, item.outcome == .approved else { return false }
        return (item.shift?.date ?? item.startDate) >= Format.today(in: timeZone)
    }
}

/// Search by name, on the canvas: an outlined field like the app's other fields.
struct HistorySearchField: View {
    @Binding var query: String
    @FocusState private var focused: Bool
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        HStack(spacing: 8) {
            Icon("search", size: 16).foregroundStyle(NV.Color.grey)
            // The short hint at accessibility sizes, as on the Team tab, so it fits the field.
            TextField(text: $query) { (typeSize.isAccessibilitySize ? Text("Search") : Text("Search by name")).foregroundStyle(NV.Color.grey) }
                .font(NV.Font.body).foregroundStyle(NV.Color.ink)
                // Room above and below, so the largest text sizes don't touch the outline.
                .padding(.vertical, 6)
                .frame(maxWidth: .infinity, minHeight: NV.target)
                .textInputAutocapitalization(.words).autocorrectionDisabled()
                .submitLabel(.search)
                .focused($focused)
                .accessibilityIdentifier("owner.history.search")
            if !query.isEmpty {
                Button { query = "" } label: {
                    Icon("close", size: 13).foregroundStyle(NV.Color.grey)
                        .frame(width: NV.target, height: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(BareButtonStyle())
                .accessibilityLabel(Text("Clear search"))
            }
        }
        .padding(.leading, 14).padding(.trailing, query.isEmpty ? 14 : 0)
        .background(NV.Color.card, in: RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NV.Radius.field, style: .continuous)
            .strokeBorder(focused ? NV.Color.teal : NV.Color.fieldEdge, lineWidth: focused ? 1.5 : 1).allowsHitTesting(false))
        .contentShape(Rectangle())
        .onTapGesture { focused = true }
    }
}

/// All, then each type, as chips that scroll sideways when they don't fit.
struct HistoryKindPicker: View {
    @Binding var kind: OwnerHistory.Kind?
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip(nil)
                ForEach(OwnerHistory.Kind.filters, id: \.self) { chip($0) }
            }
            .padding(.vertical, 2)
        }
        .scrollClipDisabled()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("owner.history.kinds")
    }

    private func chip(_ value: OwnerHistory.Kind?) -> some View {
        let on = kind == value
        return Button { withMotion(Motion.swap) { kind = value } } label: {
            Text(HistoryText.kind(value)).font(NV.Font.bodySmallStrong)
                .foregroundStyle(on ? NV.Color.card : NV.Color.ink)
                .padding(.horizontal, 16).frame(minHeight: NV.target)
                // The chosen filter is ink: teal means an action (DESIGN.MD).
                .background(Capsule().fill(on ? NV.Color.ink : NV.Color.card))
                .overlay(Capsule().strokeBorder(on ? NV.Color.ink : NV.Color.hairline.opacity(0.14)))
                .contentShape(Capsule())
        }
        .buttonStyle(PressableStyle())
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("owner.history.kind.\(value.map { "\($0)" } ?? "all")")
    }
}
