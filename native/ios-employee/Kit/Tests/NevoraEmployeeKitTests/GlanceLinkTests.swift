import Foundation
import Testing
@testable import NevoraEmployeeKit

struct GlanceLinkTests {
    @Test(arguments: [GlanceLink.home, .schedule(day: "2026-12-08"), .schedule(day: nil), .time, .requests,
                      .timeOff(start: "2026-12-20", end: "2026-12-22"), .timeOff(start: nil, end: nil)])
    func roundTrips(_ link: GlanceLink) {
        #expect(GlanceLink(url: link.url) == link)
    }

    @Test func readsOnlyItsSchemeAndCalendarDays() {
        #expect(GlanceLink.schedule(day: "2026-12-08").url.absoluteString == "nevora://schedule?day=2026-12-08")
        #expect(GlanceLink(url: URL(string: "https://nevora.app/schedule")!) == nil)
        #expect(GlanceLink(url: URL(string: "nevora://payroll")!) == nil)
        #expect(GlanceLink(url: URL(string: "nevora://schedule?day=tomorrow%20please")!) == .schedule(day: nil))
    }

    @Test func pendingLinkIsReadOnce() throws {
        let defaults = try #require(UserDefaults(suiteName: "glance-link-\(UUID().uuidString)"))
        let store = DefaultsPendingLink(defaults: defaults)
        #expect(store.take() == nil)
        store.set(.requests)
        #expect(store.take() == .requests)
        #expect(store.take() == nil)
    }
}
