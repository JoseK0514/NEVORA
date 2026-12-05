import Foundation
@testable import NevoraEmployeeKit

final class StubTransport: HTTPTransport, @unchecked Sendable {
    struct Call { let method: String; let path: String; let headers: [String: String]; let body: Data? }
    private let lock = NSLock()
    private var routes: [String: (Int, String)] = [:]
    private(set) var calls: [Call] = []
    var offline = false

    func on(_ method: String, _ path: String, _ status: Int, _ json: String) { lock.withLock { routes["\(method) \(path)"] = (status, json) } }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        if offline { throw URLError(.notConnectedToInternet) }
        let key = "\(request.httpMethod ?? "GET") \(request.url!.path)"
        let (status, json): (Int, String) = lock.withLock {
            calls.append(Call(method: request.httpMethod ?? "GET", path: request.url!.path, headers: request.allHTTPHeaderFields ?? [:], body: request.httpBody))
            return routes[key] ?? (404, #"{"state":"not_found"}"#)
        }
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
