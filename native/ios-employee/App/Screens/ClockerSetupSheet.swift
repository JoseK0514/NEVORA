import NevoraEmployeeKit
import SwiftUI
import UIKit

/// Add a Clocker tablet from the Owner's phone (Codex contract "Clocker setup on iPhone", Dec 8, 2026). The Owner names
/// the tablet and picks its location; NEVORA shows a one-use setup code the tablet's camera opens, the same code and
/// link the web's Clocker tablets page shows. The code is a credential, so it follows the QR invite's rules: it lives
/// only in this sheet, with no Share or Copy, hides while the screen is shared or NEVORA isn't in front, and leaving
/// NEVORA, closing the sheet or its expiry drops it. Replacement codes use the same protected view.
struct ClockerSetupSheet: View {
    let team: TeamStore
    var replacement: ClockerTablet? = nil
    /// After the sheet closes having added a tablet, so Home can read Today again.
    var added: () -> Void = {}
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL
    @State private var store: ClockerSetupStore?
    @State private var name = ""
    @State private var locationId: String?
    @State private var ticket: ClockerTicket?
    @State private var deviceId: String?
    @State private var rotating: ClockerTablet?
    @State private var confirmedTablet: ClockerTablet?
    @State private var confirmReplacement = false
    /// Name and location of the last code shown, so the button can say it shows the same code again.
    @State private var shown: (name: String, locationId: String)?
    @State private var showsCode = false
    @State private var dropped = false
    @State private var ended: Ended?
    @State private var phase: CommandPhase = .idle
    @State private var problem: Problem?
    @State private var nameError: String?
    @State private var placeError: String?
    @State private var shared = ClockerSetupSheet.screenShared
    @State private var madeOne = false
    @State private var reportedChange = false
    @FocusState private var naming: Bool

    enum Ended: Equatable { case expired, usedOrExpired }
    static let nameLimit = 80

    /// UI tests that capture the ticket's layout keep the code hidden, so a screenshot or an audit never holds one.
    private static let codesHidden: Bool = {
        #if DEBUG
        ProcessInfo.processInfo.arguments.contains("-nevora-hide-codes")
        #else
        false
        #endif
    }()

    var body: some View {
        SheetScaffold(title: title, close: close) {
            if let ticket {
                ticketView(ticket).dropIn()
            } else if let ended {
                endedView(ended).dropIn()
            } else if let tablet = rotating ?? replacement {
                replacementForm(tablet)
            } else {
                form.transition(.inPlace)
            }
        }
        .motion(Motion.arrive, value: problem)
        .problemFeedback(problem)
        .feedback(.done, trigger: phase) { _, new in new == .done }
        .interactiveDismissDisabled(phase == .busy)
        .confirmationDialog("Replace this tablet’s code?", isPresented: $confirmReplacement, titleVisibility: .visible) {
            Button("Get a new code", role: .destructive) {
                if let tablet = confirmedTablet { Task { await getReplacement(for: tablet) } }
            }
        } message: { Text("This disconnects the tablet until it’s set up again.") }
        .onReceive(NotificationCenter.default.publisher(for: UIScreen.capturedDidChangeNotification)) { _ in shared = Self.screenShared }
        // Leaving NEVORA drops the code. The same name and place show the same code again while it's good.
        .onChange(of: scenePhase) { _, now in
            if now == .background, ticket != nil { ticket = nil; showsCode = false; dropped = true }
        }
        // However the sheet ends (Done, Close or a swipe down), Home refreshes once a tablet was added
        // (independent review, Dec 9, 2026).
        .onDisappear { ticket = nil; reportChange() }
        .task(id: ticket?.expiresAt) { await expire() }
        .task {
            if store == nil { store = ClockerSetupStore(app: app) }
            if replacement == nil && team.team.value == nil { await team.load() }
            if locationId == nil, let only = locations, only.count == 1 { locationId = only[0].id }
        }
    }

    private var title: Text {
        if let ticket { return Text("Connect \(ticket.deviceName)") }
        if replacement != nil { return Text("Get a new code") }
        return Text("Add a Clocker tablet")
    }

    private var locations: [NamedItem]? { team.team.value?.locations }
    private func place(_ id: String?) -> String? {
        if let tablet = rotating ?? replacement, tablet.locationId == id { return tablet.locationName }
        return locations?.first { $0.id == id }?.name
    }

    private func close() {
        ticket = nil
        reportChange()
        dismiss()
    }

    private func reportChange() {
        guard madeOne, !reportedChange else { return }
        reportedChange = true
        added()
    }

    // MARK: Name and place

    @ViewBuilder private var form: some View {
        Text("Name the tablet and choose where it will be. A tablet can’t change location later.")
            .font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
        if dropped {
            Notice(tone: .info, icon: "eyeSlash", text: Text("The code left the screen when you left NEVORA. Show it again: it’s the same code until it’s used or expires."))
                .accessibilityIdentifier("clocker.dropped")
        }
        VStack(alignment: .leading, spacing: 6) {
            FieldBox(label: "Tablet name", errorText: nameError) {
                // Wraps at the largest text sizes instead of clipping. A name is one line, so Return finishes it. The
                // example wraps too: iOS cuts a field's own placeholder to one line ("Por ejemplo, M…", UI-20, Dec 12, 2026).
                TextField("", text: $name, axis: .vertical)
                    .lineLimit(1...3)
                    .wrappingHint(Text("For example, Front counter"), showing: name.isEmpty, color: NV.Color.fieldHint) // UI-22: readable.
                    .textInputAutocapitalization(.sentences)
                    .autocorrectionDisabled()
                    .submitLabel(.done)
                    .focused($naming)
                    .onChange(of: name) { _, now in
                        if now.contains("\n") { name = now.replacingOccurrences(of: "\n", with: ""); naming = false; return }
                        if now.count > Self.nameLimit { name = String(now.prefix(Self.nameLimit)) }
                        nameError = nil
                    }
                    .padding(.vertical, 12)
                    .accessibilityIdentifier("clocker.name")
            }
            Text("Only you see this name.").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
        }
        locationField
        if let problem { ProblemNote(problem: problem).dropIn().accessibilityIdentifier("clocker.problem") }
        VStack(spacing: 10) {
            Button { Task { await getCode() } } label: {
                CommandLabel(phase: phase) {
                    HStack(spacing: 8) { Icon("qrCode", size: 18); sameAsShown ? Text("Show the code again") : Text("Get setup code") }
                }
            }
            .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
            .disabled(phase != .idle || store == nil)
            .accessibilityIdentifier("clocker.get")
            StillWorking(busy: phase == .busy)
        }
        .padding(.top, 4)
    }

    private var sameAsShown: Bool {
        shown?.name == name.trimmingCharacters(in: .whitespacesAndNewlines) && shown?.locationId == locationId
    }

    @ViewBuilder private var locationField: some View {
        if let team = team.team.value, team.locations.isEmpty {
            NoLocationNote(text: Text("Add a location first. A tablet belongs to one location."), tone: .warning,
                           identifier: "clocker.addLocation") { await self.team.load() }
                .accessibilityIdentifier("clocker.noLocations")
        } else if let team = team.team.value {
            VStack(alignment: .leading, spacing: 6) {
                Menu {
                    ForEach(team.locations) { item in
                        Button { locationId = item.id; placeError = nil } label: { Text(verbatim: item.name) }
                    }
                } label: {
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Location").font(NV.Font.meta).foregroundStyle(NV.Color.grey)
                            Group { if let name = place(locationId) { Text(verbatim: name) } else { Text("Choose a location") } }
                                .font(NV.Font.rowTitle).foregroundStyle(locationId == nil ? NV.Color.teal : NV.Color.ink)
                                .multilineTextAlignment(.leading)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Icon("caretDown", size: 14).foregroundStyle(NV.Color.chevron)
                    }
                    .padding(.horizontal, NV.Space.inset).padding(.vertical, 10).frame(minHeight: 60)
                    .contentShape(Rectangle())
                }
                .card(padding: 0)
                .overlay(RoundedRectangle(cornerRadius: NV.Radius.card, style: .continuous)
                    .strokeBorder(placeError == nil ? Color.clear : NV.Color.red, lineWidth: 2))
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text("Location"))
                .accessibilityValue(place(locationId).map { Text(verbatim: $0) } ?? Text("Choose a location"))
                .accessibilityAddTraits(.isButton)
                .accessibilityIdentifier("clocker.location")
                if let placeError {
                    Text(verbatim: placeError).font(NV.Font.meta).foregroundStyle(NV.Color.red).fixedSize(horizontal: false, vertical: true)
                }
            }
        } else if case .failed(let error, _) = team.team {
            LoadProblem(error: error, failed: Text("Your locations didn’t load.")) { await team.load() }
        } else {
            RowsSkeleton(rows: 1)
                .card()
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text("Loading your locations"))
        }
    }

    // MARK: The code

    private func ticketView(_ ticket: ClockerTicket) -> some View {
        let hidden = shared || scenePhase != .active || Self.codesHidden
        let where_ = place(ticket.locationId)
        return VStack(alignment: .leading, spacing: 14) {
            VStack(spacing: 16) {
                ZStack {
                    if hidden {
                        VStack(spacing: 8) {
                            Icon("eyeSlash", size: 28).foregroundStyle(NV.Color.grey)
                            Text("Hidden while your screen is shared or NEVORA isn’t in front.")
                                .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).multilineTextAlignment(.center)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(20)
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("clocker.code.hidden")
                    } else if let image = InviteCodeSheet.image(ticket.url) {
                        Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
                            .padding(12)
                            .privacySensitive()
                            .accessibilityLabel(Text("Setup code for \(ticket.deviceName)"))
                            .accessibilityAddTraits(.isImage)
                            .accessibilityIdentifier("clocker.code.image")
                    }
                }
                .frame(width: 248).frame(minHeight: 248) // The hidden note grows at large text sizes instead of spilling out.
                .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(hidden ? NV.Color.card : Color.white))
                .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(NV.Color.shadow.opacity(0.14), lineWidth: 1))
                VStack(spacing: 4) {
                    if let where_ { Text("For \(where_)").font(NV.Font.titleSmall).foregroundStyle(NV.Color.ink).multilineTextAlignment(.center) }
                    Text("Good until \(Format.sentenceEnd(ticket.expiresAt.formatted(date: .omitted, time: .shortened))). It works one time.")
                        .font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2).multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("clocker.code.expiry")
                }
                .frame(maxWidth: .infinity)
                if !hidden { typedCode(ticket, place: where_) }
            }
            .frame(maxWidth: .infinity)
            .card(padding: 18)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("clocker.code")

            VStack(alignment: .leading, spacing: 12) {
                stepLine(1, Text("On the tablet, open the camera."))
                stepLine(2, Text("Point it at this code."))
                stepLine(3, Text("Tap the link, then tap Connect tablet."))
                Notice(tone: .warning, icon: "lock", text: Text("Anyone with this code can connect a tablet to this location. Close it when you’re done."))
                    .padding(.top, 4)
            }
            .card(padding: 16)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("clocker.steps")
            Button { close() } label: { Text("Done") }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityIdentifier("clocker.done")
        }
    }

    /// For a tablet without a camera: the code as text, shown only on request.
    @ViewBuilder private func typedCode(_ ticket: ClockerTicket, place: String?) -> some View {
        VStack(spacing: 8) {
            if showsCode {
                Text(verbatim: ticket.code)
                    .font(.title3.monospaced().weight(.semibold)).foregroundStyle(NV.Color.ink)
                    .textSelection(.disabled)
                    .multilineTextAlignment(.center)
                    .privacySensitive()
                    .accessibilityIdentifier("clocker.code.text")
                    .transition(.inPlace)
                Group {
                    if let place { Text("No camera? On the tablet, open the \(place) Clocker and type this code.") }
                    else { Text("No camera? On the tablet, open this location’s Clocker and type this code.") }
                }
                .font(NV.Font.meta).foregroundStyle(NV.Color.grey).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .transition(.inPlace)
            }
            Button { withMotion { showsCode.toggle() } } label: {
                HStack(spacing: 6) {
                    Icon(showsCode ? "eyeSlash" : "eye", size: 16)
                    showsCode ? Text("Hide code") : Text("Show code")
                }
                .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                .frame(minHeight: NV.target).padding(.horizontal, 12).contentShape(Rectangle())
            }
            .buttonStyle(BareButtonStyle())
            .accessibilityIdentifier("clocker.code.toggle")
        }
        .frame(maxWidth: .infinity)
    }

    private func stepLine(_ number: Int, _ text: Text) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(verbatim: "\(number)").font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal).monospacedDigit()
                .frame(minWidth: 14, alignment: .leading)
                .accessibilityHidden(true)
            text.font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }

    // MARK: After the code

    private func replacementForm(_ tablet: ClockerTablet) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(verbatim: tablet.name).font(NV.Font.bodyStrong)
            Text(verbatim: tablet.locationName).font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2)
            if dropped {
                Notice(tone: .info, icon: "eyeSlash", text: Text("The code left the screen when you left NEVORA. Show it again: it’s the same code until it’s used or expires."))
                    .accessibilityIdentifier("clocker.dropped")
            }
            if let problem { ProblemNote(problem: problem).accessibilityIdentifier("clocker.problem") }
            Button {
                Task {
                    if let rotating { await getReplacement(for: rotating) }
                    else { await reviewReplacement(id: tablet.id) }
                }
            } label: {
                CommandLabel(phase: phase) { dropped ? Text("Show the code again") : Text("Get a new code") }
            }
            .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
            .disabled(phase != .idle || store == nil)
            .accessibilityIdentifier("clocker.replace")
            StillWorking(busy: phase == .busy)
        }
    }

    private func endedView(_ ended: Ended) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            StatePanel(tone: .warning, icon: "timer",
                       title: ended == .expired ? Text("The setup code expired.") : Text("This setup code was already used or has expired."),
                       message: ended == .expired
                           ? Text("The tablet stays on your list. Get a new code from its row on the web, under Clocker tablets.")
                           : Text("If the tablet connected, it’s ready to use. If not, get a new code from its row on the web, under Clocker tablets."))
            if let problem { ProblemNote(problem: problem).accessibilityIdentifier("clocker.problem") }
            VStack(spacing: 10) {
                if let id = deviceId ?? replacement?.id {
                    Button { Task { await reviewReplacement(id: id) } } label: {
                        CommandLabel(phase: phase) { Text("Get a new code") }
                    }
                    .buttonStyle(PrimaryButtonStyle(busy: phase != .idle))
                    .disabled(phase != .idle || store == nil)
                    .accessibilityIdentifier("clocker.replace")
                } else {
                    Button { openURL(app.client.webOrigin.endpoint("/app/settings/clocker")) } label: {
                        HStack(spacing: 8) { Text("Open Clocker tablets"); Icon("external", size: 16) }
                    }
                    .buttonStyle(PrimaryButtonStyle())
                    .accessibilityHint(Text("Opens in Safari"))
                    .accessibilityIdentifier("clocker.web")
                }
                Button { close() } label: { Text("Done") }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("clocker.done")
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("clocker.ended")
    }

    // MARK: Getting it

    private func getCode() async {
        guard let store else { return }
        naming = false
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        nameError = trimmed.isEmpty ? String(localized: "Give the tablet a name.") : nil
        placeError = locationId == nil ? String(localized: "Choose where the tablet will be.") : nil
        guard nameError == nil, placeError == nil, let locationId else { return }
        problem = nil
        phase = .busy
        let result = await store.register(name: trimmed, locationId: locationId)
        switch result {
        case .success(.ready(let made)):
            shown = (trimmed, locationId)
            await show(made)
            return
        case .success(.notShown):
            madeOne = true
            problem = .unconfirmed(String(localized: "The tablet was added, but its code didn’t reach this phone. Tap Show the code again."))
            shown = (trimmed, locationId)
        case .success(.changed):
            madeOne = true
            withMotion { ended = .usedOrExpired }
        case .success(.unknown):
            problem = .unconfirmed(String(localized: "We couldn’t confirm the tablet was added. Try again: it won’t add a second one."))
        case .failure(.offline):
            problem = .offline(String(localized: "You’re offline. No tablet was added. Connect, then try again."))
        case .failure(.denied):
            problem = .refused(String(localized: "You can’t add a tablet to this location."))
        case .failure(.invalid):
            problem = .refused(String(localized: "Check the name and location, then try again."))
        case .failure:
            problem = .unavailable(String(localized: "NEVORA couldn’t add the tablet right now. Try again in a moment."))
        }
        phase = .idle
    }

    private func reviewReplacement(id: String) async {
        guard let store else { return }
        phase = .busy
        problem = nil
        await store.loadTablets()
        phase = .idle
        guard let tablet = store.tablets.value?.first(where: { $0.id == id }) else {
            problem = replacementProblem(store.tablets.error ?? .unavailable)
            return
        }
        if tablet.state == .active {
            confirmedTablet = tablet
            confirmReplacement = true
        } else {
            await getReplacement(for: tablet)
        }
    }

    private func getReplacement(for tablet: ClockerTablet) async {
        guard let store else { return }
        phase = .busy
        ended = nil
        problem = nil
        deviceId = tablet.id
        rotating = tablet
        switch await store.replaceCode(for: tablet) {
        case .success(.ready(let made)):
            await show(made)
            return
        case .success(.changed):
            rotating = nil
            ended = .usedOrExpired
        case .success(.notShown), .success(.unknown):
            problem = .unconfirmed(String(localized: "We couldn’t confirm the new code. Try again."))
        case .failure(let error):
            problem = replacementProblem(error)
        }
        phase = .idle
    }

    private func replacementProblem(_ error: APIError) -> Problem {
        switch error {
        case .offline: .offline(String(localized: "You’re offline. Connect, then try again."))
        case .denied: .refused(String(localized: "You can’t get a new code for this tablet."))
        default: .unavailable(String(localized: "NEVORA couldn’t get a new code. Try again."))
        }
    }

    private func show(_ made: ClockerTicket) async {
        madeOne = true
        deviceId = made.deviceId ?? deviceId
        phase = .done
        try? await Task.sleep(for: .milliseconds(500))
        phase = .idle
        guard !Task.isCancelled else { return }
        withMotion {
            showsCode = false
            dropped = scenePhase == .background
            ticket = dropped ? nil : made
        }
        if !dropped { UIAccessibility.post(notification: .announcement, argument: String(localized: "The setup code is ready.")) }
    }

    /// After ten minutes the code no longer works, so it leaves the screen.
    private func expire() async {
        guard let expiresAt = ticket?.expiresAt else { return }
        let wait = expiresAt.timeIntervalSinceNow
        if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
        guard !Task.isCancelled, ticket?.expiresAt == expiresAt else { return }
        withMotion { ticket = nil; showsCode = false; ended = .expired }
    }

    @MainActor private static var screenShared: Bool {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.screen.isCaptured }.contains(true)
    }
}
