import Foundation
import Observation

@MainActor @Observable
public final class HomeStore {
    public private(set) var home: Loadable<Home> = .idle
    let app: AppModel

    public init(app: AppModel) { self.app = app }

    public func load() async {
        home = .loading(previous: home.value)
        do {
            home = .loaded(try await app.client.home())
        } catch let error as APIError {
            app.handle(error)
            home = .failed(error, previous: home.value)
        } catch {
            home = .failed(.unavailable, previous: home.value)
        }
    }
}
