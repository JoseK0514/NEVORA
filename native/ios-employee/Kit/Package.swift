// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "NevoraEmployeeKit",
    defaultLocalization: "en",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "NevoraEmployeeKit", targets: ["NevoraEmployeeKit"])],
    targets: [
        .target(name: "NevoraEmployeeKit"),
        .testTarget(name: "NevoraEmployeeKitTests", dependencies: ["NevoraEmployeeKit"]),
    ]
)
