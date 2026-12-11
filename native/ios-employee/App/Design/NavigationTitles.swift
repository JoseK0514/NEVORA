import UIKit

/// Pushed screens' titles in Inter, like the rest of NEVORA (defect E-04: the system bar drew them in SF Pro). Bold for
/// large titles, semibold inline, both scaled with Dynamic Type. Colour and background stay the system's.
enum NavigationTitles {
    static func apply() {
        let bar = UINavigationBar.appearance()
        bar.largeTitleTextAttributes = [.font: inter(30, .bold, style: .largeTitle)]
        bar.titleTextAttributes = [.font: inter(17, .semibold, style: .headline)]
    }

    /// Inter is one variable font, so the weight is set on its weight axis as well as its traits.
    static func inter(_ size: CGFloat, _ weight: UIFont.Weight, style: UIFont.TextStyle) -> UIFont {
        let axis = 0x77676874 // 'wght'
        let value: CGFloat = weight == .bold ? 700 : weight == .semibold ? 600 : 400
        let descriptor = UIFontDescriptor(fontAttributes: [
            .family: "Inter",
            .traits: [UIFontDescriptor.TraitKey.weight: weight],
            UIFontDescriptor.AttributeName(rawValue: "NSCTFontVariationAttribute"): [axis: value],
        ])
        return UIFontMetrics(forTextStyle: style).scaledFont(for: UIFont(descriptor: descriptor, size: size))
    }
}
