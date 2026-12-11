import PDFKit
import SwiftUI
import NevoraEmployeeKit

/// My pay inside the Employee's Time tab (Dec 10, 2026): Hours and Pay share the tab, switched under its title, so the
/// five tabs stay five. Pay lists the pay stub PDFs the employer uploaded on the web and opens one in an in-app viewer.
/// NEVORA doesn't run payroll or calculate pay, so there's no amount here, only the employer's own document. Nothing
/// about pay goes to a notification, widget or the Lock Screen.

enum TimeSection: Hashable { case hours, pay }

/// Hours or Pay, on the Time band. Shown only once pay stubs are on for the company.
struct HoursPaySwitch: View {
    @Binding var section: TimeSection
    @Namespace private var thumb
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let stacked = typeSize.isAccessibilitySize
        (stacked ? AnyLayout(VStackLayout(spacing: 4)) : AnyLayout(HStackLayout(spacing: 0))) {
            option(.hours, Text("Hours"), id: "time.section.hours", stacked: stacked)
            option(.pay, Text("Pay"), id: "time.section.pay", stacked: stacked)
        }
        // Full width, two equal halves, the thumb set 4 pt inside the track: the same shape as the app's other
        // two-way switches (Notifications, Availability), in glass because it sits on the band. Jose, Dec 10, 2026:
        // the word-hugging version looked like a stray button at the left of the band.
        .padding(.horizontal, 4).padding(.vertical, stacked ? 4 : 0)
        .frame(minHeight: NV.target)
        .heroGlass(RoundedRectangle(cornerRadius: stacked ? 24 : 100, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text("Time section"))
        .feedback(.selection, trigger: section)
    }

    private func option(_ value: TimeSection, _ title: Text, id: String, stacked: Bool) -> some View {
        let chosen = section == value
        return Button {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.25)) { section = value } // Under Reduce Motion the thumb moves at once.
        } label: {
            title.font(NV.Font.bodySmallStrong)
                .foregroundStyle(chosen ? NV.Color.Band.dayInk : .white)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 12).padding(.vertical, stacked ? 8 : 0)
                .frame(maxWidth: .infinity, minHeight: NV.target)
                .background {
                    if chosen {
                        RoundedRectangle(cornerRadius: stacked ? 20 : 100, style: .continuous).fill(.white)
                            .padding(.vertical, stacked ? 0 : 4)
                            .matchedGeometryEffect(id: "thumb", in: thumb)
                            .shadow(color: .black.opacity(0.12), radius: 4, y: 1)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .frame(minHeight: NV.target)
        .accessibilityAddTraits(chosen ? [.isSelected] : [])
        .accessibilityIdentifier(id)
    }
}

// MARK: - My pay

struct MyPayView: View {
    let store: PayStubsStore
    @Binding var section: TimeSection
    @State private var problem: Problem?
    @State private var olderProblem: APIError?
    @State private var opened: OpenedStub?
    /// The stub VoiceOver lands on again when the viewer closes.
    @AccessibilityFocusState private var focusedStub: String?
    @State private var lastOpened: String?

    struct OpenedStub: Identifiable { let stub: PayStub; let file: URL; var id: String { stub.id } }

    var body: some View {
        HeroScreen(refresh: { await store.load() }) {
            HeroTopBar(help: "clock")
            HeroTitle(title: Text("Time"), sub: Text("Your pay stubs from your employer")).padding(.top, 10)
            if !store.off || section == .pay { HoursPaySwitch(section: $section).padding(.top, 16) }
        } content: {
            if let stubs = store.list.value {
                if let error = store.list.error {
                    StaleNote(error: error, stale: Text("Your pay stubs didn’t refresh.")) { await store.load() }
                }
                if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("pay.problem") }
                if store.off {
                    StatePanel(tone: .info, icon: "prohibit", title: Text("Pay stubs are turned off"),
                               message: Text("Your employer doesn’t share pay stubs in NEVORA."))
                        .accessibilityIdentifier("pay.off")
                } else if stubs.isEmpty {
                    Moment(art: .nothingYet, title: Text("No pay stubs yet"),
                           message: Text("Your pay stubs show here when your employer shares them."))
                        .padding(.top, 12)
                        .accessibilityIdentifier("pay.empty")
                } else {
                    // The newest stub is Pay's feature card, drawn in as the page opens; the earlier ones list below.
                    let latest = stubs[0]
                    LatestStubCard(stub: latest, opening: store.opening == latest.id, disabled: store.opening != nil) { Task { await open(latest) } }
                        .accessibilityFocused($focusedStub, equals: latest.id)
                        .accessibilityIdentifier("pay.stub.\(latest.id)")
                        .arrive(0)
                    if stubs.count > 1 || store.olderCursor != nil { list(Array(stubs.dropFirst())).arrive(1) }
                    Notice(tone: .info, icon: "lock",
                           text: Text("Each stub is your employer’s own document. NEVORA doesn’t calculate pay. Questions about your pay go to your employer."))
                        .padding(.horizontal, 4)
                        .arrive(1)
                }
            } else if let error = store.list.error {
                LoadProblem(error: error, failed: Text("Your pay stubs didn’t load.")) { await store.load() }
            } else {
                RowsSkeleton(rows: 3)
            }
        }
        .motion(Motion.arrive, value: store.list.value)
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .task { if store.list.value == nil { await store.load() } }
        .fullScreenCover(item: $opened, onDismiss: {
            let last = store.opening ?? lastOpened
            store.close()
            // Back on the list, VoiceOver starts from the stub that was open, not the top of the screen.
            Task { try? await Task.sleep(for: .milliseconds(450)); focusedStub = last }
        }) { opened in
            PayStubViewer(stub: opened.stub, file: opened.file)
        }
        .accessibilityIdentifier("pay")
    }

    private func list(_ stubs: [PayStub]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            CardHeader(title: Text("Earlier stubs"))
            ForEach(Array(stubs.enumerated()), id: \.element.id) { index, stub in
                if index > 0 { RowDivider(inset: NV.Space.inset + 52) }
                Button { Task { await open(stub) } } label: {
                    CardRow(leading: { RowGlyph(name: "fileText") }, title: PayWords.title(stub), detail: PayWords.detail(stub)) {
                        ZStack {
                            Icon("caretRight", size: 14).foregroundStyle(NV.Color.chevron).opacity(store.opening == stub.id ? 0 : 1)
                            if store.opening == stub.id { ProgressView().controlSize(.small).tint(NV.Color.ink) }
                        }
                    }
                }
                .buttonStyle(RowPressStyle())
                .disabled(store.opening != nil)
                .privacySensitive()
                .accessibilityHint(Text("Opens the PDF"))
                .accessibilityFocused($focusedStub, equals: stub.id)
                .accessibilityIdentifier("pay.stub.\(stub.id)")
            }
            if store.olderCursor != nil {
                if !stubs.isEmpty { RowDivider() }
                if let olderProblem {
                    (olderProblem == .offline ? Text("You’re offline. Connect, then try again.") : Text("Older stubs didn’t load. Try again."))
                        .font(NV.Font.meta).foregroundStyle(NV.Color.amber)
                        .padding(.horizontal, NV.Space.inset).padding(.top, 10)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Button { Task { olderProblem = await store.loadOlder() } } label: {
                    ZStack {
                        Text("Show older stubs").opacity(store.loadingOlder ? 0 : 1)
                        if store.loadingOlder { ProgressView().controlSize(.small).tint(NV.Color.teal) }
                    }
                    .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                    .frame(maxWidth: .infinity, minHeight: NV.target).contentShape(Rectangle())
                }
                .buttonStyle(RowPressStyle())
                .disabled(store.loadingOlder)
                .accessibilityIdentifier("pay.older")
            }
            Spacer().frame(height: 6)
        }
        .card(padding: 0)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("pay.list")
    }

    private func open(_ stub: PayStub) async {
        problem = nil
        switch await store.open(stub) {
        case .success(let file): lastOpened = stub.id; opened = OpenedStub(stub: stub, file: file)
        case .failure(.notFound): problem = .refused(String(localized: "This pay stub isn’t available anymore. Pull down to refresh."))
        case .failure(.offline): problem = .offline(String(localized: "You’re offline. Connect, then open the pay stub again."))
        case .failure: problem = .unavailable(String(localized: "NEVORA couldn’t open this pay stub. Try again in a moment."))
        }
    }
}

enum PayWords {
    /// "Payday Friday, Dec 5".
    static func title(_ stub: PayStub) -> Text { Text("Payday \(Format.unbroken(Format.longDay(stub.payday, midSentence: true)))") }

    /// "Nov 1 – Nov 15 · Fictional Payroll Co".
    static func detail(_ stub: PayStub) -> Text {
        Text(verbatim: Dotted.join([Format.dateRange(stub.startDate, stub.endDate), stub.issuer ?? ""].filter { !$0.isEmpty }))
    }
}

// MARK: - Viewer

/// One stub, full screen, in PDFKit. No share or print: the file stays in the app and is removed when this closes. While
/// the screen is recorded or mirrored, or the app is in the switcher, the page is hidden.
struct PayStubViewer: View {
    let stub: PayStub
    let file: URL
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @State private var captured = UIScreen.main.isCaptured

    var body: some View {
        Group {
            if captured {
                StatePanel(tone: .info, icon: "eyeSlash", title: Text("Hidden while your screen is shared"),
                           message: Text("Your pay stub shows again when recording or mirroring stops."))
                    .padding(NV.Space.gutter)
                    .frame(maxHeight: .infinity, alignment: .top)
                    .accessibilityIdentifier("pay.viewer.hidden")
            } else {
                PDFPages(url: file)
                    .privacySensitive()
                    .accessibilityIdentifier("pay.viewer.pdf")
            }
        }
        .overlay { if phase != .active { NV.Color.canvas.ignoresSafeArea().accessibilityHidden(true) } }
        .background(NV.Color.canvas.ignoresSafeArea())
        // NEVORA's own header in place of the system bar, whose words don't grow with the text size (Codex audit,
        // Dec 10, 2026): the payday wraps at any size and the close mark is the app's 44 pt one, in ink.
        .safeAreaInset(edge: .top, spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                // The title size, not the sheets' display size: at the largest text the page keeps most of the screen.
                PayWords.title(stub).font(NV.Font.title).foregroundStyle(NV.Color.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 9)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                Button { dismiss() } label: {
                    Icon("close", size: 18).foregroundStyle(NV.Color.ink)
                        .frame(width: NV.target, height: NV.target)
                        .contentShape(Rectangle())
                }
                .buttonStyle(PressableStyle())
                .padding(.trailing, -10)
                .accessibilityLabel(Text("Close"))
                .accessibilityShowsLargeContentViewer { Icon("close", size: 18); Text("Close") }
                .accessibilityIdentifier("pay.viewer.close")
            }
            .padding(.horizontal, NV.Space.gutter + 4).padding(.top, 8).padding(.bottom, 10)
            .background(NV.Color.canvas.ignoresSafeArea(edges: .top))
        }
        .onReceive(NotificationCenter.default.publisher(for: UIScreen.capturedDidChangeNotification)) { _ in
            captured = UIScreen.main.isCaptured
        }
    }
}

/// PDFKit's page view, reading the protected file the store wrote.
private struct PDFPages: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.backgroundColor = UIColor(NV.Color.canvas)
        view.document = PDFDocument(url: url)
        view.isAccessibilityElement = false
        return view
    }

    func updateUIView(_ view: PDFView, context: Context) {
        if view.document?.documentURL != url { view.document = PDFDocument(url: url) }
    }
}
