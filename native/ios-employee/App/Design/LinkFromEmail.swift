import SwiftUI

/// The one way to bring a link from an email into the app (reset, sign-up, invitation): what was sent in plain words,
/// three short numbered steps on one card with Paste as its only solid action, and typing the link kept out of the way
/// until someone asks for it (Jose, Dec 11, 2026: cleaner and more premium).
struct LinkFromEmail<Footer: View>: View {
    /// What was sent, or what to look for; the screen's main line.
    let lead: Text
    var detail: Text? = nil
    /// The lead's identifier, so tests can tell "sent" from "already have a link".
    var leadId: String
    let ids: Ids
    /// The field's spoken name ("Reset link").
    let fieldName: Text
    @Binding var link: String
    var busy = false
    let pasted: ([String]) -> Void
    let submit: () -> Void
    @ViewBuilder var footer: Footer

    struct Ids { let paste, type, field, submit: String }

    @State private var typing = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 6) {
                lead.font(NV.Font.bodyStrong).foregroundStyle(NV.Color.ink)
                if let detail { detail.font(NV.Font.bodySmall).foregroundStyle(NV.Color.ink2) }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 4)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier(leadId)

            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 12) {
                    StepLine(number: 1, text: Text("Open the email from NEVORA."))
                    StepLine(number: 2, text: Text("Press and hold the link, then choose Copy Link."))
                    StepLine(number: 3, text: Text("Come back here and tap Paste."))
                }
                PasteLinkButton(identifier: ids.paste, pasted: pasted)
                if typing {
                    Rectangle().fill(NV.Color.line).frame(height: 1).accessibilityHidden(true)
                    FieldBox(label: "Link from the email") {
                        TextField("", text: $link, axis: .vertical).lineLimit(1...3)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .focused($focused).submitLabel(.go).onSubmit(go)
                            .accessibilityLabel(fieldName).accessibilityIdentifier(ids.field)
                    }
                    // Always on: an empty field takes the cursor, a wrong link says what to do.
                    Button(action: go) { CommandLabel(phase: busy ? .busy : .idle) { Text("Continue") } }
                        .buttonStyle(SecondaryButtonStyle())
                        .disabled(busy)
                        .accessibilityIdentifier(ids.submit)
                    StillWorking(busy: busy)
                }
            }
            .card(padding: 18)

            // Apart enough that two links wrapped at the largest text still read as two.
            VStack(spacing: 10) {
                if !typing {
                    Button { typing = true; Task { @MainActor in focused = true } } label: {
                        Text("Enter the link instead").foregroundStyle(NV.Color.teal)
                            .padding(.horizontal, 12).frame(minHeight: NV.target).contentShape(Rectangle())
                    }
                    .accessibilityIdentifier(ids.type)
                }
                footer
            }
            .font(NV.Font.bodySmallStrong)
            .frame(maxWidth: .infinity)
        }
        .motion(Motion.arrive, value: typing)
    }

    private func go() {
        if link.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { focused = true } else { submit() }
    }
}

/// One numbered step: a teal figure on the first line, the words beside it.
private struct StepLine: View {
    let number: Int
    let text: Text
    @ScaledMetric(relativeTo: .body) private var column: CGFloat = 18
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(verbatim: "\(number)").font(NV.Font.bodyStrong).monospacedDigit().foregroundStyle(NV.Color.teal)
                .frame(minWidth: column, alignment: .leading)
                .accessibilityHidden(true)
            text.font(NV.Font.body).foregroundStyle(NV.Color.ink).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(Text("Step \(number): ") + text)
    }
}
