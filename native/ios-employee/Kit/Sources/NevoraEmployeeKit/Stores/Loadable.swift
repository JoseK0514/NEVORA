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

    /// After a read that was cancelled (the screen went away, a newer pull replaced it): back to what showed before it
    /// started. Not an error, and never left loading; with nothing loaded yet it's idle, so the next look loads again.
    public static func cancelled(previous: Value?) -> Loadable { previous.map { .loaded($0) } ?? .idle }

    public var isLoading: Bool { if case .loading = self { true } else { false } }
    public var error: APIError? { if case .failed(let error, _) = self { error } else { nil } }
}
