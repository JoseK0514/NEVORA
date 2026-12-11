import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// The system Paste control at full button size. SwiftUI's PasteButton keeps its compact 34pt height whatever control
/// size it's given; this wraps UIPasteControl, which reads the clipboard only when the person taps it (no "Allow Paste"
/// prompt) and can be sized like the app's other buttons: full width, at least 48pt high, teal capsule. It grows with
/// the text size: at a fixed 48 pt the control dropped its label at the largest sizes (independent review, Dec 9, 2026).
struct PasteLinkButton: View {
    let identifier: String
    let pasted: ([String]) -> Void
    /// One line of the label at this text size (22 pt at the default size), plus the button's padding.
    @ScaledMetric(relativeTo: .body) private var line: CGFloat = 22

    var body: some View {
        PasteControl(identifier: identifier, pasted: pasted, height: max(NV.touch, line + 26))
            .frame(maxWidth: .infinity)
    }
}

private struct PasteControl: UIViewRepresentable {
    let identifier: String
    let pasted: ([String]) -> Void
    let height: CGFloat

    func makeUIView(context: Context) -> PasteHost {
        let host = PasteHost()
        host.pasted = pasted
        let configuration = UIPasteControl.Configuration()
        configuration.displayMode = .iconAndLabel
        configuration.cornerStyle = .fixed // The primary button's 10 pt corners, so the two read as one family.
        configuration.cornerRadius = NV.Radius.button
        configuration.baseBackgroundColor = UIColor(NV.Color.teal)
        configuration.baseForegroundColor = .white
        let control = UIPasteControl(configuration: configuration)
        control.target = host
        control.accessibilityIdentifier = identifier
        control.translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(control)
        NSLayoutConstraint.activate([
            control.leadingAnchor.constraint(equalTo: host.leadingAnchor),
            control.trailingAnchor.constraint(equalTo: host.trailingAnchor),
            control.topAnchor.constraint(equalTo: host.topAnchor),
            control.bottomAnchor.constraint(equalTo: host.bottomAnchor),
        ])
        return host
    }

    func updateUIView(_ host: PasteHost, context: Context) { host.pasted = pasted }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: PasteHost, context: Context) -> CGSize? {
        CGSize(width: proposal.width ?? 320, height: height)
    }
}

/// The paste target: accepts text and links, and hands back every string it could read.
final class PasteHost: UIView {
    var pasted: ([String]) -> Void = { _ in }

    override init(frame: CGRect) {
        super.init(frame: frame)
        pasteConfiguration = UIPasteConfiguration(acceptableTypeIdentifiers: [UTType.url.identifier, UTType.plainText.identifier, UTType.text.identifier])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func canPaste(_ itemProviders: [NSItemProvider]) -> Bool { true }

    override func paste(itemProviders: [NSItemProvider]) {
        Task { @MainActor in
            var texts: [String] = []
            for provider in itemProviders {
                if let text = await Self.load(provider) { texts.append(text) }
            }
            pasted(texts)
        }
    }

    /// A copied link usually comes as a URL and as plain text; either is enough.
    private static func load(_ provider: NSItemProvider) async -> String? {
        if provider.canLoadObject(ofClass: URL.self), let url = await object(URL.self, from: provider) { return url.absoluteString }
        if provider.canLoadObject(ofClass: String.self), let text = await object(String.self, from: provider) { return text }
        return nil
    }

    private static func object<T: _ObjectiveCBridgeable & Sendable>(_ type: T.Type, from provider: NSItemProvider) async -> T? where T._ObjectiveCType: NSItemProviderReading {
        await withCheckedContinuation { done in
            _ = provider.loadObject(ofClass: type) { value, _ in done.resume(returning: value) }
        }
    }
}
