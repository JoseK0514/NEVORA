import Foundation
@testable import NevoraEmployeeKit

final class StubTransport: HTTPTransport, @unchecked Sendable {
    struct Call {
        let method: String; let path: String; let headers: [String: String]; let body: Data?; var host: String = ""; var query: String? = nil
        var json: [String: Any] { body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:] }
    }
    private let lock = NSLock()
    private var routes: [String: (Int, String)] = [:]
    /// Replies given once each, in order, before the route's standing reply.
    private var queued: [String: [(Int, String)]] = [:]
    /// Paths that fail as if the connection dropped, once each.
    private var drops: [String: Int] = [:]
    private(set) var calls: [Call] = []
    /// Routes whose replies wait until `release`, to put a request in flight while something else happens.
    private var holding: Set<String> = []
    var offline = false
    /// Paths whose next request ends as cancelled (URLError.cancelled), once each.
    private var cancels: Set<String> = []
    /// Routes whose next request alone waits until `releaseHeld`, so an earlier read can answer after a later one.
    private var holdNextKeys: Set<String> = []
    private var releasedKeys: Set<String> = []

    func on(_ method: String, _ path: String, _ status: Int, _ json: String) { lock.withLock { routes["\(method) \(path)"] = (status, json) } }
    func then(_ method: String, _ path: String, _ status: Int, _ json: String) { lock.withLock { queued["\(method) \(path)", default: []].append((status, json)) } }
    func drop(_ method: String, _ path: String, times: Int = 1) { lock.withLock { drops["\(method) \(path)"] = times } }
    func calls(_ path: String) -> [Call] { lock.withLock { calls.filter { $0.path == path } } }
    func cancel(_ method: String, _ path: String) { _ = lock.withLock { cancels.insert("\(method) \(path)") } }
    func hold(_ method: String, _ path: String) { _ = lock.withLock { holding.insert("\(method) \(path)") } }
    func release(_ method: String, _ path: String) { _ = lock.withLock { holding.remove("\(method) \(path)") } }
    func holdNext(_ method: String, _ path: String) { _ = lock.withLock { holdNextKeys.insert("\(method) \(path)") } }
    func releaseHeld(_ method: String, _ path: String) { _ = lock.withLock { releasedKeys.insert("\(method) \(path)") } }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        if offline { throw URLError(.notConnectedToInternet) }
        let key = "\(request.httpMethod ?? "GET") \(request.url!.path)"
        if lock.withLock({ cancels.remove(key) != nil }) { throw URLError(.cancelled) }
        let reply: (Int, String)? = lock.withLock {
            let host = (request.url!.host ?? "") + (request.url!.port.map { ":\($0)" } ?? "")
            calls.append(Call(method: request.httpMethod ?? "GET", path: request.url!.path, headers: request.allHTTPHeaderFields ?? [:], body: request.httpBody, host: host, query: request.url!.query))
            if let left = drops[key], left > 0 { drops[key] = left - 1; return nil }
            if var list = queued[key], !list.isEmpty { let first = list.removeFirst(); queued[key] = list; return first }
            return routes[key] ?? (404, #"{"state":"not_found"}"#)
        }
        while lock.withLock({ holding.contains(key) }) { try await Task.sleep(for: .milliseconds(5)) }
        if lock.withLock({ holdNextKeys.remove(key) != nil }) {
            while !lock.withLock({ releasedKeys.remove(key) != nil }) { try await Task.sleep(for: .milliseconds(5)) }
        }
        guard let reply else { throw URLError(.networkConnectionLost) }
        let (status, json) = reply
        return (Data(json.utf8), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!)
    }
}

enum Fixtures {
    static let token = String(repeating: "A", count: 43)
    static let signIn = #"{"apiVersion":1,"state":"signed_in","token":"\#(token)","expiresAt":"2026-12-19T10:00:00.000Z","employee":{"id":"AUDIT-E","firstName":"Alexandra","lastName":"Rivera","role":"EMPLOYEE"}}"#
    static let me = #"{"apiVersion":1,"state":"ready","employee":{"id":"AUDIT-E","firstName":"Alexandra","lastName":"Rivera","role":"EMPLOYEE"},"profile":{"name":"Alexandra Rivera","role":"Employee","workspace":"Northside QA Workforce","timeZone":"America/Puerto_Rico","locations":["Main Office"],"email":null,"phone":null},"savedLanguage":null,"features":{"timeOff":true,"shiftChanges":true,"availability":true,"companyUpdates":false,"pushNotifications":false},"release":"first"}"#
    static let ownerMe = #"{"apiVersion":1,"state":"ready","employee":{"id":"QAOWNER","firstName":"Marisol","lastName":"Vega","role":"OWNER"},"profile":{"name":"Marisol Vega","role":"Owner","workspace":"Northside QA Workforce","timeZone":"America/Puerto_Rico","locations":["Main Office","West Office"],"locationScope":"all","email":"owner@example.invalid","phone":null},"savedLanguage":null,"release":"first"}"#
    static func week(_ start: String, current: String = "2026-12-07") -> String {
        #"{"apiVersion":1,"state":"published","weekStart":"\#(start)","currentWeekStart":"\#(current)","timeZone":"America/Puerto_Rico","shifts":[{"id":"s1","date":"\#(start)","startTime":"09:00","endTime":"17:00","locationId":"loc-1","locationName":"Main","locationAddress":null,"positionName":"Barista","designatedLead":false,"calloutApproved":false},{"id":"s2","date":"\#(start)","startTime":"22:00","endTime":"02:00","locationId":"loc-1","locationName":"Main","locationAddress":null,"positionName":null,"designatedLead":false,"calloutApproved":true}],"unpublishedLocations":[],"acknowledgement":{"acknowledged":false,"needed":true},"changedShiftCount":0,"revision":"rev-\#(start)"}"#
    }
    static let ended = #"{"apiVersion":1,"state":"session_ended"}"#
}
