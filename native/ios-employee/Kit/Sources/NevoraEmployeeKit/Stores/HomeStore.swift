import Foundation
import Observation

@MainActor @Observable
public final class HomeStore {
    public private(set) var home: Loadable<Home> = .idle
    /// When Home last came back from the server; shown as "Updated 10:46 PM".
    public private(set) var updatedAt: Date?
    let app: AppModel

    /// Coworkers for the shift Home shows, and which shift they belong to.
    public private(set) var coworkers: Loadable<ShiftCoworkers> = .idle
    public private(set) var coworkersShift: String?

    public init(app: AppModel) { self.app = app }

    /// The shift Home leads with: the one running now, otherwise the next.
    public var shownShift: Shift? { home.value.flatMap { $0.currentShift ?? $0.nextShift } }

    /// Loads coworkers for the shift Home shows. A different shift starts from nothing, so no one is listed under the
    /// wrong shift; the same shift keeps what it had while it refreshes.
    public func loadCoworkers() async {
        guard let shift = shownShift else { coworkers = .idle; coworkersShift = nil; return }
        if coworkersShift != shift.id { coworkers = .idle; coworkersShift = shift.id }
        coworkers = .loading(previous: coworkers.value)
        do {
            let read = try await app.client.coworkers(shift: shift.id)
            guard coworkersShift == shift.id else { return }
            coworkers = .loaded(read)
        } catch let error as APIError {
            app.handle(error)
            guard coworkersShift == shift.id else { return }
            coworkers = .failed(error, previous: coworkers.value)
        } catch is CancellationError {
            coworkers = .cancelled(previous: coworkers.value)
        } catch {
            coworkers = .failed(.unavailable, previous: coworkers.value)
        }
    }

    public func load() async {
        home = .loading(previous: home.value)
        do {
            home = .loaded(try await app.client.home())
            updatedAt = .now
            await loadCoworkers()
        } catch let error as APIError {
            app.handle(error)
            home = .failed(error, previous: home.value)
        } catch is CancellationError {
            home = .cancelled(previous: home.value)
        } catch {
            home = .failed(.unavailable, previous: home.value)
        }
    }
}
