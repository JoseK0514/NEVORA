import Foundation
import Network

/// The moments the phone gets a usable connection back after having none, so requests made with no signal go out.
enum NetworkReturns {
    static func events() -> AsyncStream<Void> {
        AsyncStream { continuation in
            let monitor = NWPathMonitor()
            let queue = DispatchQueue(label: "nevora.network-returns")
            let last = Last()
            monitor.pathUpdateHandler = { path in
                let online = path.status == .satisfied
                // Only a change from offline to online; the first reading just sets the starting point.
                if online, last.online == false { continuation.yield() }
                last.online = online
            }
            continuation.onTermination = { _ in monitor.cancel() }
            monitor.start(queue: queue)
        }
    }

    /// The last reading, touched only on the monitor's own queue.
    private final class Last: @unchecked Sendable { var online: Bool? }
}
