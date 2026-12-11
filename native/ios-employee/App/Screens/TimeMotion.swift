import SwiftUI
import NevoraEmployeeKit

/// Motion for Time (Jose, Dec 10, 2026: "one of those animations… in hours and in pay too"), in the family of the Home
/// dial: a drawing that fills in once when the page opens, then holds still. Under Reduce Motion each one is simply
/// there. The rows below carry every fact, so these add shape, not information VoiceOver would miss.

// MARK: - Hours: the week's rhythm

/// Seven slim bars, Monday to Sunday, each as tall as the hours recorded that day, rising one after another when the
/// week opens. Today's letter is teal; a punch still running grows with the minutes. The tallest day sets the scale,
/// with 8 hours as the least, so a short week doesn't look like a full one.
struct WeekRhythm: View {
    let week: HoursWeek
    @ScaledMetric(relativeTo: .body) private var height: CGFloat = 52
    @ScaledMetric(relativeTo: .caption2) private var letters: CGFloat = 16
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var grown = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { context in
            let days = Self.seconds(week, now: context.date)
            let scale = Double(max(days.max() ?? 0, 8 * 3600))
            let today = Self.todayIndex(week)
            VStack(spacing: 6) {
                HStack(alignment: .bottom, spacing: 0) {
                    ForEach(0..<7, id: \.self) { day in
                        ZStack(alignment: .bottom) {
                            Capsule().fill(NV.Color.quiet).frame(width: 8)
                            Capsule().fill(day == today ? NV.Color.teal : NV.Color.teal.opacity(0.55))
                                .frame(width: 8, height: grown ? max(days[day] > 0 ? 8 : 0, height * CGFloat(Double(days[day]) / scale)) : 0)
                                .animation(reduceMotion ? nil : Motion.arrive.delay(Double(day) * 0.05), value: grown)
                                .animation(reduceMotion ? nil : Motion.settle, value: days[day])
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                .frame(height: height)
                // The day letters are drawn with the bars, so the week is one picture: the accessibility audit read each
                // letter with its bar behind it as text. They still grow with the text size.
                Canvas { canvas, size in
                    for day in 0..<7 {
                        let letter = canvas.resolve(Text(verbatim: Self.letter(day))
                            .font(NV.Font.inter(11, day == today ? .bold : .medium, relativeTo: .caption2))
                            .foregroundStyle(day == today ? NV.Color.teal : NV.Color.grey))
                        canvas.draw(letter, at: CGPoint(x: size.width * (CGFloat(day) + 0.5) / 7, y: size.height / 2))
                    }
                }
                .frame(height: letters)
            }
            .padding(.horizontal, NV.Space.inset).padding(.top, 2).padding(.bottom, 14)
            // One element for VoiceOver: a picture of the week, read as one line of hours by day.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: Self.spoken(days)))
            .accessibilityAddTraits(.isImage)
        }
        .accessibilityIdentifier("time.rhythm")
        .onAppear { if !grown { if reduceMotion { grown = true } else { withAnimation { grown = true } } } }
    }

    /// Seconds recorded each day, Monday first, by the start of each punch in the company's zone. A punch still open
    /// counts up to now.
    static func seconds(_ week: HoursWeek, now: Date) -> [Int] {
        var days = Array(repeating: 0, count: 7)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: week.timeZone) ?? .current
        for entry in week.entries {
            let day = calendar.component(.weekday, from: entry.startAt) // 1 = Sunday
            let index = (day + 5) % 7
            let running = entry.endAt == nil ? max(0, Int(now.timeIntervalSince(entry.startAt)) - entry.breakSeconds) : 0
            days[index] += max(entry.seconds, running)
        }
        return days
    }

    /// Today's place in this week, Monday first; nil when the week isn't this one.
    static func todayIndex(_ week: HoursWeek) -> Int? {
        let today = Format.today(in: week.timeZone)
        guard today >= week.start, today <= week.end else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        let formatter = DateFormatter(); formatter.calendar = calendar; formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        guard let start = formatter.date(from: week.start), let now = formatter.date(from: today) else { return nil }
        let index = calendar.dateComponents([.day], from: start, to: now).day ?? -1
        return (0..<7).contains(index) ? index : nil
    }

    /// M T W T F S S, in the person's language (L M X J V S D in Spanish).
    static func letter(_ index: Int) -> String {
        let symbols = Calendar.current.veryShortStandaloneWeekdaySymbols // Sunday first
        return symbols[(index + 1) % 7]
    }

    static func spoken(_ days: [Int]) -> String {
        let names = Calendar.current.standaloneWeekdaySymbols
        let parts = days.enumerated().compactMap { index, seconds -> String? in
            seconds > 0 ? "\(names[(index + 1) % 7]) \(Format.duration(seconds: seconds))" : nil
        }
        return parts.isEmpty ? String(localized: "No time recorded this week.") : parts.joined(separator: ", ")
    }
}

// MARK: - Pay: the latest stub

/// The newest stub, as Pay's one deep-teal card: a page that draws itself (its outline, then its lines, then a mint
/// mark), its payday, and a way to open it.
struct LatestStubCard: View {
    let stub: PayStub
    let opening: Bool
    /// Another stub is opening.
    var disabled = false
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack(spacing: 16) {
                StubDrawing()
                VStack(alignment: .leading, spacing: 4) {
                    Text("Latest pay stub").font(NV.Font.meta).foregroundStyle(NV.Color.greyOnDeep)
                    PayWords.title(stub).font(NV.Font.rowTitle).foregroundStyle(.white)
                        .fixedSize(horizontal: false, vertical: true)
                    PayWords.detail(stub).font(NV.Font.meta).foregroundStyle(NV.Color.ink2OnDeep)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                ZStack {
                    Icon("caretRight", size: 14).foregroundStyle(.white.opacity(0.6)).opacity(opening ? 0 : 1)
                    if opening { ProgressView().controlSize(.small).tint(.white) }
                }
            }
            .padding(NV.Space.inset)
            .contentShape(Rectangle())
        }
        .buttonStyle(RowPressStyle())
        .disabled(disabled)
        .featureCard(padding: 0)
        .privacySensitive()
        .accessibilityElement(children: .combine)
        .accessibilityHint(Text("Opens the PDF"))
    }
}

/// A small page: the outline draws round, four lines write in from the left one after another, and a mint dot settles
/// in the corner. Decorative; VoiceOver skips it.
struct StubDrawing: View {
    @ScaledMetric(relativeTo: .body) private var width: CGFloat = 44
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var drawn = false

    var body: some View {
        let height = width * 1.28
        let lines: [CGFloat] = [0.62, 0.78, 0.5, 0.7]
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .fill(.white.opacity(0.06))
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .trim(from: 0, to: drawn ? 1 : 0)
                .stroke(.white.opacity(0.85), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
                .animation(reduceMotion ? nil : .easeOut(duration: 0.7), value: drawn)
            VStack(alignment: .leading, spacing: height * 0.1) {
                ForEach(lines.indices, id: \.self) { i in
                    Capsule().fill(i == 0 ? NV.Color.mint : .white.opacity(0.55))
                        .frame(width: (width - 16) * lines[i] * (drawn ? 1 : 0), height: i == 0 ? 3 : 2)
                        .animation(reduceMotion ? nil : Motion.arrive.delay(0.45 + Double(i) * 0.08), value: drawn)
                }
            }
            .padding(.leading, 8).padding(.top, height * 0.2)
            Circle().fill(NV.Color.mint)
                .frame(width: 7, height: 7)
                .scaleEffect(drawn ? 1 : 0.01)
                .opacity(drawn ? 1 : 0)
                .animation(reduceMotion ? nil : .spring(response: 0.4, dampingFraction: 0.6).delay(0.85), value: drawn)
                .frame(width: width, height: height, alignment: .bottomTrailing)
                .offset(x: -7, y: -7)
        }
        .frame(width: width, height: height)
        .accessibilityHidden(true)
        .onAppear { if !drawn { drawn = true } }
    }
}
