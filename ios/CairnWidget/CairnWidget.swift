import SwiftUI
import WidgetKit

enum CairnEntryState {
    case data(WidgetToday)
    case signIn
    case unreachable
}

struct CairnEntry: TimelineEntry {
    let date: Date
    let state: CairnEntryState
}

private enum Samples {
    static let baseWeekDays: [WidgetWeekDay] = [
        WidgetWeekDay(day: "2026-12-28", landedWork: 3, landedLines: 410, isToday: false, isFuture: false),
        WidgetWeekDay(day: "2026-12-29", landedWork: 2, landedLines: 320, isToday: false, isFuture: false),
        WidgetWeekDay(day: "2026-12-30", landedWork: 0, landedLines: 0, isToday: false, isFuture: false),
        WidgetWeekDay(day: "2026-12-31", landedWork: 6, landedLines: 1240, isToday: true, isFuture: false),
        WidgetWeekDay(day: "2027-01-01", landedWork: 0, landedLines: 0, isToday: false, isFuture: true),
        WidgetWeekDay(day: "2027-01-02", landedWork: 0, landedLines: 0, isToday: false, isFuture: true),
        WidgetWeekDay(day: "2027-01-03", landedWork: 0, landedLines: 0, isToday: false, isFuture: true),
    ]

    static let riskWeekDays: [WidgetWeekDay] = [
        WidgetWeekDay(day: "2026-12-28", landedWork: 2, landedLines: 210, isToday: false, isFuture: false),
        WidgetWeekDay(day: "2026-12-29", landedWork: 1, landedLines: 90, isToday: false, isFuture: false),
        WidgetWeekDay(day: "2026-12-30", landedWork: 0, landedLines: 0, isToday: false, isFuture: false),
        WidgetWeekDay(day: "2026-12-31", landedWork: 0, landedLines: 0, isToday: true, isFuture: false),
        WidgetWeekDay(day: "2027-01-01", landedWork: 0, landedLines: 0, isToday: false, isFuture: true),
        WidgetWeekDay(day: "2027-01-02", landedWork: 0, landedLines: 0, isToday: false, isFuture: true),
        WidgetWeekDay(day: "2027-01-03", landedWork: 0, landedLines: 0, isToday: false, isFuture: true),
    ]

    static let today = WidgetToday(
        day: "2026-12-31",
        landedWork: 6,
        landedLines: 1240,
        streak: 16,
        weekSoFar: WidgetWeekSoFar(days: baseWeekDays, landedWork: 11, landedLines: 1820),
        goal: WidgetGoal(target: 20, landedWork: 11),
        checkedIn: false,
        checkedInAt: nil,
        streakAtRisk: false
    )

    static let streakAtRisk = WidgetToday(
        day: "2026-12-31",
        landedWork: 0,
        landedLines: 0,
        streak: 16,
        weekSoFar: WidgetWeekSoFar(days: riskWeekDays, landedWork: 3, landedLines: 520),
        goal: WidgetGoal(target: 20, landedWork: 3),
        checkedIn: false,
        checkedInAt: nil,
        streakAtRisk: true
    )

    static let noStreak = WidgetToday(
        day: "2026-12-31",
        landedWork: 0,
        landedLines: 0,
        streak: 0,
        weekSoFar: WidgetWeekSoFar(days: riskWeekDays, landedWork: 0, landedLines: 0),
        goal: WidgetGoal(target: 20, landedWork: 0),
        checkedIn: false,
        checkedInAt: nil,
        streakAtRisk: false
    )
}

private nonisolated struct UncheckedSendable<T>: @unchecked Sendable {
    let value: T
}

struct CairnProvider: TimelineProvider, Sendable {
    let sample: WidgetToday

    func placeholder(in context: Context) -> CairnEntry {
        CairnEntry(date: Date(), state: .data(sample))
    }

    func getSnapshot(in context: Context, completion: @escaping (CairnEntry) -> Void) {
        if context.isPreview {
            completion(CairnEntry(date: Date(), state: .data(sample)))
            return
        }
        let callback = UncheckedSendable(value: completion)
        Task {
            let result = await CairnClient.fetchToday()
            callback.value(entry(from: result))
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CairnEntry>) -> Void) {
        let callback = UncheckedSendable(value: completion)
        Task {
            let result = await CairnClient.fetchToday()
            let entry = entry(from: result)
            let refresh = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
            callback.value(Timeline(entries: [entry], policy: .after(refresh)))
        }
    }

    private nonisolated func entry(from result: CairnFetchResult) -> CairnEntry {
        let now = Date()
        switch result {
        case .data(let today):
            return CairnEntry(date: now, state: .data(today))
        case .signIn:
            return CairnEntry(date: now, state: .signIn)
        case .unreachable:
            return CairnEntry(date: now, state: .unreachable)
        }
    }
}

struct CairnTodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CairnTodayWidget", provider: CairnProvider(sample: Samples.today)) { entry in
            CairnTodayFace(entry: entry)
                .containerBackground(for: .widget) { CairnWidgetBackground() }
                .widgetURL(URL(string: "cairn://today"))
        }
        .configurationDisplayName("Today")
        .description("PRs merged today, your streak and a check-in button.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct CairnStreakWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CairnStreakWidget", provider: CairnProvider(sample: Samples.streakAtRisk)) { entry in
            CairnStreakFace(entry: entry)
                .containerBackground(for: .widget) { CairnWidgetBackground() }
                .widgetURL(URL(string: "cairn://today"))
        }
        .configurationDisplayName("Streak")
        .description("Your streak, at risk until today's merge lands.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct CairnWeekGoalWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CairnWeekGoalWidget", provider: CairnProvider(sample: Samples.today)) { entry in
            CairnWeekGoalFace(entry: entry)
                .containerBackground(for: .widget) { CairnWidgetBackground() }
                .widgetURL(URL(string: "cairn://today"))
        }
        .configurationDisplayName("Week goal")
        .description("This week's landed PRs against your weekly goal.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct CairnCheckInWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CairnCheckInWidget", provider: CairnProvider(sample: Samples.today)) { entry in
            CairnCheckInFace(entry: entry)
                .containerBackground(for: .widget) { CairnWidgetBackground() }
                .widgetURL(URL(string: "cairn://today"))
        }
        .configurationDisplayName("Check-in")
        .description("Check in for today without opening Cairn.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct CairnWidgetBundle: WidgetBundle {
    var body: some Widget {
        CairnTodayWidget()
        CairnStreakWidget()
        CairnWeekGoalWidget()
        CairnCheckInWidget()
    }
}
