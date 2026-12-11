import SwiftUI
import NevoraEmployeeKit

/// One person's no-shows, read-only: shifts recorded in Timecards as Didn't work with No notice, newest first.
/// Decisions about a record stay in Timecards, on the web.
struct NoShowHistoryView: View {
    let employeeId: String
    let name: String
    @Environment(AppModel.self) private var app
    @State private var store: NoShowStore?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                if let store { content(store) } else { RowsSkeleton(rows: 3) }
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("No-show history"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .refreshable { await Task { await store?.load() }.value } // Not cancelled by a redraw (see HeroScreen).
        .motion(Motion.arrive, value: store?.history.value)
        .task {
            if store == nil { store = NoShowStore(app: app, employeeId: employeeId) }
            if store?.history.value == nil { await store?.load() }
        }
        .accessibilityIdentifier("owner.noShows")
    }

    @ViewBuilder private func content(_ store: NoShowStore) -> some View {
        if let read = store.history.value {
            if let error = store.history.error {
                StaleNote(error: error, stale: Text("This didn’t refresh.")) { await store.load() }
            }
            if read.records.isEmpty {
                StatePanel(tone: .info, title: Text("\(name) has no no-shows."),
                           message: Text("A no-show is a shift recorded in Timecards as Didn’t work, with no notice."))
                    .arrive(0)
                    .accessibilityIdentifier("noShows.empty")
            } else {
                list(read, store: store).arrive(0)
                Text("To change a record, open Timecards on the web.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
                    .arrive(1)
            }
        } else if let error = store.history.error {
            if error == .notFound {
                StatePanel(tone: .info, title: Text("This person isn’t on your team anymore."))
            } else if error == .denied {
                StatePanel(tone: .info, title: Text("No-show history isn’t kept for the Owner."))
            } else {
                LoadProblem(error: error, failed: Text("The no-show history didn’t load.")) { await store.load() }
            }
        } else {
            RowsSkeleton(rows: 3)
        }
    }

    private func list(_ read: NoShowHistory, store: NoShowStore) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text(verbatim: read.name)) {
                CountPill(count: read.records.count)
            }
            ForEach(Array(read.records.enumerated()), id: \.element.id) { index, record in
                if index > 0 { RowDivider() }
                CardRow(leading: { EmptyView() }, title: Text(verbatim: Format.longDay(record.date)),
                        detail: Text(verbatim: record.location), stacksTrailing: true, trailing: {
                    if record.punchNeedsReview {
                        Label { Text("Punch to review") } icon: { Icon("warning", size: 14) }
                            .font(NV.Font.meta).foregroundStyle(NV.Color.amber)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                })
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("noShows.record.\(record.id)")
            }
            if read.next != nil || store.loadingOlder {
                RowDivider(inset: 0)
                Button { Task { await store.loadOlder() } } label: {
                    HStack(spacing: 8) {
                        if store.loadingOlder { ProgressView().controlSize(.small) }
                        Text(store.loadingOlder ? "Loading older records" : "Show older records")
                    }
                    .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                    .frame(maxWidth: .infinity, minHeight: NV.target)
                    .contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .disabled(store.loadingOlder)
                .accessibilityIdentifier("noShows.older")
            }
            if let error = store.olderError {
                ProblemNote(problem: error == .offline ? .offline(String(localized: "You’re offline. Older records load when you’re back online."))
                                                     : .unavailable(String(localized: "Older records didn’t load. Try again.")))
                    .padding(.horizontal, NV.Space.inset).padding(.bottom, 10)
                    .dropIn()
                .accessibilityIdentifier("noShows.olderProblem")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("noShows.list")
    }
}
