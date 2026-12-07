import SwiftUI
import UIKit
import NevoraEmployeeKit

/// Export hours: the web's Reports file (recorded hours, not payroll) for up to 31 days, shared from the phone. The
/// file is made on the phone, protected while it's locked, and removed once the share sheet closes.
struct HoursExportView: View {
    /// The workplace's zone: the dates are its days.
    let timeZone: String
    @Environment(AppModel.self) private var app
    @State private var store: HoursExportStore?
    @State private var start = Date()
    @State private var end = Date()
    @State private var language: HoursExportRequest.Language = Format.locale.language.languageCode?.identifier == "es" ? .es : .en
    @State private var file: SharedFile?
    @State private var problem: Problem?
    @State private var ready = false
    @Environment(\.dynamicTypeSize) private var typeSize

    private var zone: TimeZone { TimeZone(identifier: timeZone) ?? .current }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NV.Space.cardGap) {
                form.arrive(0)
                if let problem { ProblemNote(problem: problem).dropIn() }
                Button { Task { await export() } } label: {
                    CommandLabel(phase: store?.exporting == true ? .busy : .idle) { Text("Export hours") }
                }
                .buttonStyle(PrimaryButtonStyle(busy: store?.exporting == true))
                .disabled(store == nil || store?.exporting == true || request.problem != nil)
                .arrive(1)
                .accessibilityIdentifier("export.run")
                StillWorking(busy: store?.exporting == true)
                Text("Recorded hours from timecards, as on the web’s Reports page. Payroll is on the web.")
                    .font(NV.Font.meta).foregroundStyle(NV.Color.greyOnFill).arrive(2)
            }
            .padding(.horizontal, NV.Space.gutter).padding(.top, 8).padding(.bottom, 24)
        }
        .background(NV.Color.canvas.ignoresSafeArea())
        .navigationTitle(Text("Export hours"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .sheet(item: $file, onDismiss: { store?.clear() }) {
            // Half height first, like the system share sheet; drag up for every app.
            ShareSheet(items: [$0.url]).ignoresSafeArea().presentationDetents([.medium, .large])
        }
        .onAppear {
            if store == nil { store = HoursExportStore(app: app) }
            guard !ready else { return }
            ready = true
            // This week so far, Monday to today, in the workplace.
            var c = Calendar(identifier: .gregorian); c.timeZone = zone; c.firstWeekday = 2
            end = .now
            start = c.dateInterval(of: .weekOfYear, for: .now)?.start ?? .now
        }
        .onDisappear { store?.clear() }
        // To never comes before From: moving From past it moves To along, so the range is always one to 31 days.
        .onChange(of: start) { _, from in if end < from { end = from } }
        .accessibilityIdentifier("owner.export")
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 14) {
            labeled(Text("From")) {
                DatePicker(selection: $start, in: ...Date.now, displayedComponents: .date) { Text("From").font(NV.Font.bodySmallStrong) }
            }
            .accessibilityIdentifier("export.from")
            labeled(Text("To")) {
                DatePicker(selection: $end, in: start...Date.now, displayedComponents: .date) { Text("To").font(NV.Font.bodySmallStrong) }
            }
            .accessibilityIdentifier("export.to")
            Text(request.problem == "period" ? "Choose up to 31 days." : "Up to 31 days.")
                .font(NV.Font.meta).foregroundStyle(request.problem == nil ? NV.Color.grey : NV.Color.amber)
            RowDivider(inset: 0)
            (typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout())) {
                Text("File language").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink)
                if !typeSize.isAccessibilitySize { Spacer() }
                Picker(selection: $language) {
                    Text(verbatim: "English").tag(HoursExportRequest.Language.en)
                    Text(verbatim: "Español").tag(HoursExportRequest.Language.es)
                } label: { Text("File language") }
                .tint(NV.Color.teal)
                .accessibilityIdentifier("export.language")
            }
        }
        .font(NV.Font.body)
        .tint(NV.Color.teal)
        .environment(\.timeZone, zone)
        .card(padding: 18)
    }

    /// A date picker with its label beside it, or above it at accessibility sizes so the label keeps whole words.
    @ViewBuilder private func labeled<Picker: View>(_ label: Text, @ViewBuilder picker: () -> Picker) -> some View {
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                label.font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.ink).accessibilityHidden(true)
                picker().labelsHidden().accessibilityLabel(label)
            }
        } else {
            picker()
        }
    }

    private var request: HoursExportRequest { HoursExportRequest(startDate: day(start), endDate: day(end), language: language) }

    private func day(_ date: Date) -> String {
        var c = Calendar(identifier: .gregorian); c.timeZone = zone
        let d = c.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0)
    }

    private func export() async {
        problem = nil
        guard let store else { return }
        switch await store.export(request) {
        case .success(let url): file = SharedFile(url: url)
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. No file was made."))
        case .failure(.invalid): problem = .refused(String(localized: "Choose up to 31 days."))
        case .failure: problem = .unconfirmed(String(localized: "Couldn’t create the file. Try again."))
        }
    }
}

struct SharedFile: Identifiable { let id = UUID(); let url: URL }

/// The system share sheet for a file.
struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: items, applicationActivities: nil) }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
