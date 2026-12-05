import Foundation

/// A screen's data: what's on screen stays while a refresh runs, so pull-to-refresh and returning to the app never
/// flash an empty state.
public enum Loadable<Value: Equatable & Sendable>: Equatable, Sendable {
    case idle
    case loading(previous: Value?)
    case loaded(Value)
    case failed(APIError, previous: Value?)

    public var value: Value? {
        switch self {
        case .idle: nil
        case .loading(let previous): previous
        case .loaded(let value): value
        case .failed(_, let previous): previous
        }
    }

    public var isLoading: Bool { if case .loading = self { true } else { false } }
    public var error: APIError? { if case .failed(let error, _) = self { error } else { nil } }
}
