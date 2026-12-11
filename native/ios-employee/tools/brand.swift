// Derives the native brand assets from the official web files, with the same cutout the web BrandWordmark uses
// (alpha = 1.08 × (1 − red), white knocked out; the cyan A kept from a fixed rectangle). Run from native/ios-employee:
//   swift tools/brand.swift
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let repo = URL(fileURLWithPath: "../..")
let assets = URL(fileURLWithPath: "App/Assets.xcassets/Brand")

func load(_ path: String) -> CGImage {
    let src = CGImageSourceCreateWithURL(repo.appendingPathComponent(path) as CFURL, nil)!
    return CGImageSourceCreateImageAtIndex(src, 0, nil)!
}

func rgba(_ image: CGImage) -> (UnsafeMutablePointer<UInt8>, Int, Int) {
    let w = image.width, h = image.height
    let data = UnsafeMutablePointer<UInt8>.allocate(capacity: w * h * 4)
    let ctx = CGContext(data: data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    return (data, w, h)
}

func write(_ data: UnsafeMutablePointer<UInt8>, _ w: Int, _ h: Int, crop: CGRect, to name: String, template: Bool) {
    let ctx = CGContext(data: data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let image = ctx.makeImage()!.cropping(to: crop)!
    let folder = assets.appendingPathComponent("\(name).imageset")
    try! FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let dest = CGImageDestinationCreateWithURL(folder.appendingPathComponent("\(name).png") as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, image, nil)
    CGImageDestinationFinalize(dest)
    let props = template ? #","properties":{"template-rendering-intent":"template"}"# : ""
    try! #"{"images":[{"filename":"\#(name).png","idiom":"universal","scale":"3x"}],"info":{"author":"xcode","version":1}\#(props)}"#
        .write(to: folder.appendingPathComponent("Contents.json"), atomically: true, encoding: .utf8)
}

// Wordmark: 907×122 source, visible ink 5,4 → 895×112 (the web viewBox). Cyan A rectangle: 812,74 43×42 (top-left origin).
let wordmark = load("public/images/nevora-wordmark.png")
let (ink, w, h) = rgba(wordmark)
let (accent, _, _) = rgba(wordmark)
for y in 0..<h { for x in 0..<w {
    let i = (y * w + x) * 4
    let r = Double(ink[i]) / 255
    let alpha = min(1, max(0, 1.08 * (1 - r)))
    let inCyan = x >= 812 && x < 855 && y >= 74 && y < 116
    // Ink layer: black glyphs (tinted at runtime), cyan A removed.
    let a1 = inCyan ? 0 : UInt8(alpha * 255)
    ink[i] = 0; ink[i + 1] = 0; ink[i + 2] = 0; ink[i + 3] = a1
    // Accent layer: the original cyan A only, premultiplied.
    let a2 = inCyan ? alpha : 0
    accent[i] = UInt8(Double(accent[i]) * a2); accent[i + 1] = UInt8(Double(accent[i + 1]) * a2)
    accent[i + 2] = UInt8(Double(accent[i + 2]) * a2); accent[i + 3] = UInt8(a2 * 255)
} }
let crop = CGRect(x: 5, y: 4, width: 895, height: 112)
write(ink, w, h, crop: crop, to: "WordmarkInk", template: true)
write(accent, w, h, crop: crop, to: "WordmarkAccent", template: false)

try! #"{"info":{"author":"xcode","version":1},"properties":{"provides-namespace":true}}"#.write(to: assets.appendingPathComponent("Contents.json"), atomically: true, encoding: .utf8)
print("Brand assets written")
