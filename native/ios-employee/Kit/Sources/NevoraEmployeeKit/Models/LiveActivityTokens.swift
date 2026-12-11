import Foundation

// The "On shift" Live Activity's tokens (docs/native/phase-3-plan.md, "Live Activity"). iOS gives the app a push-to-start
// token, and one update token per running activity. NEVORA keeps them against this iPhone's push registration, so each
// one is sent under a challenge signed by the same device key as push sign-up. The routes are new and off by default on
// the server: a 404 means "not offered here", and the app keeps the activity local.

public enum LiveActivityToken: Sendable, Equatable {
    /// Lets NEVORA start the activity when the Clocker records a clock-in.
    case pushToStart(String)
    /// Updates one running activity (break start, break end, clock-out) for one time entry.
    case update(String, timeEntryId: String)

    var operation: String {
        switch self {
        case .pushToStart: "live_activity_start_token"
        case .update: "live_activity_update_token"
        }
    }

    var token: String {
        switch self {
        case .pushToStart(let token), .update(let token, _): token
        }
    }
}

public enum LiveActivityReport: Sendable, Equatable {
    case saved
    /// This server doesn't take Live Activity tokens (the feature is off or not built there yet).
    case notOffered
    /// This iPhone has no push registration, so there is nothing to attach the token to.
    case notRegistered
    case sessionEnded
    /// Offline, throttled or refused: the next launch or token change tries again.
    case failed
}

public extension APIClient {
    /// Sends one token under a signed challenge. `generation` is this iPhone's current push registration.
    func reportLiveActivity(_ token: LiveActivityToken, key: PushKey, generation: String?) async -> LiveActivityReport {
        guard let generation else { return .notRegistered }
        let challenge: NativeChallenge
        do {
            challenge = try await pushChallenge(owner: false, operation: token.operation, key: key, expectedGeneration: generation)
        } catch let failure as PushFailure {
            return Self.report(failure)
        } catch {
            return .failed
        }
        struct Body: Encodable { let challengeId, nonce, token, signature: String; let timeEntryId: String? }
        let signature: Data
        do { signature = try key.sign(challenge.signedBytes(token: token.token)) } catch { return .failed }
        var entry: String?
        if case .update(_, let id) = token { entry = id }
        let body = Body(challengeId: challenge.challengeId, nonce: challenge.nonce, token: token.token,
                        signature: PushCrypto.base64url(signature), timeEntryId: entry)
        let (path, method) = switch token {
        case .pushToStart: ("api/mobile/v1/employee/live-activity/start-token", "PUT")
        case .update: ("api/mobile/v1/employee/live-activity/activity-token", "POST")
        }
        do {
            let (data, status) = try await perform(path, method: method, body: body, authorized: true)
            struct Reply: Decodable { let state: String }
            if status == 200, (try? JSONDecoder.nevora.decode(Reply.self, from: data))?.state == "saved" { return .saved }
            switch status {
            case 404: return .notOffered
            case 401: return .sessionEnded
            case 409: return .notRegistered
            default: return .failed
            }
        } catch APIError.sessionEnded {
            return .sessionEnded
        } catch {
            return .failed
        }
    }

    /// The person turned the Live Activity off on this iPhone: NEVORA forgets its tokens and stops sending.
    func stopLiveActivity() async -> LiveActivityReport {
        do {
            let (_, status) = try await perform("api/mobile/v1/employee/live-activity", method: "DELETE", body: Optional<String>.none, authorized: true)
            switch status {
            case 200, 204: return .saved
            case 404: return .notOffered
            case 401: return .sessionEnded
            default: return .failed
            }
        } catch APIError.sessionEnded {
            return .sessionEnded
        } catch {
            return .failed
        }
    }

    private static func report(_ failure: PushFailure) -> LiveActivityReport {
        switch failure {
        case .unavailable: .notOffered
        case .conflict: .notRegistered
        case .sessionEnded: .sessionEnded
        case .throttled, .offline, .denied, .paused: .failed
        }
    }
}
