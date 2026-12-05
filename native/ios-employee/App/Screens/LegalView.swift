import SwiftUI
import NevoraEmployeeKit

/// Privacy Policy, Terms of Use, Help and Account deletion, read inside the app. The words come from the same documents
/// as the public web pages the App Store links to (GET /legal/{slug}), so they can't drift apart, and a policy update
/// needs no app release. A link to another policy opens it here; email opens Mail; anything else opens the web.
struct LegalSheet: View {
    let slug: LegalDocument.Slug
    @Environment(\.dismiss) private var dismiss
    @State private var path: [LegalDocument.Slug] = []

    var body: some View {
        NavigationStack(path: $path) {
            LegalPage(slug: slug, close: { dismiss() }, open: { path.append($0) })
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: LegalDocument.Slug.self) { next in
                    LegalPage(slug: next, close: { dismiss() }, open: { path.append($0) })
                        .navigationBarTitleDisplayMode(.inline)
                }
        }
        .tint(NV.Color.teal)
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(28)
    }
}

/// Documents already read this launch open at once; a reopen still refreshes them.
@MainActor private enum LegalCache { static var documents: [LegalDocument.Slug: LegalDocument] = [:] }

struct LegalPage: View {
    let slug: LegalDocument.Slug
    let close: () -> Void
    let open: (LegalDocument.Slug) -> Void
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @Environment(\.locale) private var locale
    @State private var state: Loadable<LegalDocument> = .idle

    var body: some View {
        SheetScaffold(title: title, close: close) {
            if let doc = state.value {
                document(doc)
            } else if state.error != nil {
                StatePanel(tone: .warning, title: Text("This page didn’t load."),
                           message: Text("Check your connection and try again, or read it on the web."),
                           actionTitle: "Try again") { await load() }
                Button { openURL(app.client.origin.endpoint(slug.webPath)) } label: {
                    HStack(spacing: 6) { Text("Open on the web"); Icon("external", size: 14) }
                        .font(NV.Font.bodySmallStrong).foregroundStyle(NV.Color.teal)
                        .frame(maxWidth: .infinity, minHeight: NV.target)
                }
                .accessibilityHint(Text("Opens in Safari"))
            } else {
                skeleton
            }
        }
        .task { await load() }
        .animation(Motion.arrive, value: state.value == nil)
        .accessibilityIdentifier("legal.\(slug.rawValue)")
    }

    private var title: Text {
        switch slug {
        case .privacy: Text("Privacy Policy")
        case .terms: Text("Terms of Use")
        case .support: Text("Help")
        case .accountDeletion: Text("Account deletion")
        }
    }

    private func load() async {
        if let cached = LegalCache.documents[slug] { state = .loaded(cached) }
        state = .loading(previous: state.value)
        do {
            let doc = try await app.client.legal(slug)
            LegalCache.documents[slug] = doc
            state = .loaded(doc)
        } catch let error as APIError {
            state = .failed(error, previous: state.value)
        } catch {
            state = .failed(.unavailable, previous: state.value)
        }
    }

    @ViewBuilder private func document(_ doc: LegalDocument) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: doc.summary).font(NV.Font.body).foregroundStyle(NV.Color.ink2)
            if let effective = doc.effectiveDate {
                Text("Effective \(effective)").font(NV.Font.caption).foregroundStyle(NV.Color.grey)
            }
            // The policies are published in English only; say so rather than switch languages mid-screen.
            if locale.language.languageCode?.identifier != "en" {
                Text("This document is in English.").font(NV.Font.caption).foregroundStyle(NV.Color.grey)
            }
        }
        VStack(alignment: .leading, spacing: 22) {
            ForEach(Array(doc.sections.enumerated()), id: \.offset) { _, section in
                VStack(alignment: .leading, spacing: 8) {
                    Text(verbatim: section.heading).font(NV.Font.cardTitle).foregroundStyle(NV.Color.ink)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(Array(section.blocks.enumerated()), id: \.offset) { _, block in blockView(block) }
                }
            }
        }
        .padding(.top, 10)
        .environment(\.openURL, OpenURLAction { url in follow(url) })
        .transition(.opacity)
    }

    @ViewBuilder private func blockView(_ block: LegalDocument.Block) -> some View {
        switch block {
        case .paragraph(let runs):
            paragraph(runs)
        case .list(let items):
            VStack(alignment: .leading, spacing: 6) {
                ForEach(Array(items.enumerated()), id: \.offset) { _, runs in
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Circle().fill(NV.Color.teal).frame(width: 5, height: 5).alignmentGuide(.firstTextBaseline) { $0[.bottom] + 4 }
                            .accessibilityHidden(true)
                        paragraph(runs)
                    }
                }
            }
            .padding(.leading, 2)
        }
    }

    private func paragraph(_ runs: [LegalDocument.Run]) -> some View {
        Text(attributed(runs)).font(NV.Font.body).foregroundStyle(NV.Color.ink).lineSpacing(3)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Links carry their href behind a private scheme so a tap comes back to follow() instead of leaving the app.
    private func attributed(_ runs: [LegalDocument.Run]) -> AttributedString {
        runs.reduce(into: AttributedString()) { result, run in
            var piece = AttributedString(run.text)
            if run.strong == true { piece.font = NV.Font.bodyStrong }
            if let href = run.href, let url = URL(string: "nevora-legal:" + href) {
                piece.link = url
                piece.foregroundColor = NV.Color.teal
                piece.font = NV.Font.bodyStrong
            }
            result.append(piece)
        }
    }

    private func follow(_ url: URL) -> OpenURLAction.Result {
        let href = url.absoluteString.replacingOccurrences(of: "nevora-legal:", with: "")
        switch LegalLink(href: href) {
        case .document(let next) where next == slug: return .handled
        case .document(let next): open(next); return .handled
        case .mail(let mail): return .systemAction(mail)
        case .web(let path): return .systemAction(app.client.origin.endpoint(path))
        case nil: return .discarded
        }
    }

    private var skeleton: some View {
        VStack(alignment: .leading, spacing: 12) {
            Bone(width: 260, height: 16)
            Bone(width: 140, height: 11)
            ForEach(0..<3, id: \.self) { _ in
                VStack(alignment: .leading, spacing: 9) {
                    Bone(width: 170, height: 18).padding(.top, 14)
                    Bone(height: 13); Bone(height: 13); Bone(width: 210, height: 13)
                }
            }
        }
        .modifier(Shimmer())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Loading"))
    }
}
