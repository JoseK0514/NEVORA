import Foundation
import Observation

/// Breaks and time off for the Owner (Dec 10, 2026): the break types Clocker offers (GET/POST /owner/break-types) and
/// the time-off policies (GET/POST /owner/time-off/policies). A break type's minutes are a reference for the timer,
/// never a rule that ends a break or changes pay. A policy's earn rate and carryover cap are read only here; the server
/// keeps them as the web set them.
public struct BreakType: Decodable, Equatable, Sendable, Identifiable, Hashable {
    public enum Category: String, Codable, Sendable, CaseIterable, Hashable { case rest = "REST", meal = "MEAL", other = "OTHER" }
    public let id: String
    public let name: String
    public let category: Category
    public let targetMinutes: Int?
    public let active: Bool
    public let version: Int

    public init(id: String, name: String, category: Category, targetMinutes: Int?, active: Bool, version: Int) {
        self.id = id; self.name = name; self.category = category; self.targetMinutes = targetMinutes; self.active = active; self.version = version
    }
}

/// A new break type, or an edit at the version on screen. One operation ID per sheet, so Save again after an unknown
/// answer is the same request.
public struct BreakTypeDraft: Equatable, Sendable, Encodable {
    public static let nameLimit = 80
    public let operationId: UUID
    public let id: String?
    public let expectedVersion: Int
    public var name: String
    public var category: BreakType.Category
    public var targetMinutes: Int?
    public var active: Bool

    public init(editing type: BreakType? = nil, operationId: UUID = UUID()) {
        self.operationId = operationId
        id = type?.id
        expectedVersion = type?.version ?? 0
        name = type?.name ?? ""
        category = type?.category ?? .rest
        targetMinutes = type?.targetMinutes
        active = type?.active ?? true
    }

    public enum Problem: Equatable, Sendable { case name, minutes }
    public var problem: Problem? {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty || trimmed.count > Self.nameLimit { return .name }
        if let targetMinutes, !(1...1440).contains(targetMinutes) { return .minutes }
        return nil
    }

    enum CodingKeys: String, CodingKey { case operationId, id, expectedVersion, name, category, targetMinutes, active }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operationId.uuidString.lowercased(), forKey: .operationId)
        if let id { try c.encode(id, forKey: .id) } else { try c.encodeNil(forKey: .id) }
        try c.encode(expectedVersion, forKey: .expectedVersion)
        try c.encode(name.trimmingCharacters(in: .whitespacesAndNewlines), forKey: .name)
        try c.encode(category, forKey: .category)
        if let targetMinutes { try c.encode(targetMinutes, forKey: .targetMinutes) } else { try c.encodeNil(forKey: .targetMinutes) }
        try c.encode(active, forKey: .active)
    }
}

public struct TimeOffPolicy: Decodable, Equatable, Sendable, Identifiable, Hashable {
    public let code: String
    public let revision: Int
    public let label: String
    public let enabled: Bool
    public let fullDayMinutes: Int
    /// Earned per 100 hours worked, in minutes; 0 earns nothing. Read only on the phone.
    public let earnedMinutesPer100Hours: Int
    /// The most that carries into a new year, in minutes; 0 carries nothing. Read only on the phone.
    public let carryoverCapMinutes: Int
    public var id: String { code }

    public init(code: String, revision: Int, label: String, enabled: Bool, fullDayMinutes: Int, earnedMinutesPer100Hours: Int = 0, carryoverCapMinutes: Int = 0) {
        self.code = code; self.revision = revision; self.label = label; self.enabled = enabled; self.fullDayMinutes = fullDayMinutes
        self.earnedMinutesPer100Hours = earnedMinutesPer100Hours; self.carryoverCapMinutes = carryoverCapMinutes
    }
}

/// What the phone may change on a policy: its name, how long a full day is, and whether it's on.
public struct TimeOffPolicyDraft: Equatable, Sendable, Encodable {
    public static let labelLimit = 80
    public let operationId: UUID
    public let code: String
    public let expectedRevision: Int
    public var label: String
    public var enabled: Bool
    public var fullDayMinutes: Int

    public init(editing policy: TimeOffPolicy, operationId: UUID = UUID()) {
        self.operationId = operationId
        code = policy.code; expectedRevision = policy.revision
        label = policy.label; enabled = policy.enabled; fullDayMinutes = policy.fullDayMinutes
    }

    public var isValid: Bool {
        let trimmed = label.trimmingCharacters(in: .whitespacesAndNewlines)
        return !trimmed.isEmpty && trimmed.count <= Self.labelLimit && (1...1440).contains(fullDayMinutes)
    }

    enum CodingKeys: String, CodingKey { case operationId, code, expectedRevision, label, enabled, fullDayMinutes }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operationId.uuidString.lowercased(), forKey: .operationId)
        try c.encode(code, forKey: .code)
        try c.encode(expectedRevision, forKey: .expectedRevision)
        try c.encode(label.trimmingCharacters(in: .whitespacesAndNewlines), forKey: .label)
        try c.encode(enabled, forKey: .enabled)
        try c.encode(fullDayMinutes, forKey: .fullDayMinutes)
    }
}

struct BreakTypesReply: Decodable { let breakTypes: [BreakType] }
struct PoliciesReply: Decodable { let policies: [TimeOffPolicy] }

extension APIClient {
    static let breakTypesPath = "api/mobile/v1/owner/break-types"
    static let policiesPath = "api/mobile/v1/owner/time-off/policies"

    /// Throws `.notFound` while the Breaks module is off.
    public func breakTypes() async throws -> [BreakType] { try await (get(Self.breakTypesPath) as BreakTypesReply).breakTypes }
    public func saveBreakType(_ draft: BreakTypeDraft) async throws -> CommandOutcome { try await command(Self.breakTypesPath, body: draft) }
    public func timeOffPolicies() async throws -> [TimeOffPolicy] { try await (get(Self.policiesPath) as PoliciesReply).policies }
    public func saveTimeOffPolicy(_ draft: TimeOffPolicyDraft) async throws -> CommandOutcome { try await command(Self.policiesPath, body: draft) }
}

@MainActor @Observable
public final class OwnerPoliciesStore {
    public private(set) var breakTypes: Loadable<[BreakType]> = .idle
    /// The Breaks module is off for the company.
    public private(set) var breaksOff = false
    public private(set) var policies: Loadable<[TimeOffPolicy]> = .idle
    public private(set) var saving = false
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func loadBreakTypes() async {
        breakTypes = .loading(previous: breakTypes.value)
        do { breakTypes = .loaded(try await app.client.breakTypes()); breaksOff = false }
        catch APIError.notFound { breaksOff = true; breakTypes = .loaded([]) }
        catch let error as APIError { app.handle(error); breakTypes = .failed(error, previous: breakTypes.value) }
        catch is CancellationError { breakTypes = .cancelled(previous: breakTypes.value) }
        catch { breakTypes = .failed(.unavailable, previous: breakTypes.value) }
    }

    public func loadPolicies() async {
        policies = .loading(previous: policies.value)
        do { policies = .loaded(try await app.client.timeOffPolicies()) }
        catch let error as APIError { app.handle(error); policies = .failed(error, previous: policies.value) }
        catch is CancellationError { policies = .cancelled(previous: policies.value) }
        catch { policies = .failed(.unavailable, previous: policies.value) }
    }

    /// Sends the draft as it is; after an unknown answer the screen sends the same draft again.
    public func save(_ draft: BreakTypeDraft) async -> Result<CommandOutcome, APIError> {
        await saving { try await self.app.client.saveBreakType(draft) } reload: { await self.loadBreakTypes() }
    }

    public func save(_ draft: TimeOffPolicyDraft) async -> Result<CommandOutcome, APIError> {
        await saving { try await self.app.client.saveTimeOffPolicy(draft) } reload: { await self.loadPolicies() }
    }

    private func saving(_ send: () async throws -> CommandOutcome, reload: () async -> Void) async -> Result<CommandOutcome, APIError> {
        guard !saving else { return .failure(.invalid) }
        saving = true
        defer { saving = false }
        let result: Result<CommandOutcome, APIError>
        do { result = .success(try await send()) }
        catch let error as APIError { app.handle(error); result = .failure(error) }
        catch { result = .failure(.unavailable) }
        if case .success(let outcome) = result, outcome != .unknown { await reload() }
        if case .failure(let error) = result, error == .notFound { await reload() }
        return result
    }
}
