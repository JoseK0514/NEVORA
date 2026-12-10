import SwiftUI
import NevoraEmployeeKit

enum OwnTimeOffRoute: Hashable { case list }

/// The Owner's own time off (Codex contract, Dec 8, 2026). The Owner decides for the company, so time off they add for
/// themselves is saved approved: no Waiting, nothing to withdraw. The server checks dates, paid time off and overlaps;
/// what it answers is what this screen shows.
struct OwnTimeOffView: View {
    @Environment(AppModel.self) private var app
    @State private var store: TimeOffStore?
    @State private var adding = false
    @State private var opened: TimeOffRequest?
    @State private var saved = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 3) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Your time off"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.list.value)
        .motion(Motion.arrive, value: saved)
        .feedback(.done, trigger: saved) { _, now in now }
        .task {
            if store == nil { store = TimeOffStore(app: app, own: true) }
            if store?.list.value == nil { await store?.load() }
        }
        .sheet(isPresented: $adding) {
            if let store {
                TimeOffForm(store: store, timeZone: store.list.value?.timeZone ?? TimeZone.current.identifier) {
                    saved = true
                    UIAccessibility.post(notification: .announcement, argument: String(localized: "Time off saved and approved."))
                    Task { try? await Task.sleep(for: .seconds(5)); withMotion(Motion.arrive) { saved = false } }
                }
            }
        }
        .sheet(item: $opened) { request in
            if let store { TimeOffDetail(request: request, timeZone: store.list.value?.timeZone ?? "UTC", store: store) }
        }
        .accessibilityIdentifier("owner.ownTimeOff")
    }

    @ViewBuilder private func content(_ store: TimeOffStore) -> some View {
        if let list = store.list.value {
            if let error = store.list.error {
                StaleNote(error: error, stale: Text("Your time off didn’t refresh.")) { await store.load() }
            }
            if saved {
                CardRow(leading: { RowGlyph(name: "checkCircle", tone: .success) }, title: Text("Time off saved and approved."), trailing: { EmptyView() })
                    .card(padding: 0).accessibilityElement(children: .combine).dropIn()
                    .accessibilityIdentifier("ownTimeOff.saved")
            }
            if list.enabled {
                add.arrive(0).transition(.inPlace)
            } else {
                InsetNote(icon: "info", title: Text("Time off is turned off for your company."), detail: Text("Turn it on from NEVORA on the web."))
                    .card(padding: 0).arrive(0).accessibilityIdentifier("ownTimeOff.disabled")
                    .transition(.inPlace)
            }
            let rows = (list.waiting + list.decided).sorted { $0.startDate > $1.startDate }
            if rows.isEmpty {
                if list.enabled {
                    Moment(art: .timeOffApproved, title: Text("No time off saved"), message: Text("Time off you add for yourself shows here."))
                        .arrive(1).accessibilityIdentifier("ownTimeOff.empty")
                        .transition(.inPlace)
                }
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    CardHeader(title: Text("Saved time off")) { CountPill(count: rows.count) }
                    ForEach(Array(rows.enumerated()), id: \.element.id) { index, request in
                        if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                        Button { opened = request } label: { TimeOffRow(request: request) }
                            .buttonStyle(RowPressStyle())
                            .accessibilityIdentifier("ownTimeOff.row.\(request.id)")
                            .transition(.inPlace)
                    }
                    Spacer().frame(height: 6)
                }
                .card(padding: 0).arrive(1)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("ownTimeOff.list")
                .transition(.inPlace)
            }
        } else if let error = store.list.error {
            LoadProblem(error: error, failed: Text("Your time off didn’t load.")) { await store.load() }
        } else {
            RowsSkeleton(rows: 3)
        }
    }

    /// Add time off, with what happens when it's saved said once, under it.
    private var add: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { adding = true } label: {
                HStack(spacing: 8) { Icon("plus", size: 17); Text("Add time off") }
            }
            .buttonStyle(PrimaryButtonStyle())
            .accessibilityIdentifier("ownTimeOff.add")
            Text("It’s approved when you save it. No one else needs to decide it.")
                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}
